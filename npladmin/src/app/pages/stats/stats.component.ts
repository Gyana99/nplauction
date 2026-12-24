import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AdminApiService } from '../../core/services/admin-api.service';
import { BrandingService } from '../../core/services/branding.service';
import { UiService } from '../../core/services/ui.service';
import { PlayerStats, TeamStats, Tournament } from '../../core/models/models';
import { AvatarComponent } from '../../shared/avatar.component';

type Tab = 'leaders' | 'batting' | 'bowling' | 'teams';
/** Players shown in each leaderboard on the Leaders tab; the CSV / PDF export keeps the top 5. */
const TOP_N = 10;
const EXPORT_N = 5;
interface Table { title: string; head: string[]; body: (string | number)[][] }

/** Player and team statistics plus a reports view (leaders) with CSV / PDF export. Finished matches only. */
@Component({
  selector: 'app-stats',
  standalone: true,
  imports: [DecimalPipe, FormsModule, AvatarComponent],
  template: `
    <div class="page-head">
      <div><h1>Statistics &amp; reports</h1><p>From finished, scored matches. Friendly matches are not counted for players.</p></div>
      <div class="d-flex flex-wrap gap-2">
        <select class="form-select w-auto" [(ngModel)]="tid" (ngModelChange)="load()" aria-label="Tournament">
          <option [ngValue]="0">Latest active tournament</option>
          @for (t of tournaments(); track t.id) { <option [ngValue]="t.id">{{ t.name }}</option> }
        </select>
        <button type="button" class="btn btn-outline-primary btn-icon" (click)="csv()"><i class="bi bi-filetype-csv" aria-hidden="true"></i> CSV</button>
        <button type="button" class="btn btn-outline-primary btn-icon" (click)="pdf()"><i class="bi bi-file-earmark-pdf" aria-hidden="true"></i> PDF</button>
      </div>
    </div>

    <nav class="seg mb-3" aria-label="Statistics views">
      @for (t of tabs; track t.v) { <button type="button" [class.on]="tab() === t.v" (click)="tab.set(t.v)">{{ t.l }}</button> }
    </nav>

    @if (!loaded()) {
      <div class="empty"><span class="spinner-border" aria-hidden="true"></span></div>
    } @else if (tab() === 'leaders') {
      <div class="row g-3">
        @for (b of boards(); track b.title) {
          <div class="col-md-6 col-xl-4">
            <section class="panel h-100">
              <div class="panel-head"><h2>{{ b.title }}</h2></div>
              <ol class="list-unstyled mb-0">
                @for (r of b.rows; track r.p.player_id; let i = $index) {
                  <li class="d-flex align-items-center gap-2 px-3 py-2 border-bottom">
                    <span class="fw-bold" style="width:1.5rem">{{ i + 1 }}</span>
                    <app-avatar [src]="r.p.photo ? api.img.player + r.p.photo : null" [name]="r.p.name" />
                    <span class="flex-grow-1 min-w-0"><strong class="d-block text-truncate">{{ r.p.name }}</strong><span class="small text-muted-npl">{{ r.p.team_name }}</span></span>
                    <strong class="fs-5">{{ r.v }}</strong>
                  </li>
                } @empty { <li class="empty small">No data yet.</li> }
              </ol>
            </section>
          </div>
        }
      </div>
    } @else {
      <section class="panel">
        <div class="table-responsive">
          <table class="table table-npl table-score">
            <thead><tr>@for (h of table().head; track $index) { <th scope="col" [class.num]="$index > 1">{{ h }}</th> }</tr></thead>
            <tbody>
              @for (row of table().body; track $index) {
                <tr>@for (c of row; track $index) { <td [class.num]="$index > 1">{{ c }}</td> }</tr>
              } @empty { <tr><td [attr.colspan]="table().head.length"><div class="empty"><i class="bi bi-bar-chart" aria-hidden="true"></i>No finished matches yet.</div></td></tr> }
            </tbody>
          </table>
        </div>
      </section>
    }
  `,
})
export class StatsComponent implements OnInit {
  /** ?tab=leaders|batting|bowling|teams */
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  protected readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);
  private readonly branding = inject(BrandingService);
  protected readonly tabs: { v: Tab; l: string }[] = [
    { v: 'leaders', l: 'Leaders' }, { v: 'batting', l: 'Batting' }, { v: 'bowling', l: 'Bowling' }, { v: 'teams', l: 'Teams' },
  ];
  readonly tab = signal<Tab>('leaders');
  readonly tournaments = signal<Tournament[]>([]);
  readonly players = signal<PlayerStats[]>([]);
  readonly teams = signal<TeamStats[]>([]);
  readonly loaded = signal(false);
  tid = 0;

  readonly boards = computed(() => {
    const ps = this.players();
    const top = (f: (p: PlayerStats) => number | null, show: (p: PlayerStats) => string | number, asc = false, keep = (p: PlayerStats) => f(p) !== null) =>
      ps.filter(keep).sort((a, b) => (asc ? 1 : -1) * ((f(a) ?? 0) - (f(b) ?? 0))).slice(0, TOP_N).map((p) => ({ p, v: show(p) }));
    return [
      { title: 'Most runs', rows: top((p) => p.batting.runs || null, (p) => p.batting.runs) },
      { title: 'Most wickets', rows: top((p) => p.bowling.wickets || null, (p) => p.bowling.wickets) },
      { title: 'Most sixes', rows: top((p) => p.batting.sixes || null, (p) => p.batting.sixes) },
      { title: 'Best strike rate (min 10 balls)', rows: top((p) => p.batting.strike_rate, (p) => p.batting.strike_rate!.toFixed(1), false, (p) => p.batting.balls >= 10) },
      { title: 'Best economy (min 2 overs)', rows: top((p) => p.bowling.economy, (p) => p.bowling.economy!.toFixed(2), true, (p) => p.bowling.balls >= 12) },
      { title: 'Highest score', rows: top((p) => (p.batting.innings ? parseInt(p.batting.highest, 10) : null), (p) => p.batting.highest) },
    ];
  });

  readonly table = computed<Table>(() => {
    switch (this.tab()) {
      case 'bowling':
        return { title: 'Bowling', head: ['Player', 'Team', 'M', 'O', 'R', 'W', 'Best', 'Avg', 'Econ', 'SR', '3W'],
          body: this.players().filter((p) => p.bowling.balls).sort((a, b) => b.bowling.wickets - a.bowling.wickets || (a.bowling.economy ?? 99) - (b.bowling.economy ?? 99))
            .map((p) => [p.name, p.team_short || p.team_name || '', p.matches, p.bowling.overs, p.bowling.runs, p.bowling.wickets, p.bowling.best,
              this.n(p.bowling.average), this.n(p.bowling.economy), this.n(p.bowling.strike_rate), p.bowling.three_fers]) };
      case 'teams':
        return { title: 'Teams', head: ['Team', 'Short', 'P', 'W', 'L', 'Win %', 'Runs', 'RR', 'High', 'Low', 'Wkts', '4s', '6s', 'NRR'],
          body: this.teams().map((t) => [t.team_name, t.short_name, t.played, t.won, t.lost, this.n(t.win_pct), t.runs, this.n(t.run_rate),
            t.highest ?? '-', t.lowest ?? '-', t.wickets_taken, t.fours, t.sixes, t.nrr.toFixed(3)]) };
      default:
        return { title: 'Batting', head: ['Player', 'Team', 'M', 'Inn', 'NO', 'Runs', 'HS', 'Avg', 'SR', '50', '100', '4s', '6s'],
          body: this.players().filter((p) => p.batting.innings).sort((a, b) => b.batting.runs - a.batting.runs)
            .map((p) => [p.name, p.team_short || p.team_name || '', p.matches, p.batting.innings, p.batting.not_outs, p.batting.runs, p.batting.highest,
              this.n(p.batting.average), this.n(p.batting.strike_rate), p.batting.fifties, p.batting.hundreds, p.batting.fours, p.batting.sixes]) };
    }
  });

  ngOnInit(): void {
    const t = this.tabParam() as Tab | undefined;
    if (t && this.tabs.some((x) => x.v === t)) this.tab.set(t);
    this.api.tournaments().subscribe({ next: (r) => this.tournaments.set(r) });
    this.load();
  }

  load(): void {
    this.loaded.set(false);
    forkJoin({ p: this.api.playerStats(this.tid || null), t: this.api.teamStats(this.tid || null) }).subscribe({
      next: (r) => { this.players.set(r.p); this.teams.set(r.t); this.loaded.set(true); },
      error: (e) => { this.loaded.set(true); this.ui.error('Could not load statistics', this.ui.apiMessage(e)); },
    });
  }

  private n(v: number | null): string { return v === null || v === undefined ? '-' : String(v); }

  /** Tables to export: the open tab, or every table from the Leaders view. */
  private exportTables(): Table[] {
    if (this.tab() !== 'leaders') return [this.table()];
    return this.boards().map((b) => ({ title: b.title, head: ['#', 'Player', 'Team', 'Value'], body: b.rows.slice(0, EXPORT_N).map((r, i) => [i + 1, r.p.name, r.p.team_name ?? '', r.v]) }));
  }

  private fileName(ext: string): string {
    const t = this.tournaments().find((x) => x.id === this.tid)?.name ?? 'npl';
    return `${t}-${this.tab()}-stats.${ext}`.replace(/[^\w.-]+/g, '_');
  }

  csv(): void {
    const esc = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = this.exportTables().flatMap((t) => [t.title, t.head.map(esc).join(','), ...t.body.map((r) => r.map(esc).join(',')), '']);
    const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: this.fileName('csv') });
    a.click();
    URL.revokeObjectURL(url);
  }

  pdf(): void {
    const doc = new jsPDF({ orientation: 'landscape' });
    const t = this.tournaments().find((x) => x.id === this.tid)?.name ?? 'Latest tournament';
    doc.setFontSize(14);
    doc.text(`${this.branding.brand()} statistics — ${t}`, 14, 14);
    let y = 22;
    for (const tb of this.exportTables()) {
      doc.setFontSize(11);
      doc.text(tb.title, 14, y);
      autoTable(doc, { startY: y + 3, head: [tb.head], body: tb.body as (string | number)[][], styles: { fontSize: 8 }, headStyles: { fillColor: [18, 40, 77] } });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
      if (y > 180) { doc.addPage(); y = 16; }
    }
    doc.save(this.fileName('pdf'));
  }
}

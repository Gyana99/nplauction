import { Component, computed, inject, signal } from '@angular/core';
import { finalize, forkJoin } from 'rxjs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AdminApiService } from '../../core/services/admin-api.service';
import { BrandingService } from '../../core/services/branding.service';
import { UiService } from '../../core/services/ui.service';
import { Player, Team } from '../../core/models/models';
import { AvatarComponent } from '../../shared/avatar.component';

/** Team owner: pick the Playing XI (+ reserves up to squad max), set batting order, save to the server, export PDF. */
@Component({
  selector: 'app-playing-xi',
  standalone: true,
  imports: [AvatarComponent],
  template: `
    <div class="page-head">
      <div><h1>Playing XI</h1><p>Tap players to add them in batting order. The first 11 are the Playing XI; the rest are reserves.</p></div>
      <div class="d-flex gap-2">
        <button type="button" class="btn btn-outline-primary btn-icon" (click)="pdf()" [disabled]="!selected().length"><i class="bi bi-file-earmark-pdf" aria-hidden="true"></i> PDF</button>
        <button type="button" class="btn btn-accent btn-icon" (click)="save()" [disabled]="saving() || !dirty()">
          @if (saving()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> } @else { <i class="bi bi-cloud-check" aria-hidden="true"></i> } Save
        </button>
      </div>
    </div>

    <div class="row g-4">
      <div class="col-lg-5">
        <section class="panel">
          <div class="panel-head"><h2>Squad</h2><span class="small text-muted-npl">{{ available().length }} available</span></div>
          <ul class="list-unstyled mb-0 p-2">
            @for (p of available(); track p.id) {
              <li><button type="button" class="pick" (click)="add(p)" [disabled]="selected().length >= max()">
                <app-avatar [src]="img(p)" [name]="p.name" />
                <span class="flex-grow-1 text-start"><strong class="d-block">{{ p.name }}</strong><span class="small text-muted-npl">{{ p.type_of_player }}</span></span>
                <i class="bi bi-plus-circle text-success fs-5" aria-hidden="true"></i><span class="visually-hidden">Add</span>
              </button></li>
            } @empty {
              <li class="empty small">{{ loaded() ? (squad().length ? 'Everyone is selected.' : 'No players in your squad yet.') : 'Loading…' }}</li>
            }
          </ul>
        </section>
      </div>
      <div class="col-lg-7">
        <section class="panel">
          <div class="panel-head">
            <h2>Batting order</h2>
            <span class="badge" [class.text-bg-success]="selected().length >= 11" [class.text-bg-warning]="selected().length < 11">{{ selected().length }} / {{ max() }} · {{ selected().length >= 11 ? 'XI complete' : (11 - selected().length) + ' more for XI' }}</span>
          </div>
          <ol class="list-unstyled mb-0 p-2">
            @for (p of selected(); track p.id; let i = $index; let last = $last) {
              @if (i === 11) { <li class="reserve-divider">Reserves</li> }
              <li class="order-row" [class.reserve]="i >= 11">
                <span class="no">{{ i + 1 }}</span>
                <app-avatar [src]="img(p)" [name]="p.name" />
                <span class="flex-grow-1 min-w-0"><strong class="d-block text-truncate">{{ p.name }}</strong>
                  <span class="small text-muted-npl">{{ p.type_of_player }}@if (p.player_roll && p.player_roll !== 'P') { · <span class="role-chip">{{ p.player_roll }}</span> }</span></span>
                <button type="button" class="btn btn-sm btn-outline-secondary" (click)="move(i, -1)" [disabled]="i === 0" [attr.aria-label]="'Move ' + p.name + ' up'"><i class="bi bi-arrow-up" aria-hidden="true"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary" (click)="move(i, 1)" [disabled]="last" [attr.aria-label]="'Move ' + p.name + ' down'"><i class="bi bi-arrow-down" aria-hidden="true"></i></button>
                <button type="button" class="btn btn-sm btn-outline-danger" (click)="remove(i)" [attr.aria-label]="'Remove ' + p.name"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
              </li>
            } @empty {
              <li class="empty small"><i class="bi bi-list-ol" aria-hidden="true"></i>Pick players from your squad.</li>
            }
          </ol>
        </section>
      </div>
    </div>
  `,
  styles: [`
    .pick, .order-row { width: 100%; display: flex; align-items: center; gap: .6rem; padding: .5rem; border-radius: .6rem; }
    .pick { border: 0; background: none; color: inherit; } .pick:hover:not(:disabled) { background: rgba(27,55,102,.06); } .pick:disabled { opacity: .5; }
    .order-row { border: 1px solid var(--bs-border-color-translucent); margin-bottom: .4rem; } .order-row.reserve { opacity: .8; border-style: dashed; }
    .no { width: 1.8rem; height: 1.8rem; border-radius: 50%; display: grid; place-items: center; flex: none; background: var(--npl-navy-800); color: #fff; font-weight: 700; font-size: .85rem; }
    .reserve .no { background: var(--npl-muted); }
    .reserve-divider { font-size: .75rem; text-transform: uppercase; letter-spacing: .1em; color: var(--npl-muted); margin: .75rem .5rem .4rem; }
    .min-w-0 { min-width: 0; }
  `],
})
export class PlayingXiComponent {
  private readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);
  private readonly branding = inject(BrandingService);

  protected readonly squad = signal<Player[]>([]);
  protected readonly selected = signal<Player[]>([]);
  protected readonly max = signal(15);
  protected readonly loaded = signal(false);
  protected readonly saving = signal(false);
  protected readonly dirty = signal(false);
  private team: Team | null = null;

  protected readonly available = computed(() => {
    const ids = new Set(this.selected().map((p) => p.id));
    return this.squad().filter((p) => !ids.has(p.id));
  });

  constructor() {
    forkJoin({ team: this.api.myTeam(), xi: this.api.playingXi() }).subscribe({
      next: ({ team, xi }) => {
        this.team = team.team ?? null;
        this.max.set(team.squad_max || 15);
        const squad = team.total_players ?? [];
        this.squad.set(squad);
        const byId = new Map(squad.map((p) => [p.id, p]));
        this.selected.set(xi.sort((a, b) => a.order_no - b.order_no).map((x) => byId.get(x.player_id)).filter((p): p is Player => !!p));
        this.loaded.set(true);
      },
      error: (e) => { this.loaded.set(true); this.ui.error('Could not load your squad', this.ui.apiMessage(e)); },
    });
  }

  img(p: Player): string | null { return p.photo ? this.api.img.player + p.photo : null; }

  add(p: Player): void {
    if (this.selected().length >= this.max()) return;
    this.selected.update((l) => [...l, p]); this.dirty.set(true);
  }
  remove(i: number): void { this.selected.update((l) => l.filter((_, k) => k !== i)); this.dirty.set(true); }
  move(i: number, d: number): void {
    this.selected.update((l) => { const c = [...l]; [c[i], c[i + d]] = [c[i + d], c[i]]; return c; });
    this.dirty.set(true);
  }

  save(): void {
    if (!this.selected().length) { this.ui.error('Nothing to save', 'Pick at least one player.'); return; }
    this.saving.set(true);
    this.api.savePlayingXi(this.selected().map((p) => p.id)).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.ui.toast('Playing XI saved'); this.dirty.set(false); },
      error: (e) => this.ui.error('Could not save', this.ui.apiMessage(e)),
    });
  }

  pdf(): void {
    const doc = new jsPDF('p', 'mm', 'a4');
    doc.setFontSize(16);
    doc.text(`${this.team?.team_name ?? 'Team'} - Playing XI`, 14, 16);
    doc.setFontSize(9);
    doc.text(`${this.branding.brand()} · generated ${new Date().toLocaleString('en-IN')}`, 14, 22);
    autoTable(doc, {
      startY: 28,
      head: [['#', 'Player', 'Player ID', 'Type', 'Role', '']],
      body: this.selected().map((p, i) => [i + 1, p.name, p.registration_no ?? '', p.type_of_player,
        p.player_roll && p.player_roll !== 'P' ? p.player_roll : '', i < 11 ? 'XI' : 'Reserve']),
      styles: { fontSize: 10 },
      headStyles: { fillColor: [18, 40, 77] },
    });
    doc.save(`${(this.team?.short_name ?? 'team').toUpperCase()}_Playing_XI.pdf`);
  }
}

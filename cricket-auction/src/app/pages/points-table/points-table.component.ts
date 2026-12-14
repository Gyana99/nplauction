import { Component, OnInit, booleanAttribute, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LeagueService } from '../../core/services/league.service';
import { PublicTournament, StandingRow } from '../../core/models/models';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';

/** Public points table with net run rate. */
@Component({
  selector: 'app-points-table',
  standalone: true,
  imports: [DecimalPipe, FormsModule, PageHeaderComponent, EmptyStateComponent],
  template: `
    @if (!embedded()) { <app-page-header title="Points table" subtitle="Ranked by points, then wins, then net run rate." /> }
    <section [class.section-sm]="!embedded()">
      <div [class.container]="!embedded()">
        @if (embedded()) { <p class="small text-muted-npl mb-3">Ranked by points, then wins, then net run rate.</p> }
        @if (tournaments().length > 1) {
          <select class="form-select w-auto mb-3" [(ngModel)]="tid" (ngModelChange)="load()" aria-label="Tournament">
            @for (t of tournaments(); track t.id) { <option [ngValue]="t.id">{{ t.name }}</option> }
          </select>
        }
        @if (rows() === undefined) {
          <div class="skeleton" style="height: 300px"></div>
        } @else if (rows() === null) {
          <app-empty-state icon="bi-wifi-off" title="Couldn't load the table" message="Please refresh the page or try again later." />
        } @else if (!rows()!.length) {
          <app-empty-state icon="bi-table" title="No standings yet" message="The table fills in once fixtures are scheduled and played." />
        } @else {
          <div class="card"><div class="table-responsive">
            <table class="table mb-0 align-middle pt">
              <thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col" class="n">P</th><th scope="col" class="n">W</th><th scope="col" class="n">L</th>
                <th scope="col" class="n">T</th><th scope="col" class="n">NR</th><th scope="col" class="n">NRR</th><th scope="col" class="n">Pts</th><th scope="col" class="d-none d-md-table-cell">Form</th></tr></thead>
              <tbody>
                @for (r of rows(); track r.team_id) {
                  <tr>
                    <td class="fw-bold">{{ r.position }}</td>
                    <td><span class="d-flex align-items-center gap-2">
                      @if (r.logo) { <img [src]="league.teamLogoBase + r.logo" alt="" width="32" height="32" class="rounded-circle object-fit-cover"> }
                      <strong>{{ r.team_name }}</strong></span></td>
                    <td class="n">{{ r.played }}</td><td class="n">{{ r.won }}</td><td class="n">{{ r.lost }}</td><td class="n">{{ r.tied }}</td><td class="n">{{ r.no_result }}</td>
                    <td class="n">{{ r.nrr > 0 ? '+' : '' }}{{ r.nrr | number: '1.3-3' }}</td><td class="n fw-bold">{{ r.points }}</td>
                    <td class="d-none d-md-table-cell text-nowrap">@for (f of r.form; track $index) { <span class="fd" [class]="'fd ' + f">{{ f }}</span> }</td>
                  </tr>
                }
              </tbody>
            </table>
          </div></div>
          <p class="small text-body-secondary mt-2">NRR follows ICC rules: a side bowled out is counted as having faced its full quota of overs. No-result matches are left out of NRR.</p>
        }
      </div>
    </section>
  `,
  styles: [`
    .pt th.n, .pt td.n { text-align: right; }
    .fd { display: inline-grid; place-items: center; width: 1.5rem; height: 1.5rem; border-radius: 50%; font-size: .7rem; font-weight: 700; color: #fff; margin-right: .15rem; background: #6c757d; }
    .fd.W { background: #198754; } .fd.L { background: #dc3545; }
  `],
})
export class PointsTableComponent implements OnInit {
  protected readonly league = inject(LeagueService);
  /** Shown inside the Live page's Points Table tab (no page header or outer spacing). */
  readonly embedded = input(false, { transform: booleanAttribute });
  readonly tournaments = signal<PublicTournament[]>([]);
  readonly rows = signal<StandingRow[] | null | undefined>(undefined);
  tid = 0;

  ngOnInit(): void {
    this.league.tournaments().subscribe({ next: (t) => {
      this.tournaments.set(t);
      this.tid = t.find((x) => x.status === 'active')?.id ?? t[0]?.id ?? 0;
    } });
    this.load();
  }

  load(): void {
    this.league.pointsTable(this.tid || undefined).subscribe({ next: (r) => this.rows.set(r), error: () => this.rows.set(null) });
  }
}

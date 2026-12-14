import { Component, OnInit, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { StandingRow, Tournament } from '../../core/models/models';
import { AvatarComponent } from '../../shared/avatar.component';

/** Points table with net run rate, built from completed fixtures and scored matches. */
@Component({
  selector: 'app-points-table',
  standalone: true,
  imports: [DecimalPipe, FormsModule, AvatarComponent],
  template: `
    <div class="page-head">
      <div><h1>Points table</h1><p>Sorted by points, then wins, then net run rate. NRR uses ICC rules: a side bowled out counts its full quota of overs.</p></div>
      <select class="form-select w-auto" [(ngModel)]="tid" (ngModelChange)="load()" aria-label="Tournament">
        @for (t of tournaments(); track t.id) { <option [ngValue]="t.id">{{ t.name }}</option> }
      </select>
    </div>
    <section class="panel">
      <div class="table-responsive">
        <table class="table table-npl table-score">
          <thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col" class="num">P</th><th scope="col" class="num">W</th><th scope="col" class="num">L</th>
            <th scope="col" class="num">T</th><th scope="col" class="num">NR</th><th scope="col" class="num">Pts</th><th scope="col" class="num">NRR</th>
            <th scope="col" class="num d-none d-md-table-cell">For</th><th scope="col" class="num d-none d-md-table-cell">Against</th><th scope="col">Form</th></tr></thead>
          <tbody>
            @for (r of rows(); track r.team_id) {
              <tr>
                <td class="fw-bold">{{ r.position }}</td>
                <td><span class="d-flex align-items-center gap-2"><app-avatar [src]="r.logo ? api.img.logo + r.logo : null" [name]="r.team_name" /><strong>{{ r.team_name }}</strong></span></td>
                <td class="num">{{ r.played }}</td><td class="num">{{ r.won }}</td><td class="num">{{ r.lost }}</td><td class="num">{{ r.tied }}</td>
                <td class="num">{{ r.no_result }}</td><td class="num fw-bold">{{ r.points }}</td>
                <td class="num" [class.text-success]="r.nrr > 0" [class.text-danger]="r.nrr < 0">{{ r.nrr > 0 ? '+' : '' }}{{ r.nrr | number: '1.3-3' }}</td>
                <td class="num small d-none d-md-table-cell">{{ r.runs_for }}/{{ r.overs_for }}</td>
                <td class="num small d-none d-md-table-cell">{{ r.runs_against }}/{{ r.overs_against }}</td>
                <td class="text-nowrap">@for (f of r.form; track $index) { <span class="form-dot {{ f }}" [attr.aria-label]="f">{{ f }}</span> }</td>
              </tr>
            } @empty { <tr><td colspan="12"><div class="empty"><i class="bi bi-table" aria-hidden="true"></i>{{ loaded() ? 'No fixtures in this tournament yet.' : 'Loading…' }}</div></td></tr> }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class PointsTableComponent implements OnInit {
  /** ?tournament=<id> */
  readonly tournament = input<string | undefined>();
  protected readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);
  readonly tournaments = signal<Tournament[]>([]);
  readonly rows = signal<StandingRow[]>([]);
  readonly loaded = signal(false);
  tid = 0;

  ngOnInit(): void {
    this.api.tournaments().subscribe({ next: (t) => {
      this.tournaments.set(t);
      this.tid = Number(this.tournament()) || t[0]?.id || 0;
      this.load();
    }, error: (e) => this.ui.error('Could not load tournaments', this.ui.apiMessage(e)) });
  }

  load(): void {
    this.loaded.set(false);
    this.api.pointsTable(this.tid || null).subscribe({
      next: (r) => { this.rows.set(r.data); this.loaded.set(true); },
      error: (e) => { this.loaded.set(true); this.ui.error('Could not load the points table', this.ui.apiMessage(e)); },
    });
  }
}

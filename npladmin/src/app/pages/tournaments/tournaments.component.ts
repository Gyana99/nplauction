import { Component, OnInit, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { Tournament } from '../../core/models/models';
import { ModalComponent } from '../../shared/modal.component';
import { AuthService, CAN } from '../../services/auth.service';

/** Tournaments / leagues: format, default overs and points rules used by the points table. */
@Component({
  selector: 'app-tournaments',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, ModalComponent],
  template: `
    <div class="page-head">
      <div><h1>Tournaments</h1><p>Each fixture belongs to a tournament. Points and match defaults are set here.</p></div>
      @if (canEdit) { <button type="button" class="btn btn-accent btn-icon" (click)="open(null)"><i class="bi bi-plus-lg" aria-hidden="true"></i> Add tournament</button> }
    </div>
    <section class="panel">
      <div class="table-responsive">
        <table class="table table-npl">
          <thead><tr><th scope="col">Tournament</th><th scope="col">Format</th><th scope="col">Points W/T/NR/L</th><th scope="col">Fixtures</th><th scope="col">Status</th><th scope="col" class="text-end">Actions</th></tr></thead>
          <tbody>
            @for (t of rows(); track t.id) {
              <tr>
                <td><strong>{{ t.name }}</strong><div class="small text-muted-npl">Season {{ t.season_year }}@if (t.start_date) { · {{ t.start_date }} to {{ t.end_date || '…' }} }</div></td>
                <td>{{ t.format }}@if (t.overs_per_innings) { · {{ t.overs_per_innings }} ov } · {{ t.players_per_side }} a side</td>
                <td>{{ t.points_win }} / {{ t.points_tie }} / {{ t.points_nr }} / {{ t.points_loss }}</td>
                <td>{{ t.completed }}/{{ t.fixtures }} played@if (t.live) { · <span class="text-danger">{{ t.live }} live</span> }</td>
                <td><span class="badge" [class.text-bg-success]="t.status === 'active'" [class.text-bg-secondary]="t.status !== 'active'">{{ t.status }}</span></td>
                <td class="text-end text-nowrap">
                  <a class="btn btn-sm btn-outline-primary" [routerLink]="['/points-table']" [queryParams]="{ tournament: t.id }" [attr.aria-label]="'Points table for ' + t.name"><i class="bi bi-table" aria-hidden="true"></i></a>
                  @if (canEdit) { <button type="button" class="btn btn-sm btn-outline-primary ms-1" (click)="open(t)" [attr.aria-label]="'Edit ' + t.name"><i class="bi bi-pencil" aria-hidden="true"></i></button> }
                </td>
              </tr>
            } @empty { <tr><td colspan="6"><div class="empty"><i class="bi bi-trophy" aria-hidden="true"></i>{{ loaded() ? 'No tournaments yet.' : 'Loading…' }}</div></td></tr> }
          </tbody>
        </table>
      </div>
    </section>

    @if (formOpen()) {
      <app-modal [title]="editId() ? 'Edit tournament' : 'Add tournament'" (closed)="formOpen.set(false)">
        <form id="tForm" [formGroup]="form" (ngSubmit)="save()" novalidate class="row g-3">
          <div class="col-md-8"><label class="form-label" for="t-name">Name</label><input id="t-name" class="form-control" formControlName="name" [class.is-invalid]="bad('name')"></div>
          <div class="col-md-4"><label class="form-label" for="t-year">Season</label><input id="t-year" type="number" class="form-control" formControlName="season_year" [class.is-invalid]="bad('season_year')"></div>
          <div class="col-md-4"><label class="form-label" for="t-format">Format</label>
            <select id="t-format" class="form-select" formControlName="format">@for (f of formats; track f) { <option [value]="f">{{ f }}</option> }</select></div>
          <div class="col-md-4"><label class="form-label" for="t-overs">Overs per innings</label>
            <input id="t-overs" type="number" min="1" max="100" class="form-control" formControlName="overs_per_innings" [attr.disabled]="form.value.format === 'TEST' ? true : null"></div>
          <div class="col-md-4"><label class="form-label" for="t-pps">Players per side</label><input id="t-pps" type="number" min="2" max="11" class="form-control" formControlName="players_per_side"></div>
          <div class="col-3"><label class="form-label" for="t-pw">Win pts</label><input id="t-pw" type="number" min="0" class="form-control" formControlName="points_win"></div>
          <div class="col-3"><label class="form-label" for="t-pt">Tie pts</label><input id="t-pt" type="number" min="0" class="form-control" formControlName="points_tie"></div>
          <div class="col-3"><label class="form-label" for="t-pn">NR pts</label><input id="t-pn" type="number" min="0" class="form-control" formControlName="points_nr"></div>
          <div class="col-3"><label class="form-label" for="t-pl">Loss pts</label><input id="t-pl" type="number" min="0" class="form-control" formControlName="points_loss"></div>
          <div class="col-md-4"><label class="form-label" for="t-status">Status</label>
            <select id="t-status" class="form-select" formControlName="status"><option value="upcoming">Upcoming</option><option value="active">Active</option><option value="completed">Completed</option></select></div>
          <div class="col-md-4"><label class="form-label" for="t-sd">Start date</label><input id="t-sd" type="date" class="form-control" formControlName="start_date"></div>
          <div class="col-md-4"><label class="form-label" for="t-ed">End date</label><input id="t-ed" type="date" class="form-control" formControlName="end_date"></div>
        </form>
        <div footer>
          <button type="button" class="btn btn-outline-secondary" (click)="formOpen.set(false)">Cancel</button>
          <button type="submit" form="tForm" class="btn btn-accent" [disabled]="saving()">Save</button>
        </div>
      </app-modal>
    }
  `,
})
export class TournamentsComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly canEdit = inject(AuthService).can(CAN.fixtures);
  protected readonly formats = ['T20', 'ODI', 'TEST', 'CUSTOM'];

  readonly rows = signal<Tournament[]>([]);
  readonly loaded = signal(false);
  readonly formOpen = signal(false);
  readonly editId = signal(0);
  readonly saving = signal(false);

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(150)]],
    season_year: [new Date().getFullYear(), [Validators.required, Validators.min(2000), Validators.max(2100)]],
    format: ['T20'],
    overs_per_innings: [20],
    players_per_side: [11, [Validators.required, Validators.min(2), Validators.max(11)]],
    points_win: [2], points_tie: [1], points_nr: [1], points_loss: [0],
    status: ['active'],
    start_date: [''], end_date: [''],
  });

  ngOnInit(): void { this.load(); }

  load(): void {
    this.api.tournaments().subscribe({
      next: (r) => { this.rows.set(r); this.loaded.set(true); },
      error: (e) => { this.loaded.set(true); this.ui.error('Could not load tournaments', this.ui.apiMessage(e)); },
    });
  }

  bad(c: string): boolean { const x = this.form.get(c); return !!x && x.invalid && (x.touched || x.dirty); }

  open(t: Tournament | null): void {
    this.editId.set(t?.id ?? 0);
    this.form.reset();
    if (t) this.form.patchValue({ ...t, overs_per_innings: t.overs_per_innings ?? 20, start_date: t.start_date ?? '', end_date: t.end_date ?? '' });
    this.formOpen.set(true);
  }

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.saving.set(true);
    this.api.saveTournament({ ...(this.form.getRawValue() as unknown as Partial<Tournament>), id: this.editId() || undefined })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => { this.ui.toast('Tournament saved'); this.formOpen.set(false); this.load(); },
        error: (e) => this.ui.error('Could not save', this.ui.apiMessage(e)),
      });
  }
}

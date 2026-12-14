import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { Fixture, StaffAccount, Team, Tournament } from '../../core/models/models';
import { RouterLink } from '@angular/router';
import { ROLE_LABEL, StaffRole } from '../../services/auth.service';
import { ModalComponent } from '../../shared/modal.component';

/** Organiser / tournament manager: match schedule, tournament and scorer. Live scoring writes status and result automatically. */
@Component({
  selector: 'app-fixtures',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule, ModalComponent, RouterLink],
  template: `
    <div class="page-head">
      <div><h1>Fixtures</h1><p>Schedule matches, assign a scorer and start live scoring. Results fill in automatically from the scorecard.</p></div>
      <button type="button" class="btn btn-accent btn-icon" (click)="open(null)" [disabled]="teams().length < 2"><i class="bi bi-plus-lg" aria-hidden="true"></i> Add fixture</button>
    </div>

    <section class="panel">
      <div class="table-responsive">
        <table class="table table-npl">
          <thead><tr><th scope="col">#</th><th scope="col">Match</th><th scope="col">Date &amp; venue</th><th scope="col">Status</th><th scope="col">Result</th><th scope="col">Scoring</th><th scope="col" class="text-end">Actions</th></tr></thead>
          <tbody>
            @for (f of fixtures(); track f.id) {
              <tr>
                <td class="fw-bold">{{ f.match_no }}</td>
                <td><strong>{{ f.team_a_name }}</strong> <span class="text-muted-npl">vs</span> <strong>{{ f.team_b_name }}</strong><div class="small text-muted-npl">{{ f.stage }}</div></td>
                <td class="text-nowrap">{{ f.match_date | date: 'EEE d MMM, h:mm a' }}<div class="small text-muted-npl">{{ f.venue || '—' }}</div></td>
                <td><span class="badge" [class]="badge[f.status]">{{ f.status }}</span></td>
                <td class="small">{{ f.result_text || '—' }}</td>
                <td class="small text-nowrap">
                  @if (f.runcount_match_id) {
                    <a class="btn btn-sm btn-outline-primary btn-icon" [routerLink]="['/matches', f.runcount_match_id]"><i class="bi bi-card-list" aria-hidden="true"></i> Scorecard</a>
                  } @else if (f.status === 'scheduled') {
                    <a class="btn btn-sm btn-accent btn-icon" [routerLink]="['/matches/new']" [queryParams]="{ fixture: f.id }"><i class="bi bi-play-fill" aria-hidden="true"></i> Start</a>
                  } @else { — }
                  <div class="text-muted-npl">{{ scorerName(f.scorer_admin_id) }}</div>
                </td>
                <td class="text-end text-nowrap">
                  <button type="button" class="btn btn-sm btn-outline-primary" (click)="open(f)" [attr.aria-label]="'Edit match ' + f.match_no"><i class="bi bi-pencil" aria-hidden="true"></i></button>
                  <button type="button" class="btn btn-sm btn-outline-danger ms-1" (click)="remove(f)" [attr.aria-label]="'Delete match ' + f.match_no"><i class="bi bi-trash" aria-hidden="true"></i></button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7"><div class="empty"><i class="bi bi-calendar-event" aria-hidden="true"></i>{{ loaded() ? 'No fixtures yet.' : 'Loading…' }}</div></td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    @if (formOpen()) {
      <app-modal [title]="editId() ? 'Edit fixture' : 'Add fixture'" (closed)="formOpen.set(false)">
        <form id="fxForm" [formGroup]="form" (ngSubmit)="save()" novalidate class="row g-3">
          <div class="col-md-6">
            <label class="form-label" for="f-t">Tournament</label>
            <select id="f-t" class="form-select" formControlName="tournament_id">
              @for (t of tournaments(); track t.id) { <option [ngValue]="t.id">{{ t.name }}</option> }
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label" for="f-sc">Scorer</label>
            <select id="f-sc" class="form-select" formControlName="scorer_admin_id">
              <option [ngValue]="0">Any scorer</option>
              @for (s of scorers(); track s.id) { <option [ngValue]="s.id">{{ s.userId }} ({{ roleLabel(s.rollid) }})</option> }
            </select>
          </div>
          @if (scored()) { <div class="col-12"><div class="alert alert-info small mb-0">Live scoring has started for this fixture: teams, status and result come from the scorecard.</div></div> }
          <div class="col-4 col-md-2">
            <label class="form-label" for="f-no">Match #</label>
            <input id="f-no" type="number" min="1" class="form-control" formControlName="match_no" [class.is-invalid]="bad('match_no')">
          </div>
          <div class="col-8 col-md-4">
            <label class="form-label" for="f-stage">Stage</label>
            <select id="f-stage" class="form-select" formControlName="stage">
              @for (s of stages; track s) { <option [value]="s">{{ s }}</option> }
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label" for="f-date">Date &amp; time</label>
            <input id="f-date" type="datetime-local" class="form-control" formControlName="match_date" [class.is-invalid]="bad('match_date')">
          </div>
          <div class="col-md-6">
            <label class="form-label" for="f-a">Team A</label>
            <select id="f-a" class="form-select" formControlName="team_a_id" [class.is-invalid]="bad('team_a_id')">
              <option [ngValue]="0" disabled>Select</option>
              @for (t of teams(); track t.id) { <option [ngValue]="t.id">{{ t.team_name }}</option> }
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label" for="f-b">Team B</label>
            <select id="f-b" class="form-select" formControlName="team_b_id" [class.is-invalid]="bad('team_b_id') || sameTeams()">
              <option [ngValue]="0" disabled>Select</option>
              @for (t of teams(); track t.id) { <option [ngValue]="t.id">{{ t.team_name }}</option> }
            </select>
            <div class="invalid-feedback">{{ sameTeams() ? 'Pick two different teams.' : 'Required.' }}</div>
          </div>
          <div class="col-12">
            <label class="form-label" for="f-venue">Venue</label>
            <input id="f-venue" class="form-control" formControlName="venue">
          </div>
          <div class="col-md-4">
            <label class="form-label" for="f-status">Status</label>
            <select id="f-status" class="form-select" formControlName="status">
              <option value="scheduled">Scheduled</option><option value="live">Live</option>
              <option value="completed">Completed</option><option value="abandoned">Abandoned</option>
            </select>
          </div>
          <div class="col-md-4">
            <label class="form-label" for="f-win">Winner</label>
            <select id="f-win" class="form-select" formControlName="winner_team_id">
              <option [ngValue]="0">—</option>
              @for (t of matchTeams(); track t.id) { <option [ngValue]="t.id">{{ t.team_name }}</option> }
            </select>
          </div>
          <div class="col-md-4">
            <label class="form-label" for="f-rc">Scored match ID</label>
            <input id="f-rc" class="form-control" formControlName="runcount_match_id" placeholder="set by live scoring" [class.is-invalid]="bad('runcount_match_id')" [readonly]="scored()">
            <div class="invalid-feedback">Letters, numbers, - or _ only.</div>
          </div>
          <div class="col-12">
            <label class="form-label" for="f-res">Result</label>
            <input id="f-res" class="form-control" formControlName="result_text" placeholder="e.g. Team 1 won by 6 wickets">
          </div>
        </form>
        <div footer>
          <button type="button" class="btn btn-outline-secondary" (click)="formOpen.set(false)">Cancel</button>
          <button type="submit" form="fxForm" class="btn btn-primary ms-2" [disabled]="saving()">@if (saving()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> } Save fixture</button>
        </div>
      </app-modal>
    }
  `,
})
export class FixturesComponent {
  private readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly fixtures = signal<Fixture[]>([]);
  protected readonly teams = signal<Team[]>([]);
  protected readonly tournaments = signal<Tournament[]>([]);
  protected readonly scorers = signal<Pick<StaffAccount, 'id' | 'userId' | 'rollid'>[]>([]);
  protected readonly scored = signal(false);
  protected readonly loaded = signal(false);
  protected readonly stages = ['League', 'Qualifier', 'Eliminator', 'Semi-final', 'Final'];
  protected readonly badge: Record<string, string> = {
    scheduled: 'text-bg-light border', live: 'text-bg-warning', completed: 'text-bg-success', abandoned: 'text-bg-secondary',
  };

  protected readonly formOpen = signal(false);
  protected readonly editId = signal<number | null>(null);
  protected readonly saving = signal(false);
  protected readonly form = this.fb.group({
    tournament_id: [0],
    scorer_admin_id: [0],
    match_no: [1, [Validators.required, Validators.min(1)]],
    stage: ['League'],
    match_date: ['', Validators.required],
    team_a_id: [0, Validators.min(1)],
    team_b_id: [0, Validators.min(1)],
    venue: [''],
    status: ['scheduled'],
    winner_team_id: [0],
    runcount_match_id: ['', Validators.pattern(/^[A-Za-z0-9_-]*$/)],
    result_text: [''],
  });

  protected readonly sameTeams = signal(false);
  protected readonly matchTeams = computed(() => this.teams());

  constructor() {
    this.load();
    this.form.valueChanges.subscribe((v) => this.sameTeams.set(!!v.team_a_id && v.team_a_id === v.team_b_id));
  }

  load(): void {
    forkJoin({ fixtures: this.api.fixtures(), teams: this.api.teams(), tournaments: this.api.tournaments(), scorers: this.api.scorers() }).subscribe({
      next: (d) => { this.fixtures.set(d.fixtures); this.teams.set(d.teams); this.tournaments.set(d.tournaments); this.scorers.set(d.scorers); this.loaded.set(true); },
      error: (e) => { this.loaded.set(true); this.ui.error('Could not load fixtures', this.ui.apiMessage(e)); },
    });
  }

  roleLabel(r: number | string): string { return ROLE_LABEL[String(r) as StaffRole] ?? ''; }
  scorerName(id: number | null | undefined): string { return id ? 'Scorer: ' + (this.scorers().find((s) => s.id === Number(id))?.userId ?? '#' + id) : ''; }

  bad(c: keyof typeof this.form.controls): boolean { return this.form.controls[c].invalid && this.form.controls[c].touched; }

  open(f: Fixture | null): void {
    this.editId.set(f?.id ?? null);
    const next = Math.max(0, ...this.fixtures().map((x) => x.match_no)) + 1;
    this.scored.set(!!f?.runcount_match_id);
    this.form.reset({
      tournament_id: f?.tournament_id ?? this.tournaments().find((t) => t.status === 'active')?.id ?? this.tournaments()[0]?.id ?? 0,
      scorer_admin_id: f?.scorer_admin_id ?? 0,
      match_no: f?.match_no ?? next, stage: f?.stage ?? 'League',
      match_date: f ? f.match_date.replace(' ', 'T').slice(0, 16) : '',
      team_a_id: f?.team_a_id ?? 0, team_b_id: f?.team_b_id ?? 0, venue: f?.venue ?? '', status: f?.status ?? 'scheduled',
      winner_team_id: f?.winner_team_id ?? 0, runcount_match_id: f?.runcount_match_id ?? '', result_text: f?.result_text ?? '',
    });
    this.formOpen.set(true);
  }

  save(): void {
    if (this.form.invalid || this.sameTeams()) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const body = { ...v, id: this.editId() ?? undefined, match_date: v.match_date.replace('T', ' '),
      winner_team_id: v.winner_team_id || null, runcount_match_id: v.runcount_match_id || null,
      tournament_id: v.tournament_id || null, scorer_admin_id: v.scorer_admin_id || null } as unknown as Partial<Fixture>;
    this.saving.set(true);
    this.api.saveFixture(body).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.ui.toast('Fixture saved'); this.formOpen.set(false); this.load(); },
      error: (e) => this.ui.error('Could not save fixture', this.ui.apiMessage(e)),
    });
  }

  async remove(f: Fixture): Promise<void> {
    if (!(await this.ui.confirm(`Delete match ${f.match_no}?`, `${f.team_a_name} vs ${f.team_b_name} will be removed from the schedule.`, 'Delete', true))) return;
    this.api.deleteFixture(f.id).subscribe({
      next: () => { this.ui.toast('Fixture deleted'); this.load(); },
      error: (e) => this.ui.error('Could not delete', this.ui.apiMessage(e)),
    });
  }
}

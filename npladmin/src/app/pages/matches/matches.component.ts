import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom, forkJoin } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { Fixture, Tournament } from '../../core/models/models';
import { MatchListItem } from '../../scoring/models';
import { AuthService, CAN } from '../../services/auth.service';

/** Match centre: fixtures ready to score, live matches and match history. Refreshes every 15 s. */
@Component({
  selector: 'app-matches',
  standalone: true,
  imports: [DatePipe, FormsModule, RouterLink],
  template: `
    <div class="page-head">
      <div><h1>Matches</h1><p>Start scoring a fixture, follow live matches and open scorecards.</p></div>
      @if (canScore()) {
        <a routerLink="/matches/new" class="btn btn-outline-primary btn-icon"><i class="bi bi-plus-lg" aria-hidden="true"></i> Friendly match</a>
      }
    </div>

    <div class="d-flex flex-wrap gap-2 mb-3">
      <select class="form-select w-auto" [(ngModel)]="tournamentId" (ngModelChange)="load()" aria-label="Tournament">
        <option [ngValue]="0">All tournaments</option>
        @for (t of tournaments(); track t.id) { <option [ngValue]="t.id">{{ t.name }}</option> }
      </select>
      <div class="seg" role="group" aria-label="Status">
        @for (s of statuses; track s.v) { <button type="button" [class.on]="status === s.v" (click)="status = s.v; load()">{{ s.l }}</button> }
      </div>
    </div>

    @if (canScore() && ready().length) {
      <section class="panel mb-3">
        <div class="panel-head"><h2>Ready to score</h2><span class="small text-muted-npl">Scheduled fixtures{{ auth.role() === '3' ? ' assigned to you or unassigned' : '' }}</span></div>
        <ul class="list-unstyled mb-0">
          @for (f of ready(); track f.id) {
            <li class="d-flex flex-wrap align-items-center gap-2 px-3 py-2 border-bottom">
              <span class="fw-bold" style="min-width:3rem">#{{ f.match_no }}</span>
              <span class="flex-grow-1"><strong>{{ f.team_a_name }}</strong> <span class="text-muted-npl">vs</span> <strong>{{ f.team_b_name }}</strong>
                <span class="d-block small text-muted-npl">{{ f.match_date | date: 'EEE d MMM, h:mm a' }} · {{ f.venue || 'Venue TBC' }}</span></span>
              <a class="btn btn-sm btn-accent btn-icon" [routerLink]="['/matches/new']" [queryParams]="{ fixture: f.id }"><i class="bi bi-play-fill" aria-hidden="true"></i> Start scoring</a>
            </li>
          }
        </ul>
      </section>
    }

    <div class="row g-3">
      @for (m of matches(); track m.id) {
        <div class="col-md-6 col-xl-4">
          <article class="panel h-100 d-flex flex-column">
            <div class="panel-head">
              <span class="small text-muted-npl text-truncate">@if (m.matchNo) { Match {{ m.matchNo }} · }{{ m.tournamentName || 'Friendly' }}</span>
              <span class="badge" [class.text-bg-danger]="m.status === 'live'" [class.text-bg-secondary]="m.status !== 'live'">
                @if (m.status === 'live') { <i class="bi bi-broadcast" aria-hidden="true"></i> LIVE } @else { Finished }
              </span>
            </div>
            <div class="panel-body flex-grow-1">
              <h2 class="h6 mb-2">{{ m.title }}</h2>
              @for (sc of m.summary.scores; track $index) {
                <div class="d-flex justify-content-between small" [class.fw-bold]="sc.current">
                  <span>{{ sc.team }} <span class="text-muted-npl">{{ sc.label }}</span></span>
                  <span>{{ sc.runs }}/{{ sc.wickets }} ({{ sc.overs }})</span>
                </div>
              }
              @if (m.result) { <p class="result-banner small mt-2 mb-0">{{ m.result }}</p> }
              <p class="small text-muted-npl mt-2 mb-0">{{ m.venue || '—' }} · {{ m.matchDate }} · scorer {{ m.ownerName }}</p>
            </div>
            <div class="d-flex gap-2 p-3 pt-0">
              <a class="btn btn-sm btn-outline-primary btn-icon" [routerLink]="['/matches', m.id]"><i class="bi bi-card-list" aria-hidden="true"></i> Scorecard</a>
              @if (m.status === 'live' && canEdit(m)) {
                <a class="btn btn-sm btn-accent btn-icon" [routerLink]="['/matches', m.id, 'score']"><i class="bi bi-pencil-square" aria-hidden="true"></i> Score</a>
              }
              @if (auth.role() === '1') {
                <button type="button" class="btn btn-sm btn-outline-danger ms-auto" (click)="remove(m)" [attr.aria-label]="'Delete ' + m.title"><i class="bi bi-trash" aria-hidden="true"></i></button>
              }
            </div>
          </article>
        </div>
      } @empty {
        <div class="col-12"><div class="panel"><div class="empty"><i class="bi bi-trophy" aria-hidden="true"></i>{{ loaded() ? 'No matches yet.' : 'Loading…' }}</div></div></div>
      }
    </div>
  `,
})
export class MatchesComponent implements OnInit, OnDestroy {
  protected readonly api = inject(AdminApiService);
  protected readonly auth = inject(AuthService);
  private readonly ui = inject(UiService);

  protected readonly statuses = [{ v: '' as const, l: 'All' }, { v: 'live' as const, l: 'Live' }, { v: 'finished' as const, l: 'Finished' }];
  tournamentId = 0;
  status: '' | 'live' | 'finished' = '';

  readonly tournaments = signal<Tournament[]>([]);
  readonly matches = signal<MatchListItem[]>([]);
  readonly fixtures = signal<Fixture[]>([]);
  readonly loaded = signal(false);
  readonly canScore = computed(() => this.auth.can(CAN.score));
  readonly ready = computed(() => {
    const me = Number(this.auth.user()?.id);
    const scorer = this.auth.role() === '3';
    return this.fixtures().filter((f) => f.status === 'scheduled' && !f.runcount_match_id
      && (!this.tournamentId || f.tournament_id === this.tournamentId)
      && (!scorer || !f.scorer_admin_id || f.scorer_admin_id === me));
  });
  private timer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.api.tournaments().subscribe({ next: (t) => this.tournaments.set(t) });
    this.load();
    this.timer = setInterval(() => this.load(true), 15000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  canEdit(m: MatchListItem): boolean {
    return this.auth.role() === '1' || m.ownerId === Number(this.auth.user()?.id);
  }

  load(quiet = false): void {
    forkJoin({
      matches: this.api.matches({ tournament_id: this.tournamentId || null, status: this.status }),
      fixtures: this.api.fixtures(),
    }).subscribe({
      next: (r) => { this.matches.set(r.matches); this.fixtures.set(r.fixtures); this.loaded.set(true); },
      error: (e) => { this.loaded.set(true); if (!quiet) this.ui.error('Could not load matches', this.ui.apiMessage(e)); },
    });
  }

  async remove(m: MatchListItem): Promise<void> {
    const ok = await this.ui.confirm('Delete this match?', `${m.title}: every ball and the scorecard will be deleted and its fixture set back to scheduled. This cannot be undone.`, 'Delete', true);
    if (!ok) return;
    try {
      await firstValueFrom(this.api.deleteMatch(m.id));
      this.ui.toast('Match deleted');
      this.load();
    } catch (e) {
      this.ui.error('Could not delete', this.ui.apiMessage(e));
    }
  }
}

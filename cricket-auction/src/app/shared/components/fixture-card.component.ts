import { Component, computed, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Fixture } from '../../core/models/models';
import { LeagueService } from '../../core/services/league.service';
import { environment } from '../../../environments/environment';

/** One match: teams, date/venue, status and (when linked) a Run Count live/scorecard link. */
@Component({
  selector: 'app-fixture-card',
  standalone: true,
  imports: [DatePipe],
  template: `
    @let f = fixture();
    <article class="npl-card fixture" [class.live]="f.status === 'live'">
      <header class="d-flex justify-content-between align-items-center px-3 pt-3">
        <span class="small text-muted-npl">Match {{ f.match_no }} · {{ f.stage }}</span>
        <span class="badge rounded-pill" [class]="badgeClass()">{{ statusLabel() }}</span>
      </header>
      <div class="teams px-3 py-3">
        <div class="team" [class.winner]="f.winner_team_id === f.team_a_id">
          <span class="crest">@if (logoA()) { <img [src]="logoA()" alt=""> } @else { {{ (f.team_a_short ?? '?').toUpperCase() }} }</span>
          <span class="name">{{ f.team_a_name ?? 'TBA' }}</span>
        </div>
        <span class="vs">VS</span>
        <div class="team" [class.winner]="f.winner_team_id === f.team_b_id">
          <span class="crest">@if (logoB()) { <img [src]="logoB()" alt=""> } @else { {{ (f.team_b_short ?? '?').toUpperCase() }} }</span>
          <span class="name">{{ f.team_b_name ?? 'TBA' }}</span>
        </div>
      </div>
      <footer class="px-3 pb-3">
        @if (f.result_text) { <p class="result mb-2"><i class="bi bi-trophy-fill text-warning" aria-hidden="true"></i> {{ f.result_text }}</p> }
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 small text-muted-npl">
          <span><i class="bi bi-calendar3" aria-hidden="true"></i> {{ f.match_date | date: 'EEE d MMM, h:mm a' }}</span>
          @if (f.venue) { <span><i class="bi bi-geo-alt" aria-hidden="true"></i> {{ f.venue }}</span> }
        </div>
        @if (scoreUrl()) {
          <a class="btn btn-sm w-100 mt-3 btn-icon justify-content-center" [class.btn-accent]="f.status === 'live'" [class.btn-outline-primary]="f.status !== 'live'"
             [href]="scoreUrl()" target="_blank" rel="noopener">
            <i class="bi" [class.bi-broadcast]="f.status === 'live'" [class.bi-card-list]="f.status !== 'live'" aria-hidden="true"></i>
            {{ f.status === 'live' ? 'Watch live score' : 'Full scorecard' }} <span class="visually-hidden">(opens in a new tab)</span>
          </a>
        }
      </footer>
    </article>
  `,
  styles: [`
    .fixture.live { border-color: var(--npl-orange); box-shadow: 0 0 0 2px rgba(244,122,32,.25); }
    .teams { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: .75rem; text-align: center; }
    .team { display: flex; flex-direction: column; align-items: center; gap: .4rem; min-width: 0; }
    .team .name { font-weight: 700; font-size: .95rem; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .team.winner .name { color: var(--npl-green-dark); }
    .crest { width: 56px; height: 56px; border-radius: 50%; overflow: hidden; display: grid; place-items: center; background: var(--npl-navy-800);
      color: #fff; font-family: 'Barlow Condensed', sans-serif; font-weight: 800; font-size: 1.1rem; }
    .crest img { width: 100%; height: 100%; object-fit: cover; background: #fff; }
    .vs { font-family: 'Barlow Condensed', sans-serif; font-weight: 800; color: var(--npl-orange); font-size: 1.25rem; }
    .result { font-weight: 600; }
  `],
})
export class FixtureCardComponent {
  private readonly league = inject(LeagueService);
  readonly fixture = input.required<Fixture>();

  protected readonly logoA = computed(() => this.league.logoUrl(this.fixture().team_a_logo));
  protected readonly logoB = computed(() => this.league.logoUrl(this.fixture().team_b_logo));
  protected readonly scoreUrl = computed(() => {
    const id = this.fixture().runcount_match_id;
    return id && environment.runCountUrl ? `${environment.runCountUrl}/${encodeURIComponent(id)}` : null;
  });
  protected readonly statusLabel = computed(() => ({
    scheduled: 'Upcoming', live: 'Live', completed: 'Completed', abandoned: 'Abandoned',
  })[this.fixture().status] ?? this.fixture().status);
  protected readonly badgeClass = computed(() => ({
    scheduled: 'text-bg-light border', live: 'text-bg-warning', completed: 'text-bg-success', abandoned: 'text-bg-secondary',
  })[this.fixture().status] ?? 'text-bg-light');
}

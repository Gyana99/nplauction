import { Component, computed, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { CompletedMatch } from '../../../core/models/models';
import { TeamCrestComponent } from './team-crest.component';
import { PerformerCardComponent } from './performer-card.component';
import { parseDate, tournamentLabel, superOverScores, teamScores } from './match-utils';

/** Card for a completed match: final scores, winner, result, best batsman and best bowler. */
@Component({
  selector: 'app-completed-match-card',
  standalone: true,
  imports: [RouterLink, DatePipe, TeamCrestComponent, PerformerCardComponent],
  template: `
    @let m = match();
    <article class="npl-card cm">
      <header class="cm-head">
        <div class="min-w-0">
          <div class="tour text-truncate">{{ tour() }}</div>
          <div class="sub text-truncate">@if (m.matchNo) { Match {{ m.matchNo }} · } {{ m.stage || m.format || 'Match' }}@if (date(); as d) { · {{ d | date: 'EEE d MMM y' }} }</div>
        </div>
        <span class="badge rounded-pill" [class]="badge().cls">{{ badge().label }}</span>
      </header>

      <div class="cm-body">
        @for (side of sides(); track side.idx) {
          <div class="row-team" [class.winner]="side.winner" [class.loser]="hasWinner() && !side.winner">
            <app-team-crest [logo]="side.logo" [name]="side.name" [short]="side.short" size="2.25rem" />
            <span class="tname text-truncate">{{ side.name || 'TBA' }}@if (side.winner) { <i class="bi bi-trophy-fill trophy" aria-label="winner"></i> }</span>
            <span class="tscore">
              @for (s of side.scores; track $index; let last = $last) {
                <span>{{ s.runs }}/{{ s.wickets }}</span><small class="ov">({{ s.overs }})</small>@if (!last) { <span class="amp">&amp;</span> }
              } @empty { <small class="text-muted-npl">—</small> }
            </span>
          </div>
        }
        @if (superOvers().length) {
          <p class="so"><i class="bi bi-lightning-charge-fill" aria-hidden="true"></i> Super over:
            @for (s of superOvers(); track $index; let last = $last) { {{ s.team }} {{ s.runs }}/{{ s.wickets }}@if (!last) { · } }</p>
        }
        <p class="result" [class.neutral]="!hasWinner()">{{ m.result || 'Result not recorded' }}</p>

        @if (m.hasScorecard) {
          <div class="perfs">
            <app-performer-card kind="bat" [bat]="m.bestBatsman" [compact]="true" />
            <app-performer-card kind="bowl" [bowl]="m.bestBowler" [compact]="true" />
          </div>
        }
      </div>

      <footer class="cm-foot">
        <p class="info text-truncate"><i class="bi bi-geo-alt" aria-hidden="true"></i> {{ m.venue || 'Venue TBC' }}</p>
        @if (m.hasScorecard && m.id) {
          <a class="btn btn-outline-primary btn-sm w-100 btn-icon justify-content-center mt-2" [routerLink]="['/live', m.id]" [queryParams]="{ from: 'completed' }">
            <i class="bi bi-card-list" aria-hidden="true"></i> View full scorecard
          </a>
        } @else {
          <p class="info mt-2 mb-0"><i class="bi bi-info-circle" aria-hidden="true"></i> No ball-by-ball scorecard for this match.</p>
        }
      </footer>
    </article>
  `,
  styles: [`
    .cm { display: flex; flex-direction: column; overflow: hidden; }
    .cm-head { display: flex; justify-content: space-between; align-items: flex-start; gap: .5rem; padding: .8rem 1rem .6rem; border-bottom: 1px solid var(--bs-border-color-translucent); }
    .tour { font-weight: 700; font-size: .85rem; }
    .sub { font-size: .75rem; color: var(--npl-muted); }
    .min-w-0 { min-width: 0; }
    .cm-body { padding: .6rem 1rem .25rem; flex: 1; }
    .row-team { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: .6rem; padding: .3rem 0; }
    .row-team.loser { color: var(--npl-muted); }
    .tname { font-weight: 700; font-size: .95rem; }
    .row-team.winner .tname { color: var(--npl-green-dark); }
    .trophy { color: var(--npl-gold); margin-left: .35rem; font-size: .85rem; }
    .tscore { font-family: 'Barlow Condensed', sans-serif; font-weight: 800; font-size: 1.45rem; white-space: nowrap; line-height: 1; }
    .row-team.loser .tscore { font-weight: 600; }
    .tscore .ov { font-family: Inter, system-ui, sans-serif; font-size: .72rem; font-weight: 500; color: var(--npl-muted); margin-left: .2rem; }
    .amp { margin: 0 .25rem; font-size: .9rem; color: var(--npl-muted); }
    .so { font-size: .78rem; color: var(--npl-muted); margin: .25rem 0 0; }
    .result { margin: .5rem 0 0; font-weight: 700; font-size: .9rem; color: var(--npl-green-dark); }
    .result.neutral { color: var(--npl-muted); }
    .perfs { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; margin-top: .75rem; }
    @media (max-width: 339.98px) { .perfs { grid-template-columns: 1fr; } }
    .cm-foot { padding: .5rem 1rem 1rem; }
    .info { font-size: .78rem; color: var(--npl-muted); margin: 0; }
  `],
})
export class CompletedMatchCardComponent {
  readonly match = input.required<CompletedMatch>();

  protected readonly hasWinner = computed(() => this.match().winnerSide !== null);
  protected readonly sides = computed(() => {
    const m = this.match();
    const refs = [m.teamA, m.teamB];
    return [0, 1].map((idx) => ({
      idx,
      name: m.teams[idx] ?? refs[idx]?.name ?? null,
      logo: refs[idx]?.logo ?? null,
      short: refs[idx]?.short ?? null,
      scores: teamScores(m.summary?.scores, m.teams[idx]),
      winner: m.winnerSide === idx,
    }));
  });
  protected readonly superOvers = computed(() => superOverScores(this.match().summary?.scores));
  protected readonly tour = computed(() => tournamentLabel(this.match().tournamentName, this.match().season));
  protected readonly date = computed(() => parseDate(this.match().fixtureDate ?? this.match().matchDate));
  protected readonly badge = computed(() => ({
    won: { label: 'Result', cls: 'text-bg-success' },
    tied: { label: 'Tied', cls: 'text-bg-warning' },
    no_result: { label: 'No result', cls: 'text-bg-secondary' },
    abandoned: { label: 'Abandoned', cls: 'text-bg-secondary' },
    live: { label: 'Live', cls: 'text-bg-danger' },
  })[this.match().outcome]);
}

import { Component, computed, input } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LiveMatch } from '../../../core/models/models';
import { TeamCrestComponent } from './team-crest.component';
import { BallStripComponent } from './ball-strip.component';
import { parseDate, tournamentLabel, teamScores, tossText } from './match-utils';

/** Card for a match in progress: scores first, then rates, batters, bowler and the last balls. */
@Component({
  selector: 'app-live-match-card',
  standalone: true,
  imports: [RouterLink, DatePipe, DecimalPipe, TeamCrestComponent, BallStripComponent],
  template: `
    @let m = match();
    @let l = m.live;
    <article class="npl-card lm">
      <header class="lm-head">
        <div class="min-w-0">
          <div class="tour text-truncate">{{ tour() }}</div>
          <div class="sub text-truncate">@if (m.matchNo) { Match {{ m.matchNo }} · } {{ m.stage || m.format }}@if (m.stage && m.format) { · {{ m.format }} }</div>
        </div>
        <span class="live-pill" role="status"><span class="pulse" aria-hidden="true"></span> LIVE</span>
      </header>

      <div class="lm-body">
        @for (side of sides(); track side.idx) {
          <div class="row-team" [class.batting]="side.batting">
            <app-team-crest [logo]="side.logo" [name]="side.name" [short]="side.short" size="2.25rem" />
            <span class="tname text-truncate">{{ side.name || 'TBA' }} @if (side.batting) { <i class="bi bi-circle-fill bat-dot" aria-label="batting"></i> }</span>
            <span class="tscore">
              @for (s of side.scores; track $index; let last = $last) {
                <span [class.main]="last">{{ s.runs }}/{{ s.wickets }}</span><small class="ov">({{ s.overs }})</small>@if (!last) { <span class="amp">&amp;</span> }
              } @empty { <small class="text-muted-npl">Yet to bat</small> }
            </span>
          </div>
        }

        @if (l) {
          <div class="rates">
            <span><abbr title="Current run rate">CRR</abbr> <b>{{ l.currentRunRate | number: '1.2-2' }}</b></span>
            @if (l.requiredRunRate !== null) { <span><abbr title="Required run rate">RRR</abbr> <b>{{ l.requiredRunRate | number: '1.2-2' }}</b></span> }
            @if (l.target) { <span>Target <b>{{ l.target }}</b></span> }
          </div>
          @if (l.target && l.runsNeeded !== null) {
            <p class="need">@if (l.runsNeeded > 0) { {{ battingName() }} need {{ l.runsNeeded }} run{{ l.runsNeeded === 1 ? '' : 's' }}@if (l.ballsRemaining !== null) { from {{ l.ballsRemaining }} ball{{ l.ballsRemaining === 1 ? '' : 's' }} } } @else { Scores level or target reached }</p>
          } @else if (l.ballsRemaining !== null) {
            <p class="need muted">{{ l.inningsLabel }} · {{ l.ballsRemaining }} balls remaining</p>
          }

          @if (l.striker || l.bowler) {
            <div class="players">
              <div class="min-w-0">
                @if (l.striker; as b) { <div class="pl text-truncate"><i class="bi bi-person-fill" aria-hidden="true"></i> <b>{{ b.name }}*</b> {{ b.runs }} <small>({{ b.balls }})</small></div> }
                @if (l.nonStriker; as b) { <div class="pl text-truncate"><i class="bi bi-person" aria-hidden="true"></i> {{ b.name }} {{ b.runs }} <small>({{ b.balls }})</small></div> }
              </div>
              @if (l.bowler; as b) {
                <div class="pl bowler text-truncate"><i class="bi bi-record-circle" aria-hidden="true"></i> {{ b.name }} <b>{{ b.wickets }}-{{ b.runs }}</b><small> ({{ b.overs }})</small></div>
              }
            </div>
          } @else if (l.pending) {
            <p class="need muted">Innings break</p>
          }
          @if (l.recentBalls.length) {
            <div class="recent"><span class="lbl">Recent</span><app-ball-strip [balls]="l.recentBalls" size="1.6rem" /></div>
          }
        }
      </div>

      <footer class="lm-foot">
        @if (toss()) { <p class="info"><i class="bi bi-coin" aria-hidden="true"></i> {{ toss() }}</p> }
        <p class="info"><i class="bi bi-geo-alt" aria-hidden="true"></i> {{ m.venue || 'Venue TBC' }}@if (date(); as d) { · {{ d | date: 'd MMM y' }} }</p>
        <a class="btn btn-accent btn-sm w-100 btn-icon justify-content-center mt-2" [routerLink]="['/live', m.id]">
          <i class="bi bi-card-list" aria-hidden="true"></i> View full scorecard
        </a>
      </footer>
    </article>
  `,
  styles: [`
    .lm { display: flex; flex-direction: column; overflow: hidden; border-color: rgba(244,122,32,.45); }
    .lm-head { display: flex; justify-content: space-between; align-items: flex-start; gap: .5rem; padding: .8rem 1rem .6rem;
      background: linear-gradient(90deg, var(--npl-navy-900), var(--npl-navy-700)); color: #fff; }
    .tour { font-weight: 700; font-size: .85rem; }
    .sub { font-size: .75rem; color: #b6c3d8; }
    .min-w-0 { min-width: 0; }
    .live-pill { display: inline-flex; align-items: center; gap: .35rem; background: #d32f2f; color: #fff; font-weight: 800; font-size: .7rem;
      letter-spacing: .08em; padding: .25rem .55rem; border-radius: 999px; flex: none; }
    .pulse { width: .5rem; height: .5rem; border-radius: 50%; background: #fff; box-shadow: 0 0 0 0 rgba(255,255,255,.8); animation: pulse 1.4s infinite; }
    @keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(255,255,255,.75); } 70% { box-shadow: 0 0 0 .45rem rgba(255,255,255,0); } 100% { box-shadow: 0 0 0 0 rgba(255,255,255,0); } }
    .lm-body { padding: .75rem 1rem .25rem; flex: 1; }
    .row-team { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: .6rem; padding: .35rem 0; color: var(--npl-muted); }
    .row-team.batting { color: var(--bs-body-color); }
    .tname { font-weight: 700; font-size: .95rem; }
    .bat-dot { font-size: .45rem; color: var(--npl-orange); vertical-align: middle; }
    .tscore { font-family: 'Barlow Condensed', sans-serif; font-weight: 700; font-size: 1.35rem; white-space: nowrap; text-align: right; line-height: 1; }
    .row-team.batting .tscore .main { font-size: 1.75rem; font-weight: 800; }
    .tscore .ov { font-family: Inter, system-ui, sans-serif; font-size: .75rem; font-weight: 500; color: var(--npl-muted); margin-left: .2rem; }
    .amp { margin: 0 .25rem; font-size: .9rem; color: var(--npl-muted); }
    .rates { display: flex; flex-wrap: wrap; gap: .25rem 1rem; font-size: .8rem; color: var(--npl-muted); margin-top: .4rem; padding-top: .5rem; border-top: 1px dashed var(--bs-border-color); }
    .rates b { color: var(--bs-body-color); margin-left: .25rem; }
    .rates abbr { text-decoration: none; cursor: help; }
    .need { font-size: .85rem; font-weight: 600; color: var(--npl-orange-dark); margin: .35rem 0 0; }
    .need.muted { color: var(--npl-muted); font-weight: 500; }
    .players { display: grid; grid-template-columns: 1fr; gap: .2rem; font-size: .82rem; margin-top: .55rem; padding: .5rem .6rem; border-radius: var(--npl-radius); background: var(--npl-surface); }
    @media (min-width: 400px) { .players { grid-template-columns: 1fr auto; align-items: end; } .players .bowler { text-align: right; } }
    .pl small { color: var(--npl-muted); }
    .recent { display: flex; align-items: center; gap: .5rem; margin-top: .6rem; overflow: hidden; }
    .recent .lbl { font-size: .7rem; text-transform: uppercase; letter-spacing: .06em; color: var(--npl-muted); flex: none; }
    .lm-foot { padding: .5rem 1rem 1rem; }
    .info { font-size: .78rem; color: var(--npl-muted); margin: .15rem 0 0; }
  `],
})
export class LiveMatchCardComponent {
  readonly match = input.required<LiveMatch>();

  protected readonly sides = computed(() => {
    const m = this.match();
    const names = m.teams ?? [m.teamA?.name ?? m.summary.scores[0]?.team ?? null, m.teamB?.name ?? null];
    const refs = [m.teamA, m.teamB];
    const battingSide = m.live?.battingSide ?? null;
    const current = m.summary.scores.find((s) => s.current)?.team;
    return [0, 1].map((idx) => ({
      idx,
      name: names[idx] ?? null,
      logo: refs[idx]?.logo ?? null,
      short: refs[idx]?.short ?? null,
      scores: teamScores(m.summary.scores, names[idx]),
      batting: battingSide !== null ? battingSide === idx : current === names[idx],
    }));
  });
  protected readonly battingName = computed(() => this.sides().find((s) => s.batting)?.name ?? 'Batting side');
  protected readonly toss = computed(() => tossText(this.match().teams, this.match().toss));
  protected readonly tour = computed(() => tournamentLabel(this.match().tournamentName, this.match().season));
  protected readonly date = computed(() => parseDate(this.match().fixtureDate ?? this.match().matchDate));
}

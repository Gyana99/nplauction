import { Component, computed, input } from '@angular/core';
import {
  ballClass, chipText, current, freeHitActive, isLimited, maxOversPerBowler, oversBowledToday, oversText,
  restrictionFor, summarize, testPosition,
} from './engine';
import { MatchState } from './models';

/** Scoreboard: score, run rate, target and match notes. Used on the scoring page and the live view (port of Run Count's board). */
@Component({
  selector: 'app-score-board',
  standalone: true,
  template: `
    @let st = match();
    @let i = inn();
    @let sm = sum();
    <section class="scoreboard" [class.freehit]="freeHit()" aria-live="polite">
      @if (showHead()) {
        <div class="sb-head">
          <h2>{{ st.setup.title }}</h2>
          @if (st.setup.venue) { <span><i class="bi bi-geo-alt" aria-hidden="true"></i> {{ st.setup.venue }}</span> }
          <span>{{ formatLabel() }}</span>
        </div>
      }
      <div class="sb-face">
        <div>
          <div class="sb-team">{{ st.setup.teams[i.battingTeam].name }}</div>
          <div class="sb-inn">{{ i.label }}@if (i.closed) { · {{ i.closeReason }} }</div>
        </div>
        <div class="text-end">
          <div class="sb-score" [attr.aria-label]="sm.runs + ' for ' + sm.wickets">{{ sm.runs }}/{{ sm.wickets }}</div>
          <div class="sb-overs"><strong>{{ sm.overs }}</strong> @if (i.oversLimit) { of {{ i.oversLimit }} } overs</div>
        </div>
      </div>
      <dl class="sb-figs">
        <div><dt>Run rate</dt><dd>{{ sm.runRate.toFixed(2) }}</dd></div>
        @if (i.target !== null) {
          <div><dt>Target</dt><dd>{{ i.target }}</dd></div>
          <div><dt>Need</dt><dd>{{ Math.max(i.target - sm.runs, 0) }}@if (i.oversLimit) {<small> off {{ ballsLeft() }}</small>}</dd></div>
          @if (i.oversLimit && ballsLeft() > 0) {
            <div><dt>Req. rate</dt><dd>{{ (Math.max(i.target - sm.runs, 0) / ballsLeft() * 6).toFixed(2) }}</dd></div>
          }
        }
        @if (isTest()) {
          <div><dt>Day</dt><dd>{{ st.day }} of {{ st.setup.days }}</dd></div>
          <div><dt>Overs today</dt><dd>{{ todayOvers() }}</dd></div>
          <div><dt>Position</dt><dd>{{ position() }}</dd></div>
        }
      </dl>
      @if (showOver()) {
        <div class="over-row mt-3">
          <span class="over-no">Over {{ Math.floor(sm.legalBalls / 6) + 1 }}</span>
          <ol class="balls" aria-label="Balls in this over">
            @for (d of overRow().balls; track d.seq) { <li [class]="'ball ' + ballClass(d)">{{ chip(d) }}</li> }
            @for (e of overRow().empties; track $index) { <li class="ball empty" aria-hidden="true"></li> }
          </ol>
        </div>
      }
      <ul class="sb-notes">
        @if (freeHit()) { <li class="hot">Free hit: only a run out can dismiss the batter</li> }
        @if (restriction(); as r) { <li>{{ r.phase }}: {{ r.maxOutside }} fielders outside the circle</li> }
        @if (bowlerQuota() !== null) { <li>Max {{ bowlerQuota() }} overs per bowler</li> }
        @if (isTest() && sm.legalBalls >= 480) { <li>New ball available</li> }
        @if (i.dls) { <li>Revised target (DLS)</li> }
      </ul>
      <p class="sb-toss">{{ tossLine() }}</p>
    </section>
  `,
})
export class ScoreBoardComponent {
  readonly match = input.required<MatchState>();
  readonly showOver = input(false);
  readonly showHead = input(true);

  protected readonly Math = Math;
  protected readonly chip = chipText;
  protected readonly ballClass = ballClass;

  readonly inn = computed(() => current(this.match())!);
  readonly sum = computed(() => summarize(this.match(), this.inn()));
  readonly freeHit = computed(() => freeHitActive(this.match(), this.inn()));
  readonly restriction = computed(() => restrictionFor(this.match(), this.inn(), Math.floor(this.sum().legalBalls / 6)));
  readonly bowlerQuota = computed(() => maxOversPerBowler(this.match(), this.inn()));
  readonly ballsLeft = computed(() => (this.inn().oversLimit ?? 0) * 6 - this.sum().legalBalls);
  readonly overRow = computed(() => {
    const balls = this.sum().thisOver;
    const legal = balls.filter((d) => d.legal).length;
    return { balls, empties: Array.from({ length: Math.max(0, 6 - legal) }) };
  });

  isTest = () => !isLimited(this.match().setup);
  todayOvers = () => oversText(oversBowledToday(this.match()));

  formatLabel(): string {
    const st = this.match().setup;
    if (st.format === 'TEST') return `Test, ${st.days} days, ${st.oversPerDay} overs a day`;
    return `${st.format === 'CUSTOM' ? 'Custom' : st.format}, ${st.oversPerInnings} overs`;
  }

  tossLine(): string {
    const st = this.match().setup;
    return `${st.teams[st.tossWinner].name} won the toss and chose to ${st.tossDecision}`;
  }

  position(): string {
    const p = testPosition(this.match(), this.inn());
    if (p.needs !== null) return `Need ${Math.max(p.needs, 0)} to win`;
    return p.diff >= 0 ? `Lead by ${p.diff}` : `Trail by ${-p.diff}`;
  }
}

import { Component, computed, input, signal } from '@angular/core';
import { summarize } from './engine';
import { MatchState } from './models';

/** Full scorecard with innings tabs: batting, extras, FoW, bowling (port of Run Count's scorecard). */
@Component({
  selector: 'app-scorecard',
  standalone: true,
  template: `
    @let st = match();
    @if (showTitle()) {
      <div class="mb-3">
        <h2 class="h5 mb-1">{{ st.setup.title }}</h2>
        <p class="small text-muted-npl mb-2">{{ st.setup.venue }}{{ st.setup.venue ? ', ' : '' }}{{ st.setup.date }}</p>
        @if (st.result) { <p class="result-banner mb-0">{{ st.result }}</p> }
      </div>
    }
    <div class="seg mb-3" role="group" aria-label="Innings">
      @for (i of st.innings; track i.index) {
        <button type="button" [class.on]="selected() === i.index" [attr.aria-pressed]="selected() === i.index" (click)="picked.set(i.index)">
          {{ st.setup.teams[i.battingTeam].name }} · {{ i.label }}
        </button>
      }
    </div>

    @if (data(); as d) {
      <section class="panel mb-3">
        <div class="panel-head">
          <h2>{{ st.setup.teams[d.inn.battingTeam].name }} batting</h2>
          <strong>{{ d.sum.runs }}/{{ d.sum.wickets }} <span class="small text-muted-npl">({{ d.sum.overs }} ov)</span></strong>
        </div>
        <div class="table-responsive">
          <table class="table table-score">
            <thead><tr><th scope="col">Batter</th><th scope="col"></th><th scope="col" class="num">R</th><th scope="col" class="num">B</th>
              <th scope="col" class="num">4s</th><th scope="col" class="num">6s</th><th scope="col" class="num">SR</th></tr></thead>
            <tbody>
              @for (b of d.sum.batters; track b.id) {
                <tr [class.on-strike]="b.onStrike">
                  <td>{{ b.name }}</td><td class="small text-muted-npl">{{ b.howOut }}</td>
                  <td class="num"><strong>{{ b.runs }}</strong></td><td class="num">{{ b.balls }}</td><td class="num">{{ b.fours }}</td>
                  <td class="num">{{ b.sixes }}</td><td class="num">{{ b.strikeRate.toFixed(1) }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="panel-body small">
          <p class="mb-1"><strong>Extras {{ d.sum.extras.total }}</strong>
            <span class="text-muted-npl"> (b {{ d.sum.extras.byes }}, lb {{ d.sum.extras.legbyes }}, w {{ d.sum.extras.wides }}, nb {{ d.sum.extras.noballs }}, p {{ d.sum.extras.penalty }})</span></p>
          <p class="mb-1"><strong>Total {{ d.sum.runs }}/{{ d.sum.wickets }}</strong>
            <span class="text-muted-npl"> ({{ d.sum.overs }} overs, RR {{ d.sum.runRate.toFixed(2) }})@if (d.inn.closeReason) { · {{ d.inn.closeReason }} }</span></p>
          @if (d.sum.didNotBat.length) { <p class="mb-1"><span class="text-muted-npl">Did not bat:</span> {{ d.sum.didNotBat.join(', ') }}</p> }
          @if (d.sum.fow.length) {
            <p class="mb-0"><span class="text-muted-npl">Fall of wickets:</span>
              @for (f of d.sum.fow; track f.n) { {{ f.score }}-{{ f.n }} ({{ f.name }}, {{ f.over }} ov){{ $last ? '' : ', ' }} }</p>
          }
        </div>
      </section>

      <section class="panel">
        <div class="panel-head"><h2>{{ st.setup.teams[d.inn.bowlingTeam].name }} bowling</h2></div>
        <div class="table-responsive">
          <table class="table table-score">
            <thead><tr><th scope="col">Bowler</th><th scope="col" class="num">O</th><th scope="col" class="num">M</th><th scope="col" class="num">R</th>
              <th scope="col" class="num">W</th><th scope="col" class="num">Wd</th><th scope="col" class="num">Nb</th><th scope="col" class="num">Econ</th></tr></thead>
            <tbody>
              @for (b of d.sum.bowlers; track b.id) {
                <tr><td>{{ b.name }}</td><td class="num">{{ b.overs }}</td><td class="num">{{ b.maidens }}</td><td class="num">{{ b.runs }}</td>
                  <td class="num"><strong>{{ b.wickets }}</strong></td><td class="num">{{ b.wides }}</td><td class="num">{{ b.noballs }}</td>
                  <td class="num">{{ b.economy.toFixed(2) }}</td></tr>
              } @empty { <tr><td colspan="8" class="text-muted-npl small">No balls bowled yet.</td></tr> }
            </tbody>
          </table>
        </div>
      </section>
    }
  `,
})
export class ScorecardComponent {
  readonly match = input.required<MatchState>();
  readonly showTitle = input(true);
  protected readonly picked = signal<number | null>(null);

  readonly selected = computed(() => this.picked() ?? this.match().innings.length - 1);
  readonly data = computed(() => {
    const s = this.match();
    const inn = s.innings[this.selected()] ?? s.innings[s.innings.length - 1];
    return inn ? { inn, sum: summarize(s, inn) } : null;
  });
}

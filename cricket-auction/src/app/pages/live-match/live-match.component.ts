import { Component, OnDestroy, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LeagueService } from '../../core/services/league.service';
import { LiveBall, LiveMatchDetail } from '../../core/models/models';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';

/** One match: live summary (polled every 3 s while live) and the full scorecard. */
@Component({
  selector: 'app-live-match',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header [title]="m()?.title || 'Match'" [parent]="{ label: 'Live scores', path: '/live' }" crumb="Scorecard"
      [subtitle]="m() ? (m()!.tournamentName ? m()!.tournamentName + ' · ' : '') + (m()!.venue || 'Venue TBC') + ' · ' + m()!.matchDate : ''" />
    <section class="section-sm">
      <div class="container">
        @if (notFound()) {
          <app-empty-state icon="bi-question-circle" title="Match not found" message="It may have been removed.">
            <a class="btn btn-primary" routerLink="/live">All matches</a>
          </app-empty-state>
        } @else if (!m()) {
          <div class="skeleton" style="height: 320px"></div>
        } @else {
          @if (m(); as x) {
            <div class="card summary mb-4">
              <div class="card-body">
                <div class="d-flex justify-content-between align-items-center mb-2">
                  <span class="small text-body-secondary">{{ x.teams[x.toss.winner] }} won the toss and chose to {{ x.toss.decision }}</span>
                  @if (x.status === 'live') { <span class="badge text-bg-danger">LIVE · updates every 3 s</span> } @else { <span class="badge text-bg-success">Result</span> }
                </div>
                @for (s of x.summary.scores; track $index) {
                  <div class="d-flex justify-content-between line" [class.current]="s.current">
                    <span>{{ s.team }} <small class="text-body-secondary">{{ s.label }}</small></span>
                    <span class="text-nowrap">{{ s.runs }}/{{ s.wickets }} <small class="text-body-secondary">({{ s.overs }})</small></span>
                  </div>
                }
                @if (x.current; as c) {
                  <div class="row g-2 small mt-2">
                    <div class="col-sm-6"><i class="bi bi-person-fill" aria-hidden="true"></i> {{ c.striker }}* · {{ c.nonStriker }}</div>
                    <div class="col-sm-6"><i class="bi bi-record-circle" aria-hidden="true"></i> {{ c.bowler || '—' }}</div>
                  </div>
                  <div class="d-flex flex-wrap gap-1 mt-2" aria-label="This over">
                    @for (b of c.thisOver; track $index) { <span class="ball" [class.w]="b.wicket" [class.b4]="b.boundary && b.runs === 4" [class.b6]="b.boundary && b.runs === 6" [class.x]="!b.legal">{{ label(b) }}</span> }
                    @empty { <span class="small text-body-secondary">New over</span> }
                  </div>
                }
                @if (x.result) { <p class="result mt-3 mb-0">{{ x.result }}</p> }
              </div>
            </div>

            @if (x.scorecard.length > 1) {
              <div class="btn-group flex-wrap mb-3" role="tablist" aria-label="Innings">
                @for (inn of x.scorecard; track inn.no; let i = $index) {
                  <button type="button" role="tab" class="btn btn-sm" [class.btn-primary]="tab() === i" [class.btn-outline-primary]="tab() !== i" [attr.aria-selected]="tab() === i" (click)="tab.set(i)">
                    {{ x.teams[inn.battingSide] }} · {{ inn.label }}
                  </button>
                }
              </div>
            }
            @if (x.scorecard[tab()]; as inn) {
              <div class="card mb-4">
                <div class="card-header d-flex justify-content-between flex-wrap gap-2">
                  <strong>{{ x.teams[inn.battingSide] }} · {{ inn.label }}</strong>
                  <span>{{ inn.runs }}/{{ inn.wickets }} ({{ inn.overs }} ov, RR {{ inn.runRate }})@if (inn.target) { · target {{ inn.target }} }</span>
                </div>
                <div class="table-responsive">
                  <table class="table table-sm mb-0 sc">
                    <thead><tr><th scope="col">Batter</th><th scope="col"></th><th scope="col" class="n">R</th><th scope="col" class="n">B</th><th scope="col" class="n">4s</th><th scope="col" class="n">6s</th><th scope="col" class="n">SR</th></tr></thead>
                    <tbody>
                      @for (b of inn.batting; track $index) {
                        <tr><td class="fw-semibold">{{ b.name }}</td><td class="small text-body-secondary">{{ b.how_out }}</td>
                          <td class="n fw-bold">{{ b.runs }}</td><td class="n">{{ b.balls }}</td><td class="n">{{ b.fours }}</td><td class="n">{{ b.sixes }}</td>
                          <td class="n">{{ b.balls ? (b.runs * 100 / b.balls).toFixed(1) : '-' }}</td></tr>
                      }
                      <tr><td>Extras</td><td class="small text-body-secondary">w {{ inn.extras.wides }}, nb {{ inn.extras.noballs }}, b {{ inn.extras.byes }}, lb {{ inn.extras.legbyes }}, p {{ inn.extras.penalty }}</td>
                        <td class="n fw-bold">{{ inn.extras.wides + inn.extras.noballs + inn.extras.byes + inn.extras.legbyes + inn.extras.penalty }}</td><td colspan="4"></td></tr>
                    </tbody>
                  </table>
                  <table class="table table-sm mb-0 sc">
                    <thead><tr><th scope="col">Bowler</th><th scope="col" class="n">O</th><th scope="col" class="n">M</th><th scope="col" class="n">R</th><th scope="col" class="n">W</th><th scope="col" class="n">Econ</th><th scope="col" class="n">Wd/Nb</th></tr></thead>
                    <tbody>
                      @for (b of inn.bowling; track $index) {
                        <tr><td class="fw-semibold">{{ b.name }}</td><td class="n">{{ b.overs }}</td><td class="n">{{ b.maidens }}</td><td class="n">{{ b.runs }}</td>
                          <td class="n fw-bold">{{ b.wickets }}</td><td class="n">{{ econ(b.runs, b.overs) }}</td><td class="n">{{ b.wides }}/{{ b.noballs }}</td></tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            } @else { <p class="text-body-secondary">The scorecard appears after the first ball.</p> }
          }
        }
      </div>
    </section>
  `,
  styles: [`
    .summary { border-radius: 1rem; }
    .line { font-size: 1.15rem; padding: .2rem 0; }
    .line.current { font-weight: 800; }
    .result { color: var(--npl-green-dark, #198754); font-weight: 700; }
    .ball { min-width: 2rem; height: 2rem; padding: 0 .35rem; border-radius: 1rem; display: inline-grid; place-items: center; font-weight: 700; font-size: .8rem; background: var(--bs-secondary-bg); }
    .ball.b4 { background: #0d6efd; color: #fff; } .ball.b6 { background: #6f42c1; color: #fff; }
    .ball.w { background: #dc3545; color: #fff; } .ball.x { outline: 2px dashed #fd7e14; }
    .sc th.n, .sc td.n { text-align: right; width: 3.5rem; }
  `],
})
export class LiveMatchComponent implements OnInit, OnDestroy {
  readonly id = input.required<string>();
  private readonly league = inject(LeagueService);
  readonly m = signal<LiveMatchDetail | null>(null);
  readonly notFound = signal(false);
  readonly tab = signal(0);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  ngOnInit(): void { this.poll(); }

  ngOnDestroy(): void { this.stopped = true; if (this.timer) clearTimeout(this.timer); }

  label(b: LiveBall): string {
    if (b.wicket) return 'W';
    const pre = b.extra === 'wide' ? 'wd' : b.extra === 'noball' ? 'nb' : b.extra === 'bye' ? 'b' : b.extra === 'legbye' ? 'lb' : '';
    return pre ? `${b.runs || ''}${pre}` : String(b.runs);
  }

  econ(runs: number, overs: string): string {
    const [o, b] = overs.split('.').map(Number);
    const balls = o * 6 + (b || 0);
    return balls ? (runs * 6 / balls).toFixed(2) : '-';
  }

  private poll(): void {
    this.league.liveMatch(this.id()).subscribe({
      next: (r) => {
        const first = !this.m();
        if (first || this.m()!.version !== r.version) this.m.set(r);
        if (first || r.status === 'live') this.tab.set(Math.max(0, r.scorecard.length - 1));
        this.schedule(r.status === 'live');
      },
      error: (e) => { if (e?.status === 404) this.notFound.set(true); else this.schedule(true); },
    });
  }

  private schedule(live: boolean): void {
    if (this.stopped || !live) return;
    this.timer = setTimeout(() => this.poll(), document.hidden ? 15000 : 3000);
  }
}

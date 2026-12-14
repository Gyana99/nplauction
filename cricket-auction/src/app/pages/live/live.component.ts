import { Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LeagueService } from '../../core/services/league.service';
import { LiveMatch } from '../../core/models/models';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { ResultsComponent } from '../results/results.component';
import { PointsTableComponent } from '../points-table/points-table.component';

/** Live matches (refresh every 15 seconds), plus Results and Points Table tabs. */
@Component({
  selector: 'app-live',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent, ResultsComponent, PointsTableComponent],
  template: `
    <app-page-header title="Live scores" subtitle="Ball-by-ball scores from every NPL match, straight from the scorers." />
    <section class="section-sm">
      <div class="container">
        <nav class="live-tabs" aria-label="Live scores, results and points table">
          <a class="live-tab" routerLink="/live" [queryParams]="{}" [class.active]="view() === 'live'" [attr.aria-current]="view() === 'live' ? 'page' : null">
            <i class="bi bi-broadcast" aria-hidden="true"></i> Live
            @if (liveCount()) { <span class="badge text-bg-danger ms-1">{{ liveCount() }}</span> }
          </a>
          <a class="live-tab" routerLink="/live" [queryParams]="{ tab: 'results' }" [class.active]="view() === 'results'" [attr.aria-current]="view() === 'results' ? 'page' : null">
            <i class="bi bi-trophy" aria-hidden="true"></i> Results
          </a>
          <a class="live-tab" routerLink="/live" [queryParams]="{ tab: 'points-table' }" [class.active]="view() === 'points-table'" [attr.aria-current]="view() === 'points-table' ? 'page' : null">
            <i class="bi bi-table" aria-hidden="true"></i> Points Table
          </a>
        </nav>

        @if (view() === 'results') {
          <app-results embedded />
        } @else if (view() === 'points-table') {
          <app-points-table embedded />
        } @else if (matches() === undefined) {
          <div class="row g-4">@for (n of [1, 2, 3]; track n) { <div class="col-md-6 col-lg-4"><div class="skeleton" style="height: 200px"></div></div> }</div>
        } @else if (matches() === null) {
          <app-empty-state icon="bi-wifi-off" title="Couldn't load scores" message="Please refresh the page or try again later." />
        } @else if (!liveMatches().length) {
          <app-empty-state icon="bi-broadcast" title="No match is live right now" message="Scores appear here as soon as the first ball is bowled.">
            <div class="d-flex flex-wrap justify-content-center gap-2">
              <a class="btn btn-primary" routerLink="/fixtures">See fixtures</a>
              <a class="btn btn-outline-primary" routerLink="/live" [queryParams]="{ tab: 'results' }">See results</a>
            </div>
          </app-empty-state>
        } @else {
          <div class="row g-4">
            @for (m of liveMatches(); track m.id) {
              <div class="col-md-6 col-lg-4">
                <a class="card live-card h-100 text-reset text-decoration-none" [routerLink]="['/live', m.id]">
                  <div class="card-body">
                    <div class="d-flex justify-content-between align-items-center small mb-2">
                      <span class="text-body-secondary text-truncate">@if (m.matchNo) { Match {{ m.matchNo }} · {{ m.stage }} } @else { {{ m.title }} }</span>
                      @if (m.status === 'live') { <span class="badge text-bg-danger"><span class="dot" aria-hidden="true"></span> LIVE</span> }
                      @else { <span class="badge text-bg-success">Result</span> }
                    </div>
                    @for (s of m.summary.scores; track $index) {
                      <div class="d-flex justify-content-between score" [class.fw-bold]="s.current">
                        <span class="text-truncate">{{ s.team }}</span><span class="text-nowrap">{{ s.runs }}/{{ s.wickets }} <small class="text-body-secondary">({{ s.overs }})</small></span>
                      </div>
                    }
                    @if (m.result) { <p class="result mt-2 mb-0">{{ m.result }}</p> }
                    <p class="small text-body-secondary mt-2 mb-0">{{ m.venue || 'Venue TBC' }} · {{ m.matchDate }}</p>
                  </div>
                </a>
              </div>
            }
          </div>
        }
      </div>
    </section>
  `,
  styles: [`
    .live-tabs { display: flex; gap: .5rem; margin-bottom: 1.5rem; border-bottom: 1px solid var(--bs-border-color); overflow-x: auto; overflow-y: hidden; }
    .live-tab {
      display: inline-flex; align-items: center; gap: .4rem; padding: .75rem 1rem; min-height: 2.75rem; font-weight: 600;
      color: var(--npl-muted); text-decoration: none; border-bottom: 3px solid transparent; margin-bottom: -1px; white-space: nowrap;
    }
    @media (max-width: 575.98px) {
      .live-tabs { gap: 0; }
      .live-tab { flex: 1 1 0; justify-content: center; padding: .7rem .35rem; gap: .3rem; font-size: .875rem; }
    }
    .live-tab:hover { color: var(--bs-body-color); }
    .live-tab.active { color: var(--bs-body-color); border-bottom-color: var(--npl-orange); }
    .live-card { border-radius: 1rem; transition: transform .15s, box-shadow .15s; }
    .live-card:hover { transform: translateY(-2px); box-shadow: 0 .5rem 1.25rem rgba(0,0,0,.08); }
    .score { font-size: 1.05rem; padding: .15rem 0; }
    .result { color: var(--npl-green-dark, #198754); font-weight: 600; }
    .dot { display: inline-block; width: .5rem; height: .5rem; border-radius: 50%; background: #fff; animation: blink 1s infinite; }
    @keyframes blink { 50% { opacity: .2; } }
    @media (prefers-reduced-motion: reduce) { .dot { animation: none; } .live-card { transition: none; } }
  `],
})
export class LiveComponent implements OnInit, OnDestroy {
  private readonly league = inject(LeagueService);
  /** undefined = loading, null = error */
  readonly matches = signal<LiveMatch[] | null | undefined>(undefined);
  /** ?tab=results (bound by withComponentInputBinding). */
  readonly tab = input<string | undefined>();
  protected readonly view = computed(() => this.tab() === 'results' || this.tab() === 'points-table' ? this.tab()! : 'live');
  protected readonly liveMatches = computed(() => (this.matches() ?? []).filter((m) => m.status === 'live'));
  protected readonly liveCount = computed(() => this.liveMatches().length);
  private timer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.load();
    this.timer = setInterval(() => this.load(), 15000);
  }

  ngOnDestroy(): void { if (this.timer) clearInterval(this.timer); }

  private load(): void {
    this.league.liveMatches().subscribe({
      next: (m) => this.matches.set(m),
      error: () => { if (this.matches() === undefined) this.matches.set(null); },
    });
  }
}

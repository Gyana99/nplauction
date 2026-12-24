import { Component, DestroyRef, OnDestroy, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subscription, catchError, of } from 'rxjs';
import { LeagueService } from '../../core/services/league.service';
import { Fixture, LiveMatch } from '../../core/models/models';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { MatchListCardComponent } from '../../shared/components/match/match-list-card.component';
import { cardFromFixture, cardFromLive } from '../../shared/components/match/match-card.model';
import { PointsTableComponent } from '../points-table/points-table.component';
import { CompletedMatchesComponent } from './completed-matches.component';

type View = 'live' | 'upcoming' | 'completed' | 'points-table';
const LIVE_POLL_MS = 15000;

/**
 * Match centre: Live (polled every 15 s while the tab is open and the page is visible),
 * Upcoming fixtures, Completed match history and the Points Table.
 */
@Component({
  selector: 'app-live',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent, MatchListCardComponent, PointsTableComponent, CompletedMatchesComponent],
  template: `
    <app-page-header title="Match centre" subtitle="Live scores, upcoming fixtures and full results from every league match, straight from the scorers.">
      <a class="history-link" routerLink="/live" [queryParams]="{ tab: 'completed' }"><i class="bi bi-clock-history" aria-hidden="true"></i> View match history</a>
    </app-page-header>
    <section class="section-sm">
      <div class="container-xxl px-3 px-md-4">
        <nav class="mc-tabs" aria-label="Match centre sections">
          @for (t of tabs; track t.key) {
            <a class="mc-tab" routerLink="/live" [queryParams]="t.key === 'live' ? {} : { tab: t.key }" [class.active]="view() === t.key"
               [attr.aria-current]="view() === t.key ? 'page' : null">
              @if (t.key === 'live') { <span class="live-dot" [class.on]="liveCount()" aria-hidden="true"></span> }
              @else { <i class="bi {{ t.icon }}" aria-hidden="true"></i> }
              <span class="lbl">{{ t.label }}</span>@if (t.short) { <span class="lbl-short">{{ t.short }}</span> }
              @if (count(t.key); as c) { <span class="cnt" [class.hot]="t.key === 'live'">{{ c }}</span> }
            </a>
          }
        </nav>

        <div class="tab-pane-anim" [attr.data-view]="view()">
          @switch (view()) {
            @case ('points-table') { <app-points-table embedded /> }
            @case ('completed') { <app-completed-matches /> }
            @case ('upcoming') {
              @if (fixtures() === undefined) {
                <div class="grid">@for (n of [1, 2, 3]; track n) { <div class="skeleton sk" aria-hidden="true"></div> }</div>
              } @else if (fixtures() === null) {
                <app-empty-state icon="bi-wifi-off" title="Couldn't load fixtures" message="Check your connection and try again.">
                  <button type="button" class="btn btn-primary btn-icon" (click)="loadFixtures(true)"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i> Retry</button>
                </app-empty-state>
              } @else if (!upcoming().length) {
                <app-empty-state icon="bi-calendar-x" title="No upcoming matches" message="New fixtures appear here as soon as they are scheduled.">
                  <a class="btn btn-primary" routerLink="/live" [queryParams]="{ tab: 'completed' }">See completed matches</a>
                </app-empty-state>
              } @else {
                <div class="grid">@for (c of upcomingCards(); track c.key) { <app-match-list-card [card]="c" /> }</div>
              }
            }
            @default {
              @if (matches() === undefined) {
                <div class="grid">@for (n of [1, 2, 3]; track n) { <div class="skeleton sk" aria-hidden="true"></div> }</div>
                <span class="visually-hidden" role="status">Loading live matches…</span>
              } @else if (matches() === null) {
                <app-empty-state icon="bi-wifi-off" title="Couldn't load live scores" message="Check your connection and try again.">
                  <button type="button" class="btn btn-primary btn-icon" (click)="retryLive()"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i> Retry</button>
                </app-empty-state>
              } @else if (!liveMatches().length) {
                <app-empty-state icon="bi-broadcast" title="No match is live right now" message="Scores appear here as soon as the first ball is bowled.">
                  <div class="d-flex flex-wrap justify-content-center gap-2">
                    <a class="btn btn-primary btn-icon" routerLink="/live" [queryParams]="{ tab: 'completed' }"><i class="bi bi-trophy" aria-hidden="true"></i> Completed matches</a>
                    <a class="btn btn-outline-primary btn-icon" routerLink="/live" [queryParams]="{ tab: 'upcoming' }"><i class="bi bi-calendar3" aria-hidden="true"></i> Upcoming matches</a>
                  </div>
                </app-empty-state>
              } @else {
                @if (stale()) { <p class="small text-warning-emphasis mb-2"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i> Connection problem — showing the last scores we received. Retrying…</p> }
                <div class="grid">
                  @for (c of liveCards(); track c.key) { <app-match-list-card [card]="c" /> }
                </div>
                <p class="small text-muted-npl mt-3 mb-0"><i class="bi bi-arrow-repeat" aria-hidden="true"></i> Scores refresh automatically every 15 seconds.</p>
              }
            }
          }
        </div>
      </div>
    </section>
  `,
  styles: [`
    .history-link { display: inline-flex; align-items: center; gap: .4rem; margin-top: 1rem; color: #fff; font-weight: 600; text-decoration: none;
      padding: .45rem .9rem; border-radius: 999px; border: 1px solid rgba(255,255,255,.35); font-size: .9rem; }
    .history-link:hover { background: rgba(255,255,255,.1); color: #fff; }
    .mc-tabs { display: flex; gap: .25rem; margin-bottom: 1.25rem; border-bottom: 1px solid var(--bs-border-color); overflow-x: auto; overflow-y: hidden;
      scrollbar-width: none; position: sticky; top: var(--npl-header-h); z-index: 5; background: var(--bs-body-bg); }
    .mc-tabs::-webkit-scrollbar { display: none; }
    .mc-tab { display: inline-flex; align-items: center; gap: .45rem; padding: .75rem 1rem; min-height: 2.75rem; font-weight: 600; color: var(--npl-muted);
      text-decoration: none; border-bottom: 3px solid transparent; margin-bottom: -1px; white-space: nowrap; transition: color .15s, border-color .2s; }
    .mc-tab:hover { color: var(--bs-body-color); }
    .mc-tab.active { color: var(--bs-body-color); border-bottom-color: var(--npl-orange); }
    .mc-tab:focus-visible { outline: 2px solid var(--npl-orange); outline-offset: -2px; border-radius: .25rem; }
    .cnt { min-width: 1.35rem; height: 1.35rem; padding: 0 .35rem; border-radius: 999px; font-size: .72rem; font-weight: 700; display: inline-grid; place-items: center;
      background: var(--bs-secondary-bg); color: var(--bs-body-color); }
    .cnt.hot { background: #d32f2f; color: #fff; }
    .live-dot { width: .55rem; height: .55rem; border-radius: 50%; background: var(--npl-muted); }
    .live-dot.on { background: #d32f2f; animation: blink 1.2s infinite; }
    @keyframes blink { 50% { opacity: .25; } }
    @media (max-width: 575.98px) {
      .mc-tabs { gap: 0; }
      .mc-tab { flex: 1 0 auto; justify-content: center; padding: .65rem .55rem; gap: .3rem; font-size: .85rem; }
    }
    .lbl-short { display: none; }
    @media (max-width: 419.98px) { .mc-tab .bi { display: none; } .mc-tab { padding: .65rem .35rem; } .mc-tab:has(.lbl-short) .lbl { display: none; } .lbl-short { display: inline; } }
    @media (max-width: 359.98px) { .mc-tab { padding: .6rem .2rem; font-size: .78rem; gap: .2rem; } .cnt { min-width: 1.15rem; height: 1.15rem; font-size: .66rem; } }
    .tab-pane-anim { animation: npl-fade-up .3s var(--npl-ease) both; }
    .grid { display: grid; grid-template-columns: 1fr; gap: 1rem; }
    @media (min-width: 640px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (min-width: 1100px) { .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.25rem; } }
    .sk { height: 11rem; border-radius: var(--npl-radius-lg); }
  `],
})
export class LiveComponent implements OnInit, OnDestroy {
  private readonly league = inject(LeagueService);
  private readonly destroyRef = inject(DestroyRef);

  /** ?tab= (bound by withComponentInputBinding). "results" is the old name of "completed". */
  readonly tab = input<string | undefined>();
  protected readonly view = computed<View>(() => {
    const t = this.tab();
    if (t === 'results' || t === 'completed') return 'completed';
    if (t === 'upcoming' || t === 'points-table') return t;
    return 'live';
  });
  protected readonly tabs: { key: View; label: string; icon: string; short?: string }[] = [
    { key: 'live', label: 'Live', icon: '' },
    { key: 'upcoming', label: 'Upcoming', icon: 'bi-calendar3' },
    { key: 'completed', label: 'Completed', icon: 'bi-trophy' },
    { key: 'points-table', label: 'Points Table', icon: 'bi-table', short: 'Table' },
  ];

  /** undefined = loading, null = error (before any data arrived) */
  readonly matches = signal<LiveMatch[] | null | undefined>(undefined);
  protected readonly stale = signal(false);
  protected readonly liveMatches = computed(() => (this.matches() ?? []).filter((m) => m.status === 'live'));
  protected readonly liveCount = computed(() => this.liveMatches().length);
  protected readonly liveCards = computed(() => this.liveMatches().map(cardFromLive));

  protected readonly fixtures = signal<Fixture[] | null | undefined>(undefined);
  protected readonly upcoming = computed(() => (this.fixtures() ?? []).filter((f) => f.status === 'scheduled'));
  protected readonly upcomingCards = computed(() => this.upcoming().map(cardFromFixture));
  private readonly completedTotal = signal<number | null>(null);

  private timer: ReturnType<typeof setTimeout> | null = null;
  private liveSub: Subscription | null = null;
  private readonly onVisibility = () => { if (!document.hidden && this.view() === 'live') this.pollLive(); };

  constructor() {
    // Poll only while the Live tab is open; other tabs never poll.
    effect(() => {
      const v = this.view();
      untracked(() => {
        if (v === 'live') this.pollLive(); else this.clearTimer();
        if (v === 'upcoming') this.loadFixtures();
      });
    });
  }

  ngOnInit(): void {
    document.addEventListener('visibilitychange', this.onVisibility);
    if (this.view() !== 'live') this.pollLive(false); // one request for the Live count
    this.loadFixtures();
    this.loadCompletedTotal();
  }

  /** One small request (1 row) for the Completed tab count. */
  private loadCompletedTotal(): void {
    this.league.results({ per_page: 1 }).pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((r) => { if (r) this.completedTotal.set(r.meta.total); });
  }

  ngOnDestroy(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.clearTimer();
    this.liveSub?.unsubscribe();
  }

  protected count(key: View): number | null {
    if (key === 'live') return this.matches() ? this.liveCount() : null;
    if (key === 'upcoming') return this.fixtures() ? this.upcoming().length : null;
    if (key === 'completed') return this.completedTotal();
    return null;
  }

  protected retryLive(): void {
    this.matches.set(undefined);
    this.pollLive();
  }

  /** Fixtures are cached by the service, so this is one request per session. */
  loadFixtures(retry = false): void {
    if (this.fixtures() && !retry) return;
    if (retry) this.fixtures.set(undefined);
    this.league.fixtures().pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef)).subscribe((f) => this.fixtures.set(f));
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Loads live matches now and, when `repeat`, again every 15 s while the page is visible. */
  private pollLive(repeat = true): void {
    this.clearTimer();
    this.liveSub?.unsubscribe(); // never two live requests at once
    this.liveSub = this.league.liveMatches('live').subscribe({
      next: (m) => {
        // A match that left the live list has finished: refresh the Completed count.
        const before = this.liveMatches().map((x) => x.id);
        this.matches.set(m);
        const now = new Set(this.liveMatches().map((x) => x.id));
        if (before.some((id) => !now.has(id))) this.loadCompletedTotal();
        this.stale.set(false);
        this.schedule(repeat);
      },
      error: () => {
        if (this.matches() === undefined) this.matches.set(null); else this.stale.set(true);
        this.schedule(repeat);
      },
    });
  }

  private schedule(repeat: boolean): void {
    if (!repeat || this.view() !== 'live' || document.hidden) return;
    this.timer = setTimeout(() => this.pollLive(), LIVE_POLL_MS);
  }
}

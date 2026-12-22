import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, catchError, of, switchMap, map } from 'rxjs';
import { LeagueService } from '../../core/services/league.service';
import { CompletedMatch, PageMeta, PublicTournament, ResultsFilter, Team } from '../../core/models/models';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { MatchListCardComponent } from '../../shared/components/match/match-list-card.component';
import { cardFromCompleted } from '../../shared/components/match/match-card.model';

const PER_PAGE = 12;

/** Completed match history (newest first) with tournament / season / team / date filters and "Load more". */
@Component({
  selector: 'app-completed-matches',
  standalone: true,
  imports: [FormsModule, RouterLink, EmptyStateComponent, MatchListCardComponent],
  template: `
    <form class="filters" (submit)="$event.preventDefault()" aria-label="Filter completed matches">
      <div class="f">
        <label class="form-label" for="f-tour">Tournament</label>
        <select id="f-tour" class="form-select form-select-sm" [ngModel]="filter().tournament_id ?? 0" name="tournament" (ngModelChange)="set('tournament_id', +$event)">
          <option [ngValue]="0">All tournaments</option>
          @for (t of tournaments(); track t.id) { <option [ngValue]="t.id">{{ t.name }}</option> }
        </select>
      </div>
      <div class="f">
        <label class="form-label" for="f-season">Season</label>
        <select id="f-season" class="form-select form-select-sm" [ngModel]="filter().season ?? 0" name="season" (ngModelChange)="set('season', +$event)">
          <option [ngValue]="0">All seasons</option>
          @for (s of seasons(); track s) { <option [ngValue]="s">{{ s }}</option> }
        </select>
      </div>
      <div class="f">
        <label class="form-label" for="f-team">Team</label>
        <select id="f-team" class="form-select form-select-sm" [ngModel]="filter().team_id ?? 0" name="team" (ngModelChange)="set('team_id', +$event)">
          <option [ngValue]="0">All teams</option>
          @for (t of teams(); track t.id) { <option [ngValue]="t.id">{{ t.team_name }}</option> }
        </select>
      </div>
      <div class="f">
        <label class="form-label" for="f-date">Match date</label>
        <input id="f-date" type="date" class="form-control form-control-sm" [ngModel]="filter().date ?? ''" name="date" (ngModelChange)="set('date', $event || null)">
      </div>
      @if (hasFilters()) {
        <div class="f f-clear"><button type="button" class="btn btn-sm btn-link px-0" (click)="clear()"><i class="bi bi-x-circle" aria-hidden="true"></i> Clear filters</button></div>
      }
    </form>

    @if (items() === undefined) {
      <div class="grid">@for (n of [1, 2, 3, 4, 5, 6]; track n) { <div class="skeleton sk" aria-hidden="true"></div> }</div>
      <span class="visually-hidden" role="status">Loading completed matches…</span>
    } @else if (items() === null) {
      <app-empty-state icon="bi-wifi-off" title="Couldn't load match history" message="Check your connection and try again.">
        <button type="button" class="btn btn-primary btn-icon" (click)="reload()"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i> Retry</button>
      </app-empty-state>
    } @else if (!items()!.length) {
      <app-empty-state icon="bi-trophy" [title]="hasFilters() ? 'No matches match these filters' : 'No completed matches yet'"
        [message]="hasFilters() ? 'Try another tournament, team or date.' : 'Results appear here as soon as a match finishes.'">
        @if (hasFilters()) { <button type="button" class="btn btn-outline-primary" (click)="clear()">Clear filters</button> }
        @else { <a class="btn btn-primary" routerLink="/live" [queryParams]="{ tab: 'upcoming' }">See upcoming matches</a> }
      </app-empty-state>
    } @else {
      <p class="count small text-muted-npl" role="status">Showing {{ items()!.length }} of {{ meta()?.total }} completed match{{ meta()?.total === 1 ? '' : 'es' }}</p>
      <div class="grid">
        @for (c of cards(); track c.key) { <app-match-list-card [card]="c" /> }
      </div>
      @if (moreError()) {
        <p class="text-center text-danger small mt-3 mb-0">Couldn't load more matches. <button type="button" class="btn btn-link btn-sm p-0 align-baseline" (click)="loadMore()">Retry</button></p>
      }
      @if (hasMore()) {
        <div class="text-center mt-4">
          <button type="button" class="btn btn-outline-primary btn-icon" [disabled]="loadingMore()" (click)="loadMore()">
            @if (loadingMore()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> Loading… }
            @else { <i class="bi bi-chevron-down" aria-hidden="true"></i> Load more matches }
          </button>
        </div>
      }
    }
  `,
  styles: [`
    :host { display: block; }
    .filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .6rem .75rem; margin-bottom: 1.25rem; padding: .85rem;
      border-radius: var(--npl-radius-lg); background: var(--npl-surface); border: 1px solid var(--bs-border-color-translucent); }
    @media (min-width: 768px) { .filters { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
    .filters .form-label { font-size: .72rem; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; color: var(--npl-muted); margin-bottom: .2rem; }
    .filters .form-select, .filters .form-control { min-height: 2.5rem; }
    .f-clear { grid-column: 1 / -1; }
    .grid { display: grid; grid-template-columns: 1fr; gap: 1rem; }
    @media (min-width: 640px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (min-width: 1100px) { .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.25rem; } }
    .sk { height: 11rem; border-radius: var(--npl-radius-lg); }
    .count { margin: -.25rem 0 .75rem; }
  `],
})
export class CompletedMatchesComponent implements OnInit {
  private readonly league = inject(LeagueService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly filter = signal<ResultsFilter>({});
  /** undefined = loading, null = error */
  protected readonly items = signal<CompletedMatch[] | null | undefined>(undefined);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly loadingMore = signal(false);
  protected readonly moreError = signal(false);
  protected readonly tournaments = signal<PublicTournament[]>([]);
  protected readonly teams = signal<Team[]>([]);
  protected readonly seasons = computed(() => [...new Set(this.tournaments().map((t) => t.season_year))].sort((a, b) => b - a));
  protected readonly hasFilters = computed(() => Object.values(this.filter()).some((v) => v !== null && v !== undefined && v !== '' && v !== 0));
  protected readonly cards = computed(() => (this.items() ?? []).map(cardFromCompleted));
  protected readonly hasMore = computed(() => !!this.meta() && this.meta()!.page < this.meta()!.lastPage);

  /** One request at a time: a new filter cancels the request in flight (switchMap). */
  private readonly requests = new Subject<{ filter: ResultsFilter; page: number }>();

  ngOnInit(): void {
    this.requests.pipe(
      switchMap((r) => this.league.results({ ...r.filter, page: r.page, per_page: PER_PAGE }).pipe(
        map((res) => ({ ok: true as const, page: r.page, res })),
        catchError(() => of({ ok: false as const, page: r.page, res: null })),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((r) => {
      this.loadingMore.set(false);
      if (!r.ok) {
        if (r.page === 1) this.items.set(null); else this.moreError.set(true);
        return;
      }
      this.meta.set(r.res!.meta);
      this.items.set(r.page === 1 ? r.res!.data : [...(this.items() ?? []), ...r.res!.data]);
    });
    this.league.tournaments().pipe(catchError(() => of([])), takeUntilDestroyed(this.destroyRef)).subscribe((t) => this.tournaments.set(t));
    this.league.teams().pipe(catchError(() => of([])), takeUntilDestroyed(this.destroyRef)).subscribe((t) => this.teams.set(t));
    this.reload();
  }

  protected set<K extends keyof ResultsFilter>(key: K, value: ResultsFilter[K]): void {
    this.filter.update((f) => ({ ...f, [key]: value || null }));
    this.reload();
  }

  protected clear(): void {
    this.filter.set({});
    this.reload();
  }

  protected reload(): void {
    this.items.set(undefined);
    this.moreError.set(false);
    this.requests.next({ filter: this.filter(), page: 1 });
  }

  protected loadMore(): void {
    if (this.loadingMore() || !this.meta()) return;
    this.loadingMore.set(true);
    this.moreError.set(false);
    this.requests.next({ filter: this.filter(), page: this.meta()!.page + 1 });
  }
}

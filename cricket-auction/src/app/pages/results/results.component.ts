import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { LeagueService } from '../../core/services/league.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { FixtureCardComponent } from '../../shared/components/fixture-card.component';

/** Completed/abandoned NPL fixtures; full scorecards open in Run Count when the match is linked. */
@Component({
  selector: 'app-results',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent, FixtureCardComponent],
  template: `
    <app-page-header title="Results" subtitle="Scores, winners and full scorecards for every completed match." />
    <section class="section-sm">
      <div class="container">
        @if (fixtures() === undefined) {
          <div class="row g-4">@for (n of [1, 2, 3]; track n) { <div class="col-md-6 col-lg-4"><div class="skeleton" style="height: 240px"></div></div> }</div>
        } @else if (fixtures() === null) {
          <app-empty-state icon="bi-wifi-off" title="Couldn't load results" message="Please refresh the page or try again later." />
        } @else if (!results().length) {
          <app-empty-state icon="bi-trophy" title="No results yet"
            message="Results appear here as soon as matches are played. Every match is scored ball by ball in our Run Count app.">
            <div class="d-flex flex-wrap justify-content-center gap-2">
              <a class="btn btn-primary" routerLink="/fixtures">See fixtures</a>
              @if (runCountUrl) {
                <a class="btn btn-outline-primary btn-icon" [href]="runCountUrl" target="_blank" rel="noopener">
                  <i class="bi bi-broadcast" aria-hidden="true"></i> Open Run Count <span class="visually-hidden">(opens in a new tab)</span>
                </a>
              }
            </div>
          </app-empty-state>
        } @else {
          <div class="row g-4">@for (f of results(); track f.id) { <div class="col-md-6 col-lg-4"><app-fixture-card [fixture]="f" /></div> }</div>
        }
      </div>
    </section>
  `,
})
export class ResultsComponent {
  private readonly league = inject(LeagueService);
  protected readonly runCountUrl = environment.runCountUrl;
  protected readonly fixtures = toSignal(this.league.fixtures().pipe(catchError(() => of(null))));
  protected readonly results = computed(() =>
    (this.fixtures() ?? []).filter((f) => f.status === 'completed' || f.status === 'abandoned').reverse(),
  );
}

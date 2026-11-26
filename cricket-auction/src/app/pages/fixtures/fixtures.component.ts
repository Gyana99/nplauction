import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { LeagueService } from '../../core/services/league.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { FixtureCardComponent } from '../../shared/components/fixture-card.component';

@Component({
  selector: 'app-fixtures',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent, FixtureCardComponent],
  template: `
    <app-page-header title="Fixtures" subtitle="Match schedule, venues and start times for the season." />
    <section class="section-sm">
      <div class="container">
        @if (fixtures() === undefined) {
          <div class="row g-4">@for (n of [1, 2, 3]; track n) { <div class="col-md-6 col-lg-4"><div class="skeleton" style="height: 240px"></div></div> }</div>
        } @else if (fixtures() === null) {
          <app-empty-state icon="bi-wifi-off" title="Couldn't load fixtures" message="Please refresh the page or try again later." />
        } @else if (!upcoming().length) {
          <app-empty-state icon="bi-calendar-event" title="Fixtures will be announced after the auction"
            message="Once squads are final, the full schedule with dates, venues and match numbers will appear here.">
            <div class="d-flex flex-wrap justify-content-center gap-2">
              <a class="btn btn-primary" routerLink="/results">See results</a>
              <a class="btn btn-outline-primary" routerLink="/auction">Follow the auction</a>
            </div>
          </app-empty-state>
        } @else {
          @if (live().length) {
            <h2 class="h4 mb-3"><span class="badge text-bg-warning me-2">Live</span>Happening now</h2>
            <div class="row g-4 mb-5">@for (f of live(); track f.id) { <div class="col-md-6 col-lg-4"><app-fixture-card [fixture]="f" /></div> }</div>
          }
          @if (scheduled().length) {
            <h2 class="h4 mb-3">Upcoming matches</h2>
            <div class="row g-4">@for (f of scheduled(); track f.id) { <div class="col-md-6 col-lg-4"><app-fixture-card [fixture]="f" /></div> }</div>
          }
        }
      </div>
    </section>
  `,
})
export class FixturesComponent {
  private readonly league = inject(LeagueService);
  protected readonly runCountUrl = environment.runCountUrl;
  protected readonly fixtures = toSignal(this.league.fixtures().pipe(catchError(() => of(null))));
  protected readonly live = computed(() => (this.fixtures() ?? []).filter((f) => f.status === 'live'));
  protected readonly scheduled = computed(() => (this.fixtures() ?? []).filter((f) => f.status === 'scheduled'));
  protected readonly upcoming = computed(() => [...this.live(), ...this.scheduled()]);
}

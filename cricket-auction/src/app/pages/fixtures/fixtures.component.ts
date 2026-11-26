import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';

/** Fixtures come from the NPL `fixtures` table (Phase 3). Until then this shows an announcement state. */
@Component({
  selector: 'app-fixtures',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header title="Fixtures" subtitle="Match schedule, venues and start times for the season." />
    <section class="section-sm">
      <div class="container">
        <app-empty-state icon="bi-calendar-event" title="Fixtures will be announced after the auction"
          message="Once squads are final, the full schedule with dates, venues and match numbers will appear here.">
          <div class="d-flex flex-wrap justify-content-center gap-2">
            <a class="btn btn-primary" routerLink="/auction">Follow the auction</a>
            @if (runCountUrl) {
              <a class="btn btn-outline-primary btn-icon" [href]="runCountUrl" target="_blank" rel="noopener">
                <i class="bi bi-broadcast" aria-hidden="true"></i> Live scores <span class="visually-hidden">(opens in a new tab)</span>
              </a>
            }
          </div>
        </app-empty-state>
      </div>
    </section>
  `,
})
export class FixturesComponent {
  protected readonly runCountUrl = environment.runCountUrl;
}

import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';

/** Results are read from Run Count for fixtures linked to a Run Count match (Phase 3). */
@Component({
  selector: 'app-results',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header title="Results" subtitle="Scores, winners and full scorecards for every completed match." />
    <section class="section-sm">
      <div class="container">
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
      </div>
    </section>
  `,
})
export class ResultsComponent {
  protected readonly runCountUrl = environment.runCountUrl;
}

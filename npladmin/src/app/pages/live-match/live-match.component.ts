import { Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { MatchRecord } from '../../scoring/models';
import { ScoreBoardComponent } from '../../scoring/board.component';
import { ScorecardComponent } from '../../scoring/scorecard.component';
import { AuthService } from '../../services/auth.service';

/** Live view and scorecard of one match. Polls every 3 seconds while the match is live (as Run Count did). */
@Component({
  selector: 'app-live-match',
  standalone: true,
  imports: [RouterLink, ScoreBoardComponent, ScorecardComponent],
  template: `
    <div class="page-head">
      <div>
        <h1>{{ rec()?.title || 'Match' }}</h1>
        <p>@if (rec()?.matchNo) { Match {{ rec()?.matchNo }} · }{{ rec()?.tournamentName || 'Friendly match' }}
          @if (rec()?.status === 'live') { · <span class="text-danger fw-semibold"><i class="bi bi-broadcast" aria-hidden="true"></i> live, updates every 3 s</span> }</p>
      </div>
      <div class="d-flex gap-2">
        @if (rec()?.status === 'live' && canEdit()) {
          <a class="btn btn-accent btn-icon" [routerLink]="['/matches', id(), 'score']"><i class="bi bi-pencil-square" aria-hidden="true"></i> Score</a>
        }
        <a routerLink="/matches" class="btn btn-outline-primary btn-icon"><i class="bi bi-arrow-left" aria-hidden="true"></i> Matches</a>
      </div>
    </div>
    @if (error()) { <div class="alert alert-danger" role="alert">{{ error() }}</div> }
    @if (rec(); as r) {
      <div class="row g-3">
        <div class="col-xl-5">
          <app-score-board [match]="r.state" [showOver]="r.status === 'live'" />
          @if (r.result) { <p class="result-banner mt-3">{{ r.result }}</p> }
        </div>
        <div class="col-xl-7"><app-scorecard [match]="r.state" [showTitle]="false" /></div>
      </div>
    } @else if (!error()) {
      <div class="empty"><span class="spinner-border" aria-hidden="true"></span></div>
    }
  `,
})
export class LiveMatchComponent implements OnInit, OnDestroy {
  readonly id = input.required<string>();
  private readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);
  private readonly auth = inject(AuthService);

  readonly rec = signal<MatchRecord | null>(null);
  readonly error = signal('');
  readonly canEdit = computed(() => this.auth.role() === '1' || this.rec()?.ownerId === Number(this.auth.user()?.id));
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  ngOnInit(): void { this.poll(); }

  ngOnDestroy(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private poll(): void {
    this.api.match(this.id()).subscribe({
      next: (r) => {
        // Only replace the state when it changed, so the chosen scorecard tab stays put.
        if (!this.rec() || this.rec()!.version !== r.version) this.rec.set(r);
        this.error.set('');
        this.schedule(r.status === 'live');
      },
      error: (e) => {
        this.error.set(e?.status === 404 ? 'Match not found.' : this.ui.apiMessage(e, 'Could not load the match. Retrying…'));
        if (e?.status !== 404) this.schedule(true);
      },
    });
  }

  private schedule(live: boolean): void {
    if (this.stopped || !live) return;
    this.timer = setTimeout(() => this.poll(), document.hidden ? 15000 : 3000);
  }
}

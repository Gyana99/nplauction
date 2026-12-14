import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PublicPlayer } from '../../core/models/models';
import { roleClass } from '../../core/config/options';
import { SITE } from '../../core/config/site-content';
import { PlayerAvatarComponent } from './player-avatar.component';

@Component({
  selector: 'app-player-card',
  standalone: true,
  imports: [RouterLink, PlayerAvatarComponent],
  template: `
    <article class="npl-card hoverable player-card">
      <a class="stretched-link" [routerLink]="['/players', player().id]" [attr.aria-label]="'View profile of ' + player().name"></a>
      <div class="pc-photo"><app-player-avatar [src]="player().photoUrl" [name]="player().name" /></div>
      <div class="pc-body">
        <div class="pc-head">
          <h3 class="h5 mb-0 text-truncate" [title]="player().name">{{ player().name }}</h3>
          <span class="badge-role {{ roleClass(player().type) }}">{{ player().type }}</span>
        </div>
        <p class="small text-muted-npl pc-meta">
          Age {{ player().age }}
          @if (player().battingStyle) { · {{ player().battingStyle }} }
          @if (player().bowlingStyle && player().bowlingStyle !== 'Not Applicable') { · {{ player().bowlingStyle }} }
        </p>
        <div class="pc-prev border-top">
          <div class="pc-prev-label">Previous · {{ player().previousTournament || previousSeason }}</div>
          <div class="row g-0 text-center">
            <div class="col stat"><div class="stat-value">{{ player().runs ?? '—' }}</div><div class="stat-label">Runs</div></div>
            <div class="col stat border-start"><div class="stat-value">{{ player().wickets ?? '—' }}</div><div class="stat-label">Wickets</div></div>
          </div>
        </div>
      </div>
    </article>
  `,
  styles: [`
    .player-card { position: relative; }
    .player-card h3 { text-transform: none; font-family: inherit; font-weight: 700; }
    .pc-photo { padding: 1rem 1rem 0; }
    .pc-body { padding: 1rem; min-width: 0; }
    .pc-head { display: flex; justify-content: space-between; align-items: flex-start; gap: .5rem; margin-bottom: .25rem; min-width: 0; }
    .pc-meta { margin-bottom: .75rem; }
    .pc-prev { padding-top: .6rem; }
    .pc-prev-label { font-size: .7rem; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: var(--npl-muted); text-align: center; margin-bottom: .2rem; }
    /* Phones: compact row (photo beside details) so the list isn't one huge photo per screen. */
    @media (max-width: 575.98px) {
      .player-card { display: flex; align-items: stretch; }
      .pc-photo { flex: 0 0 104px; padding: .75rem 0 .75rem .75rem; align-self: center; }
      .pc-body { flex: 1; padding: .75rem; }
      .pc-head { flex-direction: column; gap: .3rem; }
      .pc-head h3 { font-size: 1rem; max-width: 100%; }
      .pc-meta { margin-bottom: .5rem; font-size: .8rem; }
      .pc-prev { padding-top: .4rem; }
      .pc-prev-label { text-align: left; }
      .pc-prev :is(.stat-value) { font-size: 1.1rem; }
    }
  `],
})
export class PlayerCardComponent {
  readonly player = input.required<PublicPlayer>();
  protected readonly roleClass = roleClass;
  protected readonly previousSeason = SITE.registration.previousSeasonLabel;
}

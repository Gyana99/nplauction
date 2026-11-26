import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PublicPlayer } from '../../core/models/models';
import { roleClass } from '../../core/config/options';
import { PlayerAvatarComponent } from './player-avatar.component';

@Component({
  selector: 'app-player-card',
  standalone: true,
  imports: [RouterLink, PlayerAvatarComponent],
  template: `
    <article class="npl-card hoverable player-card">
      <a class="stretched-link" [routerLink]="['/players', player().id]" [attr.aria-label]="'View profile of ' + player().name"></a>
      <div class="p-3 pb-0"><app-player-avatar [src]="player().photoUrl" [name]="player().name" /></div>
      <div class="p-3">
        <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
          <h3 class="h5 mb-0 text-truncate" [title]="player().name">{{ player().name }}</h3>
          <span class="badge-role {{ roleClass(player().type) }}">{{ player().type }}</span>
        </div>
        <p class="small text-muted-npl mb-3">
          Age {{ player().age }}
          @if (player().battingStyle) { · {{ player().battingStyle }} }
          @if (player().bowlingStyle && player().bowlingStyle !== 'Not Applicable') { · {{ player().bowlingStyle }} }
        </p>
        <div class="row g-0 text-center border-top pt-3">
          <div class="col stat"><div class="stat-value">{{ player().runs ?? '—' }}</div><div class="stat-label">Runs</div></div>
          <div class="col stat border-start"><div class="stat-value">{{ player().wickets ?? '—' }}</div><div class="stat-label">Wickets</div></div>
          <div class="col stat border-start"><div class="stat-value text-truncate px-1 fs-6 pt-2">{{ player().previousTeam ?? '—' }}</div><div class="stat-label">Prev. team</div></div>
        </div>
      </div>
    </article>
  `,
  styles: [`.player-card { position: relative; } .player-card h3 { text-transform: none; font-family: inherit; font-weight: 700; }`],
})
export class PlayerCardComponent {
  readonly player = input.required<PublicPlayer>();
  protected readonly roleClass = roleClass;
}

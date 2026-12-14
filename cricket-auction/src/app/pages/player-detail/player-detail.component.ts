import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap, combineLatest, map } from 'rxjs';
import { roleClass } from '../../core/config/options';
import { LeagueService } from '../../core/services/league.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { PlayerAvatarComponent } from '../../shared/components/player-avatar.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';

@Component({
  selector: 'app-player-detail',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, PlayerAvatarComponent, EmptyStateComponent],
  templateUrl: './player-detail.component.html',
  styles: [`
    /* Shared .npl-card is height: 100%; stacked cards here should size to content.
       A card that is the only thing in a grid column still stretches, so side-by-side cards line up. */
    .npl-card { height: auto; }
    .row > [class*='col'] > .npl-card:only-child { height: 100%; }
    .pd-body { padding: 1rem .5rem .5rem; min-width: 0; }
    .pd-name { overflow-wrap: anywhere; }
    .pd-skel { height: 380px; }
    /* Tablet and up: the photo card sizes to its content and stays in view while scrolling. */
    @media (min-width: 768px) { .row > [class*='col'] > .pd-identity.npl-card { height: auto; position: sticky; top: 5.5rem; } }
    /* Phones: photo beside the name instead of a full-width square. */
    @media (max-width: 767.98px) {
      .npl-card, .row > [class*='col'] > .npl-card:only-child { height: auto; }
      .pd-identity { display: flex; align-items: center; gap: 1rem; }
      .pd-photo { flex: 0 0 112px; }
      .pd-body { padding: 0; }
      .pd-name { font-size: 1.35rem; }
      .pd-skel { height: 144px; }
    }
  `],
})
export class PlayerDetailComponent {
  private readonly league = inject(LeagueService);
  /** Route param, bound via withComponentInputBinding(). */
  readonly id = input.required<string>();
  protected readonly roleClass = roleClass;

  private readonly data = toSignal(
    toObservable(this.id).pipe(
      switchMap((id) => combineLatest([this.league.player(Number(id)), this.league.teams()])),
      map(([player, teams]) => ({ player: player ?? null, team: player ? teams.find((t) => t.id === player.teamId) ?? null : null })),
      catchError(() => of({ player: null, team: null, failed: true })),
    ),
  );

  protected readonly loading = computed(() => this.data() === undefined);
  protected readonly player = computed(() => this.data()?.player ?? null);
  protected readonly team = computed(() => this.data()?.team ?? null);

  protected readonly batting = computed(() => {
    const p = this.player();
    return p ? [
      { label: 'Matches', value: p.matches }, { label: 'Runs', value: p.runs },
      { label: 'Highest', value: p.highestScore }, { label: 'Average', value: p.battingAvg },
    ] : [];
  });
  protected readonly bowling = computed(() => {
    const p = this.player();
    return p ? [
      { label: 'Wickets', value: p.wickets }, { label: 'Best', value: p.bestBowling }, { label: 'Average', value: p.bowlingAvg },
    ] : [];
  });
}

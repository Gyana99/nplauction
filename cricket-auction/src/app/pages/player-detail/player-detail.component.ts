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

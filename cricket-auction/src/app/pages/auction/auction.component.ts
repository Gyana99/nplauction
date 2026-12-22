import { Component, computed, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { Subject, catchError, combineLatest, debounceTime, map, of, startWith, switchMap } from 'rxjs';
import { LeagueService } from '../../core/services/league.service';
import { roleClass } from '../../core/config/options';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PlayerAvatarComponent } from '../../shared/components/player-avatar.component';
import { LiveAuctionHeaderComponent } from '../../shared/components/auction/live-auction-header.component';

@Component({
  selector: 'app-auction',
  standalone: true,
  imports: [DecimalPipe, RouterLink, PageHeaderComponent, EmptyStateComponent, PlayerAvatarComponent, LiveAuctionHeaderComponent],
  template: `
    <app-live-auction-header (resultsChanged)="reload.next()" />
    <app-page-header title="Player Auction" subtitle="Who went where, and for how much. Team purses update after every sale." />
    <section class="section-sm">
      <div class="container">
        @if (data() === undefined) {
          <div class="skeleton" style="height: 420px"></div>
        } @else if (data() === null) {
          <app-empty-state icon="bi-wifi-off" title="Couldn't load the auction" message="Please refresh the page or try again later." />
        } @else {
          @let d = data()!;
          <div class="row g-3 mb-4">
            @for (s of d.summary; track s.label) {
              <div class="col-6 col-lg-3"><div class="npl-card p-3 text-center stat"><div class="stat-value">{{ s.value }}</div><div class="stat-label">{{ s.label }}</div></div></div>
            }
          </div>

          <div class="row g-4">
            <div class="col-lg-5">
              <div class="npl-card p-4">
                <h2 class="h5 mb-3">Team purses</h2>
                @for (t of d.purses; track t.id) {
                  <div class="mb-3">
                    <div class="d-flex justify-content-between small mb-1">
                      <strong>{{ t.name }}</strong>
                      <span class="text-muted-npl">{{ t.left | number }} pts left · {{ t.count }} players</span>
                    </div>
                    <div class="progress" role="progressbar" [attr.aria-label]="t.name + ' purse used'" [attr.aria-valuenow]="t.usedPct" aria-valuemin="0" aria-valuemax="100" style="height: 8px">
                      <div class="progress-bar" [class.bg-warning]="t.usedPct >= 75" [class.bg-success]="t.usedPct < 75" [style.width.%]="t.usedPct"></div>
                    </div>
                  </div>
                } @empty { <p class="text-muted-npl mb-0">Teams will be announced soon.</p> }
              </div>
            </div>
            <div class="col-lg-7">
              <div class="npl-card p-4">
                <h2 class="h5 mb-3">Sold players</h2>
                @if (d.sold.length) {
                  <div class="table-responsive">
                    <table class="table align-middle mb-0">
                      <caption class="visually-hidden">Players sold in the auction, highest price first</caption>
                      <thead><tr><th scope="col">Player</th><th scope="col" class="d-none d-sm-table-cell">Type</th><th scope="col">Team</th><th scope="col" class="text-end">Price</th></tr></thead>
                      <tbody>
                        @for (s of d.sold; track s.player.id) {
                          <tr>
                            <td>
                              <div class="d-flex align-items-center gap-2">
                                <div style="width: 36px; flex: none"><app-player-avatar [src]="s.player.photoUrl" [name]="s.player.name" fontSize="0.9rem" /></div>
                                <a [routerLink]="['/players', s.player.id]" class="fw-semibold text-decoration-none">{{ s.player.name }}</a>
                              </div>
                            </td>
                            <td class="d-none d-sm-table-cell"><span class="badge-role {{ roleClass(s.player.type) }}">{{ s.player.type }}</span></td>
                            <td>{{ s.team }}</td>
                            <td class="text-end fw-bold">{{ s.player.soldPrice | number }}</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                } @else {
                  <app-empty-state icon="bi-hammer" title="The auction hasn't started" message="Sold players will appear here as soon as bidding begins." />
                }
              </div>
            </div>
          </div>
        }
      </div>
    </section>
  `,
})
export class AuctionComponent {
  private readonly league = inject(LeagueService);
  protected readonly roleClass = roleClass;

  /** Live header saw a sale / unsold / undo: reload the results (quietly, keeping the current table on screen). */
  protected readonly reload = new Subject<void>();

  protected readonly data = toSignal(
    this.reload.pipe(
      debounceTime(300),
      map(() => this.league.refreshAuctionData()),
      startWith(undefined),
      switchMap(() => combineLatest([this.league.teams(), this.league.approvedPlayers()])),
      map(([teams, players]) => {
        const name = new Map(teams.map((t) => [t.id, t.team_name]));
        const soldPlayers = players.filter((p) => p.soldPrice > 0 && p.teamId > 0);
        const sold = soldPlayers.map((player) => ({ player, team: name.get(player.teamId) ?? '—' }))
          .sort((a, b) => b.player.soldPrice - a.player.soldPrice);
        const spentTotal = soldPlayers.reduce((s, p) => s + p.soldPrice, 0);
        const purses = teams.map((t) => {
          const spent = soldPlayers.filter((p) => p.teamId === t.id).reduce((s, p) => s + p.soldPrice, 0);
          const total = spent + Number(t.amount);
          return { id: t.id, name: t.team_name, left: Number(t.amount), count: soldPlayers.filter((p) => p.teamId === t.id).length,
            usedPct: total > 0 ? Math.round((spent / total) * 100) : 0 };
        });
        return {
          sold, purses,
          summary: [
            { label: 'Players sold', value: sold.length },
            { label: 'In player pool', value: players.length - sold.length },
            { label: 'Points spent', value: spentTotal.toLocaleString('en-IN') },
            { label: 'Top buy', value: sold[0] ? sold[0].player.soldPrice.toLocaleString('en-IN') : '—' },
          ],
        };
      }),
      catchError(() => of(null)),
    ),
  );
}

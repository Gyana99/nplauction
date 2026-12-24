import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, combineLatest, map, of } from 'rxjs';
import { LeagueService } from '../../core/services/league.service';
import { PublicPlayer, Team } from '../../core/models/models';
import { roleClass } from '../../core/config/options';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PlayerAvatarComponent } from '../../shared/components/player-avatar.component';

interface TeamView { team: Team; logo: string | null; squad: PublicPlayer[]; spent: number; }

@Component({
  selector: 'app-teams',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent, PlayerAvatarComponent],
  template: `
    <app-page-header title="Teams" subtitle="The franchises competing for the trophy, their owners and their squads." />
    <section class="section-sm">
      <div class="container">
        @if (data() === undefined) {
          <div class="row g-4">@for (n of [1, 2, 3, 4]; track n) { <div class="col-md-6 col-xl-3"><div class="skeleton" style="height: 300px"></div></div> }</div>
        } @else if (data() === null) {
          <app-empty-state icon="bi-wifi-off" title="Couldn't load teams" message="Please refresh the page or try again later." />
        } @else if (!data()!.length) {
          <app-empty-state icon="bi-shield" title="Teams will be announced soon" />
        } @else {
          <div class="row g-4">
            @for (v of data()!; track v.team.id) {
              <div class="col-md-6 col-xl-3">
                <article class="npl-card hoverable team-card">
                  <div class="team-top">
                    <div class="team-logo">
                      @if (v.logo && !broken().has(v.team.id)) {
                        <img [src]="v.logo" [alt]="v.team.team_name + ' logo'" loading="lazy" (error)="markBroken(v.team.id)">
                      } @else { <span>{{ v.team.short_name.toUpperCase() }}</span> }
                    </div>
                    <h2 class="h4 mb-0 mt-3">{{ v.team.team_name }}</h2>
                    @if (v.team.tagline) { <p class="small fst-italic mb-1">{{ v.team.tagline }}</p> }
                    <p class="small mb-0 text-white-50">{{ v.team.owner_designation || 'Owner' }}: {{ v.team.woner_name || 'To be announced' }}</p>
                  </div>
                  <div class="p-3">
                    <div class="row text-center g-0 mb-3">
                      <div class="col stat"><div class="stat-value">{{ v.squad.length }}</div><div class="stat-label">Players</div></div>
                      <div class="col stat border-start"><div class="stat-value">{{ v.team.amount }}</div><div class="stat-label">Points left</div></div>
                    </div>
                    <button type="button" class="btn btn-outline-primary w-100" (click)="toggle(v.team.id)" [attr.aria-expanded]="open() === v.team.id"
                            [disabled]="!v.squad.length">
                      {{ v.squad.length ? (open() === v.team.id ? 'Hide squad' : 'View squad') : 'No players yet' }}
                    </button>
                    @if (open() === v.team.id) {
                      <ul class="list-unstyled squad mt-3 mb-0 fade-up">
                        @for (p of v.squad; track p.id) {
                          <li>
                            <div class="mini-avatar"><app-player-avatar [src]="p.photoUrl" [name]="p.name" fontSize="0.9rem" /></div>
                            <a [routerLink]="['/players', p.id]" class="text-truncate">{{ p.name }}</a>
                            <span class="badge-role {{ roleClass(p.type) }} ms-auto">{{ p.type }}</span>
                          </li>
                        }
                      </ul>
                    }
                  </div>
                </article>
              </div>
            }
          </div>
        }
      </div>
    </section>
  `,
  styles: [`
    .team-card { overflow: hidden; }
    .team-top { background: var(--npl-navy-900); color: #fff; text-align: center; padding: 1.75rem 1rem 1.25rem; border-bottom: 4px solid var(--npl-orange); }
    .team-top h2 { color: #fff; }
    .team-logo { width: 96px; height: 96px; margin: 0 auto; border-radius: 50%; overflow: hidden; background: #fff; display: grid; place-items: center;
      box-shadow: 0 0 0 4px rgba(255,255,255,.12); }
    .team-logo img { width: 100%; height: 100%; object-fit: cover; }
    .team-logo span { font-family: 'Barlow Condensed', sans-serif; font-weight: 800; font-size: 1.75rem; color: var(--npl-navy-800); }
    .squad li { display: flex; align-items: center; gap: .5rem; padding: .4rem 0; border-top: 1px solid var(--bs-border-color); font-size: .9rem; }
    .squad a { text-decoration: none; color: var(--bs-body-color); }
    .mini-avatar { width: 32px; flex: none; }
  `],
})
export class TeamsComponent {
  private readonly league = inject(LeagueService);
  protected readonly roleClass = roleClass;
  protected readonly open = signal<number | null>(null);
  protected readonly broken = signal(new Set<number>());

  protected readonly data = toSignal(
    combineLatest([this.league.teams(), this.league.approvedPlayers()]).pipe(
      map(([teams, players]): TeamView[] => teams.map((team) => {
        const squad = players.filter((p) => p.teamId === team.id && p.soldPrice > 0);
        return { team, logo: this.league.teamLogo(team), squad, spent: squad.reduce((s, p) => s + p.soldPrice, 0) };
      })),
      catchError(() => of(null)),
    ),
  );

  protected toggle(id: number): void { this.open.update((o) => (o === id ? null : id)); }
  protected markBroken(id: number): void { this.broken.update((s) => new Set(s).add(id)); }
}

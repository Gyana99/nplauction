import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { AGE_FILTERS, PLAYER_TYPES } from '../../core/config/options';
import { LeagueService } from '../../core/services/league.service';
import { RegistrationStatusService } from '../../core/services/registration-status.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { PlayerCardComponent } from '../../shared/components/player-card.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';

@Component({
  selector: 'app-players',
  standalone: true,
  imports: [FormsModule, RouterLink, PageHeaderComponent, PlayerCardComponent, EmptyStateComponent],
  templateUrl: './players.component.html',
  styles: [`.player-skel { height: 128px; } @media (min-width: 576px) { .player-skel { height: 360px; } }`],
})
export class PlayersComponent {
  private readonly league = inject(LeagueService);
  protected readonly registration = inject(RegistrationStatusService);
  protected readonly types = PLAYER_TYPES;
  protected readonly ageFilters = AGE_FILTERS;
  protected readonly pageSize = 12;

  /** undefined = loading, null = failed. */
  protected readonly players = toSignal(this.league.approvedPlayers().pipe(catchError(() => of(null))), { initialValue: undefined });

  protected readonly search = signal('');
  protected readonly type = signal('');
  protected readonly ageIdx = signal(0);
  protected readonly page = signal(1);

  protected readonly filtered = computed(() => {
    const list = this.players() ?? [];
    const q = this.search().trim().toLowerCase();
    const t = this.type();
    const age = this.ageFilters[this.ageIdx()];
    return list.filter((p) =>
      (!q || p.name.toLowerCase().includes(q)) &&
      (!t || p.type === t) &&
      p.age >= age.min && p.age <= age.max,
    );
  });
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize)));
  protected readonly visible = computed(() => {
    const start = (this.page() - 1) * this.pageSize;
    return this.filtered().slice(start, start + this.pageSize);
  });
  protected readonly pageNumbers = computed(() => Array.from({ length: this.pages() }, (_, i) => i + 1));
  protected readonly hasFilters = computed(() => !!this.search() || !!this.type() || this.ageIdx() !== 0);

  constructor() {
    // Any filter change returns to page 1.
    effect(() => { this.search(); this.type(); this.ageIdx(); this.page.set(1); }, { allowSignalWrites: true });
  }

  protected goPage(n: number): void {
    if (n < 1 || n > this.pages()) return;
    this.page.set(n);
    document.getElementById('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected clear(): void {
    this.search.set(''); this.type.set(''); this.ageIdx.set(0);
  }
}

import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { AuctionPoolService, PlayerHistory } from '../core/services/auction-pool.service';

const ACTIONS: Record<string, string> = {
  sold: 'Sold', unsold: 'Unsold', undo: 'Sale undone', auction_started: 'Put up for auction', reauction_started: 'Put up for re-auction', auction_cancelled: 'Auction cancelled',
  player_assigned: 'Category assigned', player_unassigned: 'Removed from category', base_price_changed: 'Base price changed',
  player_eligible: 'Marked eligible', player_ineligible: 'Marked not eligible', player_included: 'Included in the auction', player_excluded: 'Excluded from the auction',
};

/** Earlier auction attempts of a player and, optionally, who changed their category, price or pool status. */
@Component({
  selector: 'app-player-history',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  template: `
    @if (failed()) { <p class="text-danger small mb-0">Could not load the history.</p> }
    @else if (!data()) { <p class="text-muted-npl small mb-0">Loading history…</p> }
    @else {
      <h3 class="h6">Auction attempts</h3>
      <ul class="list-unstyled small mb-0">
        @for (a of data()!.attempts; track a.id) {
          <li class="py-1 border-bottom d-flex justify-content-between gap-2">
            <span><strong>{{ label(a.action) }}</strong>@if (a.team_name) { · {{ a.team_name }} }@if (a.amount) { · {{ a.amount | number }} pts }
              @if (a.base_price !== null) { <span class="text-muted-npl"> · base {{ a.base_price | number }}</span> }@if (a.category_name) { <span class="text-muted-npl"> · {{ a.category_name }}</span> }</span>
            <span class="text-muted-npl text-nowrap">{{ a.created_at | date: 'd MMM, HH:mm' }}</span>
          </li>
        } @empty { <li class="text-muted-npl">Not auctioned yet.</li> }
      </ul>
      @if (changes()) {
        <h3 class="h6 mt-3">Changes</h3>
        <ul class="list-unstyled small mb-0">
          @for (c of rows(); track c.id) {
            <li class="py-1 border-bottom d-flex justify-content-between gap-2">
              <span><strong>{{ label(c.action) }}</strong>{{ c.text }}@if (c.admin) { <span class="text-muted-npl"> · by {{ c.admin }}</span> }</span>
              <span class="text-muted-npl text-nowrap">{{ c.created_at | date: 'd MMM, HH:mm' }}</span>
            </li>
          } @empty { <li class="text-muted-npl">No changes yet.</li> }
        </ul>
      }
    }
  `,
})
export class PlayerHistoryComponent {
  private readonly api = inject(AuctionPoolService);
  readonly playerId = input.required<number>();
  readonly changes = input(false);
  protected readonly data = signal<PlayerHistory | null>(null);
  protected readonly failed = signal(false);
  protected readonly rows = computed(() => (this.data()?.changes ?? []).map((c) => ({ ...c, text: this.detail(c.action, c.details ?? {}) })));

  constructor() {
    effect((done) => {
      const sub = this.api.history(this.playerId()).subscribe({ next: (d) => this.data.set(d), error: () => this.failed.set(true) });
      done(() => sub.unsubscribe());
    });
  }

  protected label(a: string): string { return ACTIONS[a] ?? a; }

  private detail(action: string, d: Record<string, unknown>): string {
    if (action === 'player_assigned') return `: ${d['from'] ? d['from'] + ' → ' : ''}${d['category']}, base ${d['base_price']}`;
    if (action === 'player_unassigned') return `: ${d['category']}`;
    if (action === 'base_price_changed') return `: ${d['from']} → ${d['to']}`;
    if (action.endsWith('_started')) return `: attempt ${d['attempt']}, base ${d['previous_base_price'] ? d['previous_base_price'] + ' → ' : ''}${d['base_price']}`;
    if (action === 'auction_cancelled' && d['team_id']) return `: standing bid ${d['bid']}`;
    return '';
  }
}

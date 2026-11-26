import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';
import Swal from 'sweetalert2';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { BidLog, Player, Team } from '../../core/models/models';
import { AvatarComponent } from '../../shared/avatar.component';

interface TeamView extends Team { squad: number; canAfford: boolean; full: boolean; }

/** Organiser's live auction stage: pick a player, take bids, hammer SOLD / UNSOLD, undo mistakes. */
@Component({
  selector: 'app-auction',
  standalone: true,
  imports: [DatePipe, DecimalPipe, FormsModule, AvatarComponent],
  templateUrl: './auction.component.html',
  styleUrl: './auction.component.scss',
})
export class AuctionComponent {
  protected readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);

  protected readonly players = signal<Player[]>([]);
  protected readonly teams = signal<Team[]>([]);
  protected readonly log = signal<BidLog[]>([]);
  protected readonly loading = signal(true);
  protected readonly increment = signal(100);
  protected readonly squadMax = signal(15);

  protected readonly poolFilter = signal<'available' | 'unsold'>('available');
  protected readonly search = signal('');
  protected readonly current = signal<Player | null>(null);
  protected readonly bid = signal(0);
  protected readonly teamId = signal<number | null>(null);
  protected readonly busy = signal(false);

  /** Approved and not sold. "available" = never auctioned, "unsold" = passed earlier. */
  protected readonly pool = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.players()
      .filter((p) => Number(p.status) === 1 && p.auction_status !== 'sold')
      .filter((p) => (this.poolFilter() === 'unsold' ? p.auction_status === 'unsold' : p.auction_status !== 'unsold'))
      .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.registration_no ?? '').toLowerCase().includes(q));
  });
  protected readonly poolCounts = computed(() => {
    const open = this.players().filter((p) => Number(p.status) === 1 && p.auction_status !== 'sold');
    return { available: open.filter((p) => p.auction_status !== 'unsold').length, unsold: open.filter((p) => p.auction_status === 'unsold').length };
  });

  protected readonly teamViews = computed<TeamView[]>(() => {
    const sold = this.players().filter((p) => p.auction_status === 'sold');
    return this.teams().map((t) => {
      const squad = sold.filter((p) => Number(p.team) === t.id).length;
      return { ...t, squad, canAfford: Number(t.amount) >= this.bid(), full: squad >= this.squadMax() };
    });
  });
  protected readonly selectedTeam = computed(() => this.teamViews().find((t) => t.id === this.teamId()) ?? null);
  protected readonly canSell = computed(() =>
    !!this.current() && !!this.selectedTeam() && this.selectedTeam()!.canAfford && !this.selectedTeam()!.full && this.bid() >= Number(this.current()!.base_price));
  protected readonly soldIds = computed(() => new Set(this.players().filter((p) => p.auction_status === 'sold').map((p) => p.id)));

  constructor() { this.load(true); }

  load(first = false): void {
    forkJoin({ players: this.api.players(), teams: this.api.teams(), log: this.api.bidHistory(15), settings: this.api.settings() }).subscribe({
      next: (d) => {
        this.players.set(d.players); this.teams.set(d.teams); this.log.set(d.log);
        if (first) { this.increment.set(Number(d.settings['bid_increment']) || 100); this.squadMax.set(Number(d.settings['squad_max']) || 15); }
        this.loading.set(false);
      },
      error: (e) => { this.loading.set(false); this.ui.error('Could not load the auction', this.ui.apiMessage(e)); },
    });
  }

  photo(p: Player | null): string | null { return p?.photo ? this.api.img.player + p.photo : null; }
  logo(t: Team): string | null { return t.logo ? this.api.img.logo + t.logo : null; }

  pick(p: Player): void {
    this.current.set(p);
    this.bid.set(Number(p.base_price) || 0);
    this.teamId.set(null);
  }

  pickRandom(): void {
    const list = this.pool();
    if (list.length) this.pick(list[Math.floor(Math.random() * list.length)]);
  }

  raise(steps: number): void {
    const base = Number(this.current()?.base_price ?? 0);
    this.bid.set(Math.max(base, this.bid() + steps * this.increment()));
  }

  setBid(v: number | string): void { this.bid.set(Math.max(0, Math.floor(Number(v) || 0))); }

  async sell(): Promise<void> {
    const p = this.current(), t = this.selectedTeam();
    if (!p || !t || !this.canSell()) return;
    const ok = await this.ui.confirm('Confirm sale', `${p.name} to ${t.team_name} for ${this.bid().toLocaleString('en-IN')} points?`, 'SOLD!');
    if (!ok) return;
    this.busy.set(true);
    this.api.sell(p.id, t.id, this.bid()).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (r) => {
        const d = r.data!;
        Swal.fire({
          icon: 'success', title: 'SOLD!', confirmButtonText: 'Next player',
          html: `<p class="mb-1"><strong>${this.esc(d.player_name)}</strong> joins <strong>${this.esc(d.team_name)}</strong></p>
                 <p class="fs-3 fw-bold text-success mb-1">${d.bid_amount.toLocaleString('en-IN')} pts</p>
                 <p class="small text-muted mb-0">${this.esc(d.team_name)} has ${d.team_amount_left.toLocaleString('en-IN')} points left</p>`,
        });
        this.current.set(null);
        this.load();
      },
      error: (e) => this.ui.error('Sale not recorded', this.ui.apiMessage(e)),
    });
  }

  async unsold(): Promise<void> {
    const p = this.current();
    if (!p || !(await this.ui.confirm('Mark unsold?', `No team bought ${p.name}. They move to the Unsold list for a later round.`, 'Unsold'))) return;
    this.busy.set(true);
    this.api.markUnsold(p.id).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.ui.toast(`${p.name} marked unsold`, 'info'); this.current.set(null); this.load(); },
      error: (e) => this.ui.error('Could not mark unsold', this.ui.apiMessage(e)),
    });
  }

  async undo(l: BidLog): Promise<void> {
    if (!(await this.ui.confirm('Undo this sale?', `${l.player_name} goes back to the pool and ${l.team_name} gets ${l.amount} points back.`, 'Undo sale', true))) return;
    this.api.undoSale(l.player_id).subscribe({
      next: () => { this.ui.toast('Sale reversed', 'info'); this.load(); },
      error: (e) => this.ui.error('Undo failed', this.ui.apiMessage(e)),
    });
  }

  /** The latest "sold" log line per player whose sale is still in place can be undone. */
  canUndo(l: BidLog): boolean {
    if (l.action !== 'sold' || !this.soldIds().has(l.player_id)) return false;
    return this.log().find((x) => x.player_id === l.player_id)?.id === l.id;
  }

  private esc(s: string): string {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  }
}

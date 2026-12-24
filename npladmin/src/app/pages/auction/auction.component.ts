import { ChangeDetectorRef, Component, OnDestroy, computed, inject, signal, viewChild } from '@angular/core';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import Swal from 'sweetalert2';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { BidLog, Player, Team } from '../../core/models/models';
import { AvatarComponent } from '../../shared/avatar.component';
import { AuctionDisplayComponent } from '../auction-display/auction-display.component';
import { pingDisplays } from '../auction-display/auction-live';
import { PresentationControllerComponent } from './presentation-controller.component';
import { AuctionPoolService, LiveRow, PoolPlayer } from '../../core/services/auction-pool.service';
import { PoolFeed } from './pool-feed';
import { ManualPlayerComponent } from './manual-player.component';

interface TeamView extends Team { squad: number; canAfford: boolean; full: boolean; }

/** Organiser's live auction stage: pick a player, take bids, hammer SOLD / UNSOLD, undo mistakes. */
@Component({
  selector: 'app-auction',
  standalone: true,
  imports: [DatePipe, DecimalPipe, NgTemplateOutlet, FormsModule, RouterLink, AvatarComponent, AuctionDisplayComponent, PresentationControllerComponent, ManualPlayerComponent],
  providers: [PoolFeed],
  templateUrl: './auction.component.html',
  styleUrl: './auction.component.scss',
})
export class AuctionComponent implements OnDestroy {
  protected readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);
  private readonly poolApi = inject(AuctionPoolService);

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

  // ---------- Auction pool (seasons with player categories) ----------
  protected readonly feed = inject(PoolFeed);
  /** true: players come from the auction pool; false: no categories this season, use the full list; null: not known yet. */
  protected readonly usePool = this.feed.inUse;
  /** Category of the player on the block. */
  protected readonly category = signal<{ name: string; color: string } | null>(null);
  /** Goes up with every change made here, so an older answer from the server is never applied over it. */
  protected readonly stamp = signal(0);
  /** Full-screen view: player waiting for "Start auction for …?" */
  protected readonly starting = signal<PoolPlayer | null>(null);

  // ---------- Audience display ----------
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly display = viewChild(AuctionDisplayComponent);
  protected readonly showDisplay = signal(false);
  protected readonly paused = signal(false);
  /** Whole auction (public header / display): not started, live, or completed. */
  protected readonly session = signal<'not_started' | 'live' | 'completed'>('live');
  /** Last save of the display state: ok, saving, or error (retrying). Never blocks the auction. */
  protected readonly sync = signal<'idle' | 'saving' | 'ok' | 'error'>('idle');
  private pubTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;
  private inflight: Promise<void> | null = null;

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

  constructor() {
    this.load(true);
    this.feed.start(this.stamp, (live, stamp) => this.onSynced(live, stamp));
  }

  load(first = false): void {
    const live = first ? this.api.auctionLive().pipe(catchError(() => of(null))) : of(null);
    forkJoin({ players: this.api.players(), teams: this.api.teams(), log: this.api.bidHistory(15), settings: this.api.settings(), live }).subscribe({
      next: (d) => {
        this.players.set(d.players); this.teams.set(d.teams); this.log.set(d.log);
        if (first) { this.increment.set(Number(d.settings['bid_increment']) || 100); this.squadMax.set(Number(d.settings['squad_max']) || 15); }
        if (d.live) this.restore(d.live);
        this.loading.set(false);
        if (!first) this.feed.reload();
      },
      error: (e) => { this.loading.set(false); this.ui.error('Could not load the auction', this.ui.apiMessage(e)); },
    });
  }

  photo(p: Player | null): string | null { return p?.photo ? this.api.img.player + p.photo : null; }
  logo(t: Team): string | null { return t.logo ? this.api.img.logo + t.logo : null; }

  pick(p: Player): void {
    const cur = this.current();
    if (cur && cur.id !== p.id) { this.fail('One player at a time', { error: { message: `Finish ${cur.name} first: SOLD, UNSOLD or cancel.` } }); return; }
    this.category.set(null);
    this.session.set('live'); // putting a player up starts (or reopens) the auction on the server too
    this.current.set(p);
    this.bid.set(Number(p.base_price) || 0);
    this.teamId.set(null);
    this.bidSteps.set([]);
    this.publish();
  }

  /** Leading bidder (the team that will get the player at the current bid). */
  selectTeam(id: number): void {
    this.teamId.set(id);
    this.publish();
  }

  /** Take the player off the block without a result (display goes back to the waiting screen). */
  async skip(confirmed = false): Promise<void> {
    const p = this.current();
    if (!p || !(confirmed || await this.ui.confirm(`Cancel the auction of ${p.name}?`, 'No result is recorded and the current bid is dropped. The player stays in the pool.', 'Cancel auction', true))) return;
    if (this.current()?.id !== p.id) return; // finished meanwhile
    this.current.set(null);
    this.teamId.set(null);
    this.publish();
  }

  // ---------- Auction pool ----------

  /** The server puts the player up (it checks everything again); already confirmed in the full-screen bar. */
  protected readonly manualOpen = signal(false);

  /** Chosen by hand from all approved players, with or without a category. */
  async startManual(p: PoolPlayer): Promise<void> {
    this.manualOpen.set(false);
    const text = `${p.registration_no} · ${p.category_name ?? 'no category'} · base price ${p.base_price.toLocaleString('en-IN')}`;
    if (await this.ui.confirm(`Start auction for ${p.name}?`, text, 'Start auction')) this.start(p, true);
  }

  private start(player: PoolPlayer, manual = false): void {
    if (this.current() || this.busy()) return;
    this.busy.set(true);
    this.poolApi.start(player.id, undefined, manual).pipe(finalize(() => { this.busy.set(false); this.changed(); })).subscribe({
      next: (r) => {
        const p = r.data ?? player;
        const full = { ...(this.players().find((x) => x.id === p.id) ?? { ...p, status: 1, team: 0 }), base_price: p.base_price } as Player;
        this.players.update((l) => l.map((x) => (x.id === full.id ? full : x)));
        this.session.set('live');
        this.current.set(full);
        this.category.set(p.category_name ? { name: p.category_name, color: p.category_color ?? '' } : null);
        this.bid.set(Number(p.base_price));
        this.teamId.set(null);
        this.bidSteps.set([]);
        this.sync.set('ok');
        pingDisplays();
        this.feed.reload();
      },
      error: (e) => { this.fail('Auction not started', e); this.feed.reload(); },
    });
  }

  /** The server's view of the block, every few seconds: follow what another admin did. Our own unsaved change goes first. */
  onSynced(live: LiveRow, stamp: number): void {
    if (this.loading() || !this.settled(stamp)) return;
    this.session.set(live.session);
    this.paused.set(live.paused);
    const cur = this.current();
    const onBlock = live.phase === 'bidding' ? live.player_id : null;
    if (cur && onBlock === cur.id) {
      if (live.bid !== this.bid() || live.team_id !== this.teamId()) {
        this.bid.set(live.bid ?? this.bid());
        this.teamId.set(live.team_id);
        this.bidSteps.set([]);
      }
      return;
    }
    if (cur) {
      this.clearBlock();
      this.ui.toast(`${cur.name} was finished or cancelled by another admin`, 'info');
      this.load();
    }
    if (onBlock) {
      // With the player list, for a base price that was just changed.
      forkJoin({ d: this.api.auctionLive(), players: this.api.players() }).subscribe({
        next: ({ d, players }) => { if (this.settled(stamp)) { this.players.set(players); this.restore(d); } },
        error: () => undefined,
      });
    }
  }

  private settled(stamp: number): boolean {
    return stamp === this.stamp() && !this.busy() && !this.dirty && !this.pubTimer && !this.inflight;
  }

  private changed(): void { this.stamp.update((n) => n + 1); }

  private clearBlock(): void {
    this.current.set(null);
    this.teamId.set(null);
    this.confirming.set(null);
  }

  fsChoose(id: number | string): void {
    const p = this.feed.players().find((x) => x.id === Number(id));
    if (!p) return;
    this.fsError.set(null);
    this.starting.set(p);
    this.confirming.set('start');
  }

  fsNext(random = false): void {
    const l = this.feed.players();
    if (l.length) this.fsChoose(l[random ? Math.floor(Math.random() * l.length) : 0].id);
  }

  pickRandom(): void {
    const list = this.pool();
    if (list.length) this.pick(list[Math.floor(Math.random() * list.length)]);
  }

  raise(steps: number): void {
    const base = Number(this.current()?.base_price ?? 0);
    this.bid.set(Math.max(base, this.bid() + steps * this.increment()));
    this.publish(120);
  }

  setBid(v: number | string): void {
    this.bid.set(Math.max(0, Math.floor(Number(v) || 0)));
    this.publish(400); // typing: wait for the last key
  }

  /** `confirmed`: already confirmed in the full-screen control bar (pop-ups are not visible in full screen). */
  async sell(confirmed = false): Promise<void> {
    const p = this.current(), t = this.selectedTeam();
    if (!p || !t || !this.canSell()) return;
    const ok = confirmed || await this.ui.confirm('Confirm sale', `${p.name} to ${t.team_name} for ${this.bid().toLocaleString('en-IN')} points?`, 'SOLD!');
    if (!ok) return;
    this.busy.set(true);
    await this.settleLive(); // the display shows the final bid before SOLD; the server then switches it to SOLD
    this.api.sell(p.id, t.id, this.bid()).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (r) => {
        const d = r.data!;
        // In the full-screen view the display itself shows SOLD; a pop-up would only appear after leaving it.
        if (!this.showDisplay()) Swal.fire({
          icon: 'success', title: 'SOLD!', confirmButtonText: 'Next player',
          html: `<p class="mb-1"><strong>${this.esc(d.player_name)}</strong> joins <strong>${this.esc(d.team_name)}</strong></p>
                 <p class="fs-3 fw-bold text-success mb-1">${d.bid_amount.toLocaleString('en-IN')} pts</p>
                 <p class="small text-muted mb-0">${this.esc(d.team_name)} has ${d.team_amount_left.toLocaleString('en-IN')} points left</p>`,
        });
        this.current.set(null);
        this.teamId.set(null);
        this.changed();
        pingDisplays();
        this.load();
      },
      error: (e) => this.fail('Sale not recorded', e),
    });
  }

  async unsold(confirmed = false): Promise<void> {
    const p = this.current();
    if (!p || !(confirmed || await this.ui.confirm('Mark unsold?', `No team bought ${p.name}. They move to the Unsold list for a later round.`, 'Unsold'))) return;
    this.busy.set(true);
    await this.settleLive();
    this.api.markUnsold(p.id).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.ui.toast(`${p.name} marked unsold`, 'info'); this.current.set(null); this.teamId.set(null); this.changed(); pingDisplays(); this.load(); },
      error: (e) => this.fail('Could not mark unsold', e),
    });
  }

  async undo(l: BidLog): Promise<void> {
    if (!(await this.ui.confirm('Undo this sale?', `${l.player_name} goes back to the pool and ${l.team_name} gets ${l.amount} points back.`, 'Undo sale', true))) return;
    this.api.undoSale(l.player_id).subscribe({
      next: () => { this.ui.toast('Sale reversed', 'info'); pingDisplays(); this.load(); },
      error: (e) => this.ui.error('Undo failed', this.ui.apiMessage(e)),
    });
  }

  /** The latest "sold" log line per player whose sale is still in place can be undone. */
  canUndo(l: BidLog): boolean {
    if (l.action !== 'sold' || !this.soldIds().has(l.player_id)) return false;
    return this.log().find((x) => x.player_id === l.player_id)?.id === l.id;
  }

  // ---------- Audience display ----------

  /** Full-screen control bar: inline confirmation and messages (SweetAlert pop-ups are hidden in full screen). */
  protected readonly confirming = signal<'sold' | 'unsold' | 'cancel' | 'start' | null>(null);
  protected readonly fsError = signal<string | null>(null);
  protected readonly barHidden = signal(false);
  /** Everyone who can still be put up: never auctioned first, then earlier unsold players. */
  protected readonly openPlayers = computed(() => {
    const open = this.players().filter((p) => Number(p.status) === 1 && p.auction_status !== 'sold');
    return [...open.filter((p) => p.auction_status !== 'unsold'), ...open.filter((p) => p.auction_status === 'unsold')];
  });

  /** Bids taken in the full-screen view for the current player, newest last (for "Undo bid"). */
  protected readonly bidSteps = signal<{ bid: number; teamId: number | null }[]>([]);

  /** What a team would pay if it bids now: the base price for the opening bid, then one bid step more. */
  protected readonly nextBid = computed(() => (this.teamId() === null ? this.bid() : this.bid() + this.increment()));

  /** Teams in the full-screen bar: can this team make the next bid? */
  protected readonly bidTeams = computed(() => {
    const next = this.nextBid();
    return this.teamViews().map((t) => ({
      ...t,
      leading: t.id === this.teamId(),
      canBid: !t.full && Number(t.amount) >= next && t.id !== this.teamId(),
      why: t.full ? 'Squad full' : Number(t.amount) < next ? 'Not enough points' : t.id === this.teamId() ? 'Highest bidder' : '',
    }));
  });

  /** Full-screen view: a team bids. Opening bid at the current price, every later bid one step higher. */
  teamBid(id: number): void {
    const t = this.bidTeams().find((x) => x.id === id);
    if (!this.current() || !t || !t.canBid) return;
    this.bidSteps.update((s) => [...s, { bid: this.bid(), teamId: this.teamId() }]);
    this.bid.set(this.nextBid());
    this.teamId.set(id);
    this.confirming.set(null);
    this.publish();
  }

  /** Takes back the last team bid (wrong team tapped, or a bid withdrawn). */
  undoBid(): void {
    const steps = this.bidSteps();
    if (!steps.length) return;
    const last = steps[steps.length - 1];
    this.bidSteps.set(steps.slice(0, -1));
    this.bid.set(last.bid);
    this.teamId.set(last.teamId);
    this.confirming.set(null);
    this.publish();
  }

  /** Next player in the list order (never-auctioned first, then earlier unsold). */
  pickNextInList(): void {
    const next = this.openPlayers().find((p) => p.id !== this.current()?.id);
    if (next) this.pickById(next.id);
  }

  pickById(id: number | string): void {
    const p = this.players().find((x) => x.id === Number(id));
    if (!p) return;
    this.confirming.set(null);
    this.fsError.set(null);
    this.pick(p);
  }

  pickRandomFs(): void {
    this.confirming.set(null);
    this.fsError.set(null);
    this.pickRandom();
  }

  async confirmFs(): Promise<void> {
    const what = this.confirming();
    this.confirming.set(null);
    this.fsError.set(null);
    if (what === 'sold') await this.sell(true);
    else if (what === 'unsold') await this.unsold(true);
    else if (what === 'cancel') await this.skip(true);
    else if (what === 'start' && this.starting()) this.start(this.starting()!);
  }

  private fail(title: string, e: unknown): void {
    if (this.showDisplay()) this.fsError.set(`${title}: ${this.ui.apiMessage(e)}`);
    else this.ui.error(title, this.ui.apiMessage(e));
  }

  /** Full screen view in this tab (projector on this computer). Esc or "Back to auction" returns here. */
  openFullscreenView(): void {
    this.confirming.set(null);
    this.fsError.set(null);
    this.showDisplay.set(true);
    this.cdr.detectChanges(); // render it now, so full screen is requested inside this click
    this.display()?.enterFullscreen().catch(() => undefined);
  }

  /** Separate window to drag onto the projector / TV; the admin page stays usable here. */
  openDisplayWindow(): void {
    const url = new URL('auction/display', document.baseURI).href;
    const w = window.open(url, 'npl-auction-display', 'popup=yes,width=1280,height=720');
    if (!w) this.ui.toast('Allow pop-ups for this site, or open ' + url, 'info');
    else w.focus();
  }

  /** Start the auction (public pages show "Waiting for the next player"), end it (they show the results), or reopen it. */
  async setSession(next: 'live' | 'completed'): Promise<void> {
    if (next === 'completed' && !(await this.ui.confirm('End the auction?', 'The website and display stop showing live bidding and show the results. Sales already made are kept. You can reopen it later.', 'End auction'))) return;
    if (this.pubTimer) { clearTimeout(this.pubTimer); this.pubTimer = null; }
    this.dirty = false;
    this.api.setAuctionLive({ session: next }).subscribe({
      next: () => {
        this.changed();
        this.session.set(next);
        if (next === 'completed') { this.current.set(null); this.teamId.set(null); this.paused.set(false); }
        this.sync.set('ok');
        pingDisplays();
        this.ui.toast(next === 'completed' ? 'Auction ended' : 'Auction is live', 'info');
      },
      error: (e) => this.fail('Could not update the auction', e),
    });
  }

  togglePause(): void {
    this.paused.update((v) => !v);
    this.changed();
    this.api.setAuctionLive({ pause_only: true, paused: this.paused() }).subscribe({
      next: () => { this.changed(); this.sync.set('ok'); pingDisplays(); },
      error: () => { this.sync.set('error'); this.paused.update((v) => !v); this.ui.toast('Could not update the display', 'error'); },
    });
  }

  ngOnDestroy(): void {
    if (this.pubTimer) clearTimeout(this.pubTimer);
  }

  /** After a refresh: put the player that is on the display back on the block (if still in the pool). */
  private restore(live: { phase: string; session?: 'not_started' | 'live' | 'completed'; paused: boolean; bid: number | null; player: { id: number; auctionCategory?: { name: string; color: string } | null } | null; team: { id: number } | null }): void {
    this.paused.set(!!live.paused);
    this.session.set(live.session ?? 'live');
    if (live.phase !== 'bidding' || !live.player || this.current()) return;
    const p = this.players().find((x) => x.id === live.player!.id && Number(x.status) === 1 && x.auction_status !== 'sold');
    if (!p) return;
    this.current.set(p);
    this.category.set(live.player.auctionCategory ?? null);
    this.bidSteps.set([]);
    this.bid.set(live.bid ?? (Number(p.base_price) || 0));
    this.teamId.set(live.team?.id ?? null);
    this.ui.toast(`${p.name} is back on the block`, 'info');
  }

  /** Sends the stage to the display (debounced; one request at a time, the latest state wins). */
  private publish(delay = 0): void {
    this.changed();
    this.dirty = true;
    if (this.pubTimer) clearTimeout(this.pubTimer);
    this.pubTimer = setTimeout(() => { this.pubTimer = null; void this.flushLive(); }, delay);
  }

  private flushLive(): Promise<void> {
    if (this.inflight) return this.inflight.then(() => this.flushLive());
    if (!this.dirty) return Promise.resolve();
    this.dirty = false;
    const p = this.current();
    const body = p
      ? { phase: 'bidding' as const, player_id: p.id, bid: this.bid(), team_id: this.teamId(), paused: this.paused() }
      : { phase: 'idle' as const, paused: this.paused() };
    this.sync.set('saving');
    this.inflight = new Promise<void>((resolve) => {
      this.api.setAuctionLive(body).subscribe({
        next: () => { this.sync.set('ok'); pingDisplays(); if (!p) this.feed.reload(); resolve(); },
        error: (e) => {
          this.sync.set('error');
          if (p && (e?.status === 409 || e?.status === 404)) { this.refused(e); resolve(); return; }
          // Retry the latest state later, unless something newer was queued meanwhile.
          if (!this.pubTimer) { this.dirty = true; this.pubTimer = setTimeout(() => { this.pubTimer = null; void this.flushLive(); }, 3000); }
          resolve();
        },
      });
    }).finally(() => { this.inflight = null; });
    return this.inflight;
  }

  /** The server does not accept this player on the block (any more): show the real state instead of trying again. */
  private refused(e: unknown): void {
    if (this.pubTimer) { clearTimeout(this.pubTimer); this.pubTimer = null; }
    this.dirty = false;
    this.clearBlock();
    this.changed();
    this.fail('Not accepted', e);
    this.load();
  }

  /** Before SOLD / UNSOLD: send any pending bid change first, so it cannot overwrite the result. */
  private async settleLive(): Promise<void> {
    if (this.pubTimer) { clearTimeout(this.pubTimer); this.pubTimer = null; }
    // Wait at most 3 s: the display is never allowed to hold up a sale.
    try { await Promise.race([this.flushLive(), new Promise((r) => setTimeout(r, 3000))]); } catch { /* ignore */ }
    this.dirty = false;
  }

  private esc(s: string): string {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  }
}

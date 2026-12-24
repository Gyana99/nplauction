import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { AuctionCategory, AuctionPoolService, LiveRow, PoolPlayer } from '../../core/services/auction-pool.service';

const POLL_MS = 4000;

/**
 * The auction pool behind the auction page: categories with counts, the players for the full-screen "next player"
 * list, and who is on the block. Asked again every few seconds, so this page follows what other admins do and a
 * player started on the Auction Player Pool page.
 */
@Injectable()
export class PoolFeed implements OnDestroy {
  private readonly api = inject(AuctionPoolService);

  /** true: players come from the pool; false: no categories this season, use the full list; null: not known yet. */
  readonly inUse = signal<boolean | null>(null);
  readonly list = signal<'available' | 'unsold'>('available');
  readonly categories = signal<AuctionCategory[]>([]);
  readonly categoryId = signal<number | null>(null);
  readonly players = signal<PoolPlayer[]>([]);
  readonly loading = signal(true);

  readonly category = computed(() => this.categories().find((c) => c.id === this.categoryId()) ?? null);
  readonly unsoldCount = computed(() => this.categories().reduce((n, c) => n + c.counts.unsold, 0));
  /** The next category in auction order that still has players, starting after this one. */
  readonly next = computed(() => {
    const l = this.categories(), i = l.findIndex((c) => c.id === this.categoryId());
    return [...l.slice(i + 1), ...l.slice(0, Math.max(i, 0))].find((c) => c.counts.available > 0) ?? null;
  });

  private stamp: () => number = () => 0;
  private synced: (live: LiveRow, stamp: number) => void = () => undefined;
  private request: Subscription | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  /** `stamp` goes up with every change made on the page: an answer asked for before a change is too old to act on. */
  start(stamp: () => number, synced: (live: LiveRow, stamp: number) => void): void {
    this.stamp = stamp;
    this.synced = synced;
    this.reload();
  }

  ngOnDestroy(): void { this.stop(); }

  /** Asks the server now; the next check follows a few seconds after the answer. */
  reload(): void {
    this.stop();
    const stamp = this.stamp();
    this.request = this.api.selector(this.list(), this.categoryId()).subscribe({
      next: (d) => {
        this.categories.set(d.categories);
        this.inUse.set(d.in_use);
        this.synced(d.live, stamp);
        // Available players are always shown per category: start with the first one that has players left.
        if (d.categories.length && !this.category() && (this.list() === 'available' || this.categoryId() !== null)) {
          this.categoryId.set(this.list() === 'unsold' ? null : (this.next() ?? d.categories[0]).id);
          this.reload();
          return;
        }
        this.players.set(d.players);
        this.loading.set(false);
        this.again();
      },
      error: (e) => {
        if (this.inUse() === null) this.inUse.set(false);
        if (e?.status !== 503) this.again(); // 503: tables not installed, the full player list is used
      },
    });
  }

  /** A category, or the unsold players of every category. */
  choose(id: number | 'unsold'): void {
    this.list.set(id === 'unsold' ? 'unsold' : 'available');
    this.categoryId.set(id === 'unsold' ? null : id);
    this.players.set([]);
    this.loading.set(true);
    this.reload();
  }

  private stop(): void {
    this.request?.unsubscribe();
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
  }

  private again(): void { this.timer = setTimeout(() => this.reload(), POLL_MS); }
}

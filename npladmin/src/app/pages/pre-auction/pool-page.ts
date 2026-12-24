import { Directive, computed, inject, signal } from '@angular/core';
import { Observable, finalize, forkJoin } from 'rxjs';
import { AuctionCategory, AuctionPoolService, PoolPlayer, PoolResult } from '../../core/services/auction-pool.service';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';

export type CategoryFilter = 'all' | 'none' | number;

/** Shared by Player Categorisation and Auction Player Pool: the players and categories, filters, selection and saving. */
@Directive()
export abstract class PoolPage {
  protected readonly api = inject(AuctionPoolService);
  protected readonly ui = inject(UiService);
  private readonly admin = inject(AdminApiService);

  protected readonly players = signal<PoolPlayer[]>([]);
  protected readonly categories = signal<AuctionCategory[]>([]);
  protected readonly season = signal<number | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly search = signal('');
  protected readonly category = signal<CategoryFilter>('all');
  protected readonly selected = signal<ReadonlySet<number>>(new Set());
  protected readonly historyOf = signal<PoolPlayer | null>(null);

  /** The page's own filters. */
  protected abstract matches(p: PoolPlayer): boolean;

  protected readonly shown = computed(() => {
    const q = this.search().trim().toLowerCase(), cat = this.category();
    return this.players().filter((p) => (cat === 'all' || (cat === 'none' ? !p.category_id : p.category_id === cat))
      && (!q || p.name.toLowerCase().includes(q) || (p.registration_no ?? '').toLowerCase().includes(q)) && this.matches(p));
  });
  protected readonly uncategorised = computed(() => this.players().filter((p) => !p.category_id && p.state !== 'sold').length);
  /** Only selected players that are still in the filtered list count, so nothing hidden is changed. */
  protected readonly picked = computed(() => this.shown().filter((p) => this.selected().has(p.id) && this.editable(p)));
  protected readonly allPicked = computed(() => { const e = this.shown().filter((p) => this.editable(p)); return e.length > 0 && e.length === this.picked().length; });

  constructor() { this.load(); }

  load(): void {
    forkJoin({ c: this.api.categories(), p: this.api.players() }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: ({ c, p }) => { this.categories.set(c.data ?? []); this.players.set(p.data ?? []); this.season.set(p.season); this.failed.set(null);
        const cat = this.category(); // deleted meanwhile (or remembered from another season): show everyone
        if (typeof cat === 'number' && !this.categories().some((x) => x.id === cat)) this.category.set('all'); },
      error: (e) => this.failed.set(this.ui.apiMessage(e)),
    });
  }

  photo(p: PoolPlayer): string | null { return p.photo ? this.admin.img.player + p.photo : null; }
  /** Sold players and the one being auctioned cannot be changed. */
  editable(p: PoolPlayer): boolean { return p.state !== 'sold' && p.state !== 'live'; }
  filterCategory(v: string): void { this.category.set(v === 'all' || v === 'none' ? v : Number(v)); }

  toggle(id: number): void { this.selected.update((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; }); }
  toggleAll(): void { this.selected.set(this.allPicked() ? new Set() : new Set(this.shown().filter((p) => this.editable(p)).map((p) => p.id))); }

  protected save(call: Observable<PoolResult>, done?: () => void): void {
    this.busy.set(true);
    call.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (r) => {
        this.players.set(r.data ?? []);
        this.selected.set(new Set());
        this.ui.toast(r.message ?? 'Saved');
        done?.();
        this.api.categories().subscribe({ next: (c) => this.categories.set(c.data ?? []), error: () => undefined });
      },
      error: (e) => { this.players.update((l) => l.map((p) => ({ ...p }))); this.ui.error('Could not save', this.ui.apiMessage(e)); },
    });
  }
}

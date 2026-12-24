import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { PoolPlayer } from '../../core/services/auction-pool.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { ModalComponent } from '../../shared/modal.component';
import { PlayerHistoryComponent } from '../../shared/player-history.component';
import { pingDisplays } from '../auction-display/auction-live';
import { BrandingService } from '../../core/services/branding.service';
import { downloadCategoryPdf } from '../players/players-pdf';
import { PoolPage } from './pool-page';

const REFRESH_MS = 5000;
const KEY = 'npl-pool-category';
const LABEL = { available: 'Available', live: 'Live', sold: 'Sold', unsold: 'Unsold' };

/** Pre-Auction Management: who can be put up on the auction page, with counts per category. */
@Component({
  selector: 'app-player-pool',
  standalone: true,
  imports: [DecimalPipe, FormsModule, RouterLink, AvatarComponent, ModalComponent, PlayerHistoryComponent],
  template: `
    <div class="page-head">
      <div><h1>Auction player pool</h1><p>@if (season()) { Season {{ season() }}. } Approved, eligible players in an active category. Start a player's auction from here, or switch them off to leave them out.</p></div>
      <div class="d-flex flex-wrap gap-2">
        <button type="button" class="btn btn-outline-primary btn-icon" (click)="pdf()" [disabled]="pdfBusy() || !pdfGroups().length">
          @if (pdfBusy()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> Creating PDF… } @else { <i class="bi bi-file-earmark-pdf" aria-hidden="true"></i> Download PDF }
        </button>
        <button type="button" class="btn btn-outline-primary btn-icon" (click)="load()"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i> Refresh</button>
        <a class="btn btn-accent btn-icon" routerLink="/auction"><i class="bi bi-hammer" aria-hidden="true"></i> Go to auction</a>
      </div>
    </div>
    @if (failed(); as msg) { <div class="alert alert-danger">{{ msg }}</div> }
    @if (uncategorised()) {
      <div class="alert alert-warning d-flex flex-wrap align-items-center gap-2"><span>{{ uncategorised() }} approved player{{ uncategorised() === 1 ? ' has' : 's have' }} no category and will not be in the auction.</span>
        <a class="alert-link" routerLink="/pre-auction/categorisation">Assign categories</a></div>
    }

    @if (onBlock(); as p) {
      <div class="alert alert-info"><strong>{{ p.name }}</strong> is being auctioned now. <a class="alert-link" routerLink="/auction">Open the auction</a> to finish before starting another player.</div>
    }

    <div class="pool-cards mb-3">
      @for (c of categories(); track c.id) {
        <button type="button" class="pool-card" [style.--c]="c.color" [class.on]="category() === c.id" [class.off]="!c.is_active" [attr.aria-pressed]="category() === c.id" (click)="choose(category() === c.id ? 'all' : c.id)">
          <strong>{{ c.name }}@if (!c.is_active) { (inactive) }</strong>
          <dl>
            <div><dt>Total</dt><dd>{{ c.counts.total }}</dd></div>
            <div><dt>Available</dt><dd>{{ c.counts.available }}</dd></div>
            <div><dt>Sold</dt><dd>{{ c.counts.sold }}</dd></div>
            <div><dt>Unsold</dt><dd>{{ c.counts.unsold }}</dd></div>
            <div><dt>Remaining</dt><dd>{{ c.counts.remaining }}</dd></div>
          </dl>
          @if (c.counts.excluded) { <span class="small text-muted-npl">{{ c.counts.excluded }} left out</span> }
        </button>
      } @empty { @if (!loading() && !failed()) { <p class="text-muted-npl mb-0">No categories yet. <a routerLink="/pre-auction/categories">Add categories</a></p> } }
    </div>

    @if (finished(); as c) {
      <div class="alert alert-success d-flex flex-wrap align-items-center gap-2" role="status"><strong>{{ c.name }}: all players in this category have been auctioned.</strong>
        @if (next(); as n) { <button type="button" class="btn btn-sm btn-primary" (click)="status.set('all'); choose(n.id)">Next category: {{ n.name }} ({{ n.counts.available }})</button> }
        @else { <button type="button" class="btn btn-sm btn-primary" (click)="choose('all'); status.set('unsold')">Show unsold players</button> }
      </div>
    }
    <section class="panel">
      <div class="panel-head flex-wrap">
        <div class="row g-2 flex-grow-1">
          <div class="col-md-5"><input type="search" class="form-control" placeholder="Search name or registration number" aria-label="Search pool" [ngModel]="search()" (ngModelChange)="search.set($event)"></div>
          <div class="col-6 col-md-4"><select class="form-select" aria-label="Category" [ngModel]="'' + category()" (ngModelChange)="choose($event === 'all' ? 'all' : +$event)">
            <option value="all">All categories</option>@for (c of categories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
          </select></div>
          <div class="col-6 col-md-3"><select class="form-select" aria-label="Status" [ngModel]="status()" (ngModelChange)="status.set($event)">
            <option value="all">Any status</option><option value="available">Available</option><option value="live">Live</option><option value="unsold">Unsold</option><option value="sold">Sold</option><option value="excluded">Left out</option>
          </select></div>
        </div>
      </div>
      @if (picked().length) {
        <div class="bulk-bar" role="region" aria-label="Selected players"><strong class="me-1">{{ picked().length }} selected</strong>
          <button type="button" class="btn btn-sm btn-primary" (click)="include(picked(), true)" [disabled]="busy()">Include</button>
          <button type="button" class="btn btn-sm btn-outline-danger" (click)="include(picked(), false)" [disabled]="busy()">Exclude</button></div>
      }
      <div class="table-responsive">
        <table class="table table-npl">
          <thead><tr><th><input class="form-check-input" type="checkbox" [checked]="allPicked()" (change)="toggleAll()" aria-label="Select all shown players"></th>
            <th>Player</th><th>Category</th><th class="text-end">Base price</th><th>Status</th><th>In auction</th><th><span class="visually-hidden">Actions</span></th></tr></thead>
          <tbody>
            @for (p of shown(); track p.id) {
              <tr>
                <td><input class="form-check-input" type="checkbox" [checked]="selected().has(p.id) && editable(p)" [disabled]="!editable(p)" (change)="toggle(p.id)" [attr.aria-label]="'Select ' + p.name"></td>
                <td><div class="d-flex align-items-center gap-2"><app-avatar [src]="photo(p)" [name]="p.name" />
                  <span><strong class="d-block">{{ p.name }}</strong><span class="small text-muted-npl text-nowrap">{{ p.registration_no }} · {{ p.type_of_player }}</span></span></div></td>
                <td><span class="cat-tag" [style.--c]="p.category_color">{{ p.category_name }}</span></td>
                <td class="text-end">{{ p.base_price | number }}</td>
                <td>
                  @if (p.blocked && p.state !== 'sold') { <span class="badge-soft excluded">{{ p.blocked }}</span> }
                  @else { <span class="badge-soft {{ p.state }}">{{ label[p.state] }}</span>@if (p.state === 'sold') { <div class="small text-muted-npl">{{ p.team_name }} · {{ p.occupied_price | number }}</div> } }
                </td>
                <td><div class="form-check form-switch mb-0"><input class="form-check-input" type="checkbox" role="switch" [checked]="p.is_enabled" [disabled]="busy() || !editable(p)" (change)="include([p], !p.is_enabled)" [attr.aria-label]="p.name + ' is in the auction'"></div></td>
                <td class="text-end text-nowrap">
                  @if (!p.blocked && editable(p)) {
                    <button type="button" class="btn btn-sm btn-accent me-1" (click)="start(p)" [disabled]="busy() || !!onBlock()" [attr.aria-label]="(p.state === 'unsold' ? 'Re-auction ' : 'Start auction for ') + p.name"><i class="bi bi-hammer" aria-hidden="true"></i> {{ p.state === 'unsold' ? 'Re-auction' : 'Start auction' }}</button>
                  }
                  <button type="button" class="btn btn-sm btn-outline-secondary" (click)="historyOf.set(p)" [attr.aria-label]="'History of ' + p.name"><i class="bi bi-clock-history" aria-hidden="true"></i></button></td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="empty"><i class="bi bi-collection" aria-hidden="true"></i>{{ loading() ? 'Loading…' : 'No players here.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    @if (reauction(); as p) {
      <app-modal [title]="'Re-auction ' + p.name" width="480px" (closed)="reauction.set(null)">
        <form id="reForm" (ngSubmit)="confirmReauction()">
          <p class="mb-3"><span class="cat-tag" [style.--c]="p.category_color">{{ p.category_name }}</span></p>
          <label class="form-label" for="re-price">Base price for the re-auction</label>
          <input id="re-price" name="price" type="number" min="1" max="1000000" step="1" class="form-control mb-3" [ngModel]="price()" (ngModelChange)="price.set($event)">
          <app-player-history [playerId]="p.id" />
        </form>
        <div footer>
          <button type="button" class="btn btn-outline-secondary" (click)="reauction.set(null)">Cancel</button>
          <button type="submit" form="reForm" class="btn btn-accent ms-2" [disabled]="busy() || !priceOk()">Start auction</button>
        </div>
      </app-modal>
    }
    @if (historyOf(); as p) {
      <app-modal [title]="p.name" width="560px" (closed)="historyOf.set(null)"><app-player-history [playerId]="p.id" [changes]="true" /></app-modal>
    }
  `,
})
export class PlayerPoolComponent extends PoolPage implements OnDestroy {
  private readonly branding = inject(BrandingService);
  protected readonly label = LABEL;
  protected readonly onBlock = computed(() => this.players().find((p) => p.state === 'live') ?? null);
  protected readonly reauction = signal<PoolPlayer | null>(null);
  protected readonly price = signal<number | null>(null);
  protected readonly priceOk = computed(() => { const v = this.price(); return Number.isInteger(v) && v! >= 1 && v! <= 1000000; });
  /** The chosen category when everyone in it has been auctioned, and the next active one that still has players. */
  protected readonly finished = computed(() => this.categories().find((c) => c.id === this.category() && c.counts.total > 0 && !c.counts.remaining) ?? null);
  protected readonly next = computed(() => {
    const l = this.categories(), i = l.findIndex((c) => c.id === this.category());
    return [...l.slice(i + 1), ...l.slice(0, Math.max(i, 0))].find((c) => c.is_active && c.counts.available > 0) ?? null;
  });
  /** Counts and statuses follow the auction while this page is open. */
  private readonly refresh = setInterval(() => { if (!this.busy()) this.load(); }, REFRESH_MS);

  constructor() {
    super();
    try { this.category.set(Number(sessionStorage.getItem(KEY)) || 'all'); } catch { /* storage blocked */ }
  }

  ngOnDestroy(): void { clearInterval(this.refresh); }

  /** The category is remembered: the operator comes back here for every next player. */
  choose(c: number | 'all'): void {
    this.category.set(c);
    try { sessionStorage.setItem(KEY, String(c)); } catch { /* storage blocked */ }
  }
  protected readonly status = signal<'all' | 'available' | 'live' | 'unsold' | 'sold' | 'excluded'>('all');

  /** Uncategorised players are never part of the pool. */
  protected matches(p: PoolPlayer): boolean {
    const s = this.status();
    if (!p.category_id) return false;
    const out = !!p.blocked && p.state !== 'sold';
    return s === 'all' || (s === 'excluded' ? out : p.state === s && !out);
  }

  /** Puts the player up (the server checks every rule again) and stays on this page; the auction page and all screens follow by themselves. */
  async start(p: PoolPlayer): Promise<void> {
    if (p.state === 'unsold') { this.price.set(p.base_price); this.reauction.set(p); return; }
    const text = `${p.registration_no} · ${p.category_name} · base price ${p.base_price.toLocaleString('en-IN')}`;
    if (!(await this.ui.confirm(`Start auction for ${p.name}?`, text, 'Start auction'))) return;
    this.putUp(p);
  }

  confirmReauction(): void {
    const p = this.reauction();
    if (!p || !this.priceOk()) return;
    this.reauction.set(null);
    this.putUp(p, this.price()!);
  }

  private putUp(p: PoolPlayer, price?: number): void {
    this.busy.set(true);
    this.api.start(p.id, price).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        pingDisplays();
        // Shown at once, so no second player can be started before the list is loaded again.
        this.players.update((l) => l.map((x) => (x.id === p.id ? { ...x, state: 'live' as const } : x)));
        this.ui.toast(`${p.name} is live in the auction`);
        this.load();
      },
      error: (e) => { this.ui.error('Auction not started', this.ui.apiMessage(e)); this.load(); },
    });
  }

  protected readonly pdfBusy = signal(false);
  /** Every category in auction order with all its players, whatever is filtered on screen. */
  protected readonly pdfGroups = computed(() => this.categories().map((c) => ({
    name: c.name, color: c.color,
    rows: this.players().filter((p) => p.category_id === c.id).map((p) => ({ name: p.name, type: p.type_of_player ?? '', photoUrl: this.photo(p) })),
  })).filter((g) => g.rows.length));

  async pdf(): Promise<void> {
    this.pdfBusy.set(true);
    try {
      await downloadCategoryPdf(this.pdfGroups(), { title: `Auction player pool ${this.season() ?? ''}`.trim(), brand: this.branding.brand(), fileName: `Auction_Player_Pool_${this.season() ?? ''}.pdf` });
    } catch {
      this.ui.error('Could not create the PDF', 'Check your connection and try again.');
    } finally { this.pdfBusy.set(false); }
  }

  include(players: PoolPlayer[], on: boolean): void { this.save(this.api.setIncluded(players.map((p) => p.id), on)); }
}

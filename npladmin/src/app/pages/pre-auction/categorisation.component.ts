import { Component, computed, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PoolPlayer } from '../../core/services/auction-pool.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { ModalComponent } from '../../shared/modal.component';
import { PoolPage } from './pool-page';

/** Pre-Auction Management: put approved players in categories and set their base price, one by one or many at once. */
@Component({
  selector: 'app-player-categorisation',
  standalone: true,
  imports: [DecimalPipe, FormsModule, RouterLink, AvatarComponent, ModalComponent],
  template: `
    <div class="page-head">
      <div><h1>Player categorisation</h1>
        <p>@if (season()) { Season {{ season() }}. } Approved players only. {{ uncategorised() }} still without a category.</p></div>
      <a class="btn btn-outline-primary btn-icon" routerLink="/pre-auction/pool"><i class="bi bi-collection" aria-hidden="true"></i> Auction player pool</a>
    </div>
    @if (failed(); as msg) { <div class="alert alert-danger">{{ msg }}</div> }
    @if (!loading() && !failed() && !active().length) {
      <div class="alert alert-warning">Add an active category first. <a routerLink="/pre-auction/categories" class="alert-link">Go to Player Categories</a></div>
    }

    <section class="panel">
      <div class="panel-head flex-wrap">
        <div class="row g-2 flex-grow-1">
          <div class="col-md-4"><input type="search" class="form-control" placeholder="Search name or registration number" aria-label="Search players" [ngModel]="search()" (ngModelChange)="search.set($event)"></div>
          <div class="col-6 col-md-4"><select class="form-select" aria-label="Category" [ngModel]="'' + category()" (ngModelChange)="filterCategory($event)">
            <option value="all">All categories</option>
            @for (c of categories(); track c.id) { <option [value]="c.id">{{ c.name }} ({{ c.counts.assigned }})</option> }
          </select></div>
          <div class="col-6 col-md-2"><select class="form-select" aria-label="Categorised" [ngModel]="grouped()" (ngModelChange)="grouped.set($event)">
            <option value="all">Everyone</option><option value="yes">Categorised</option><option value="no">Uncategorised</option>
          </select></div>
          <div class="col-12 col-md-2"><select class="form-select" aria-label="Eligibility" [ngModel]="eligible()" (ngModelChange)="eligible.set($event)">
            <option value="all">Any eligibility</option><option value="yes">Eligible</option><option value="no">Not eligible</option><option value="sold">Sold</option>
          </select></div>
        </div>
      </div>

      @if (picked().length) {
        <div class="bulk-bar" role="region" aria-label="Selected players">
          <strong class="me-1">{{ picked().length }} selected</strong>
          <button type="button" class="btn btn-sm btn-primary" (click)="openAssign(picked())" [disabled]="busy() || !active().length">Assign category</button>
          <button type="button" class="btn btn-sm btn-outline-primary" (click)="openPrice(picked())" [disabled]="busy()">Set base price</button>
          <button type="button" class="btn btn-sm btn-outline-primary" (click)="mark(picked(), true)" [disabled]="busy()">Eligible</button>
          <button type="button" class="btn btn-sm btn-outline-primary" (click)="mark(picked(), false)" [disabled]="busy()">Not eligible</button>
          <button type="button" class="btn btn-sm btn-outline-danger" (click)="remove(picked())" [disabled]="busy()">Remove from category</button>
        </div>
      }

      <div class="table-responsive">
        <table class="table table-npl">
          <thead><tr>
            <th><input class="form-check-input" type="checkbox" [checked]="allPicked()" (change)="toggleAll()" aria-label="Select all shown players"></th>
            <th>Player</th><th class="text-end">Age</th><th>Previous team</th><th class="text-end">Runs</th><th class="text-end">Wickets</th>
            <th class="text-end">Base price</th><th>Category</th><th>Eligibility</th><th><span class="visually-hidden">Actions</span></th>
          </tr></thead>
          <tbody>
            @for (p of shown(); track p.id) {
              <tr>
                <td><input class="form-check-input" type="checkbox" [checked]="selected().has(p.id) && editable(p)" [disabled]="!editable(p)" (change)="toggle(p.id)" [attr.aria-label]="'Select ' + p.name"></td>
                <td><div class="d-flex align-items-center gap-2"><app-avatar [src]="photo(p)" [name]="p.name" />
                  <span><strong class="d-block">{{ p.name }}</strong><span class="small text-muted-npl text-nowrap">{{ p.registration_no }} · {{ p.type_of_player }}</span></span></div></td>
                <td class="text-end">{{ p.age ?? '—' }}</td>
                <td>{{ p.previous_team || '—' }}</td>
                <td class="text-end">{{ p.prev_runs ?? '—' }}</td>
                <td class="text-end">{{ p.prev_wickets ?? '—' }}</td>
                <td class="text-end text-nowrap">{{ p.base_price | number }}
                  @if (editable(p)) { <button type="button" class="btn btn-sm btn-link p-1" (click)="openPrice([p])" [disabled]="busy()" [attr.aria-label]="'Change base price of ' + p.name"><i class="bi bi-pencil" aria-hidden="true"></i></button> }</td>
                <td>@if (p.category_id) { <span class="cat-tag" [style.--c]="p.category_color">{{ p.category_name }}</span> } @else { <span class="text-muted-npl small">Not categorised</span> }</td>
                <td>
                  @switch (p.state) {
                    @case ('sold') { <span class="badge-soft sold">Sold</span> }
                    @case ('live') { <span class="badge-soft live">Live now</span> }
                    @default { <span class="badge-soft" [class.approved]="p.is_eligible" [class.rejected]="!p.is_eligible">{{ p.is_eligible ? 'Eligible' : 'Not eligible' }}</span> }
                  }
                </td>
                <td class="text-end text-nowrap">
                  @if (editable(p)) {
                    <button type="button" class="btn btn-sm btn-outline-primary" (click)="openAssign([p])" [disabled]="busy() || !active().length || !p.is_eligible" [attr.aria-label]="(p.category_id ? 'Change category of ' : 'Assign category to ') + p.name">{{ p.category_id ? 'Change' : 'Assign' }}</button>
                    @if (p.category_id) { <button type="button" class="btn btn-sm btn-outline-danger ms-1" (click)="remove([p])" [disabled]="busy()" [attr.aria-label]="'Remove ' + p.name + ' from ' + p.category_name"><i class="bi bi-x-lg" aria-hidden="true"></i></button> }
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="10" class="empty"><i class="bi bi-people" aria-hidden="true"></i>{{ loading() ? 'Loading…' : players().length ? 'No players match these filters.' : 'No approved players this season yet.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    @if (dialog(); as d) {
      <app-modal [title]="d.kind === 'assign' ? 'Assign category' : 'Base price'" width="460px" (closed)="dialog.set(null)">
        <form id="poolForm" (ngSubmit)="apply()">
          <p class="mb-3">@if (d.players.length === 1) { <strong>{{ d.players[0].name }}</strong> } @else { <strong>{{ d.players.length }} players</strong> }</p>
          @if (d.kind === 'assign') {
            <label class="form-label" for="a-cat">Category</label>
            <select id="a-cat" name="cat" class="form-select mb-3" [ngModel]="'' + (catId() ?? '')" (ngModelChange)="chooseCategory($event)">
              <option value="" disabled>Choose a category</option>
              @for (c of active(); track c.id) { <option [value]="c.id">{{ c.name }} (base {{ c.default_base_price | number }})</option> }
            </select>
          }
          <label class="form-label" for="a-price">Base price</label>
          <input id="a-price" name="price" type="number" min="1" max="1000000" step="1" class="form-control" [ngModel]="price()" (ngModelChange)="price.set($event)">
          @if (d.kind === 'assign') { <div class="form-text">Filled in from the category. Change it if you need another price.</div> }
        </form>
        <div footer>
          <button type="button" class="btn btn-outline-secondary" (click)="dialog.set(null)">Cancel</button>
          <button type="submit" form="poolForm" class="btn btn-primary ms-2" [disabled]="busy() || !valid()">Save</button>
        </div>
      </app-modal>
    }
  `,
})
export class PlayerCategorisationComponent extends PoolPage {
  protected readonly grouped = signal<'all' | 'yes' | 'no'>('all');
  protected readonly eligible = signal<'all' | 'yes' | 'no' | 'sold'>('all');
  protected readonly active = computed(() => this.categories().filter((c) => c.is_active));

  protected readonly dialog = signal<{ kind: 'assign' | 'price'; players: PoolPlayer[] } | null>(null);
  protected readonly catId = signal<number | null>(null);
  protected readonly price = signal<number | null>(null);
  protected readonly valid = computed(() => {
    const p = this.price();
    return Number.isInteger(p) && p! >= 1 && p! <= 1000000 && (this.dialog()?.kind === 'price' || this.catId() !== null);
  });

  protected matches(p: PoolPlayer): boolean {
    const g = this.grouped(), e = this.eligible();
    return (g === 'all' || (g === 'yes') === !!p.category_id)
      && (e === 'all' || (e === 'sold' ? p.state === 'sold' : p.state !== 'sold' && p.is_eligible === (e === 'yes')));
  }

  openAssign(players: PoolPlayer[]): void {
    const one = players.length === 1 ? players[0] : null;
    const cat = one && this.active().some((c) => c.id === one.category_id) ? one.category_id : null;
    this.catId.set(cat);
    this.price.set(cat ? one!.base_price : null);
    this.dialog.set({ kind: 'assign', players });
  }

  openPrice(players: PoolPlayer[]): void {
    this.price.set(players.length === 1 ? players[0].base_price : null);
    this.dialog.set({ kind: 'price', players });
  }

  /** The category's default base price is suggested; it can be changed before saving. */
  chooseCategory(id: string): void {
    this.catId.set(Number(id));
    this.price.set(this.active().find((c) => c.id === Number(id))?.default_base_price ?? null);
  }

  apply(): void {
    const d = this.dialog();
    if (!d || !this.valid()) return;
    const ids = d.players.map((p) => p.id);
    this.save(d.kind === 'assign' ? this.api.assign(ids, this.catId()!, this.price()!) : this.api.setBasePrice(ids, this.price()!), () => this.dialog.set(null));
  }

  mark(players: PoolPlayer[], on: boolean): void { this.save(this.api.setEligible(players.map((p) => p.id), on)); }

  async remove(players: PoolPlayer[]): Promise<void> {
    const who = players.length === 1 ? players[0].name : `${players.length} players`;
    if (await this.ui.confirm(`Remove ${who} from the category?`, 'They leave the auction pool until they have a category again.', 'Remove', true)) this.save(this.api.unassign(players.map((p) => p.id)));
  }
}

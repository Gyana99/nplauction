import { Component, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';
import { AuctionCategory, AuctionPoolService, CategoryResult } from '../../core/services/auction-pool.service';
import { UiService } from '../../core/services/ui.service';
import { ModalComponent } from '../../shared/modal.component';

/** Pre-Auction Management: the player categories of this season, in the order they are auctioned. */
@Component({
  selector: 'app-player-categories',
  standalone: true,
  imports: [DecimalPipe, ReactiveFormsModule, RouterLink, ModalComponent],
  template: `
    <div class="page-head">
      <div>
        <h1>Player categories</h1>
        <p>@if (season()) { Season {{ season() }}. } Categories are auctioned in this order, first one first.</p>
      </div>
      <button type="button" class="btn btn-accent btn-icon" (click)="openForm(null)" [disabled]="failed()"><i class="bi bi-plus-lg" aria-hidden="true"></i> Add category</button>
    </div>

    @if (failed(); as msg) { <div class="alert alert-danger">{{ msg }}</div> }
    @if (loaded() && !failed() && !list().length) {
      <div class="alert alert-info">Once you add the first category, only players you have put in a category can be selected on the Auction page. Until then the full player list is used.</div>
    }
    <section class="panel">
      <div class="table-responsive">
        <table class="table table-npl">
          <thead><tr><th>Order</th><th>Category</th><th class="text-end">Default base price</th><th class="text-end">Players</th><th class="text-end">Sold</th><th>Active</th><th><span class="visually-hidden">Actions</span></th></tr></thead>
          <tbody>
            @for (c of list(); track c.id; let i = $index, first = $first, last = $last) {
              <tr [class.opacity-50]="!c.is_active">
                <td class="text-nowrap">
                  <button type="button" class="btn btn-sm btn-link p-1" (click)="move(i, -1)" [disabled]="first || busy()" [attr.aria-label]="'Move ' + c.name + ' up'"><i class="bi bi-arrow-up" aria-hidden="true"></i></button>
                  <button type="button" class="btn btn-sm btn-link p-1" (click)="move(i, 1)" [disabled]="last || busy()" [attr.aria-label]="'Move ' + c.name + ' down'"><i class="bi bi-arrow-down" aria-hidden="true"></i></button>
                  {{ i + 1 }}
                </td>
                <td><span class="cat-tag" [style.--c]="c.color">{{ c.name }}</span>@if (c.description) { <div class="small text-muted-npl mt-1">{{ c.description }}</div> }</td>
                <td class="text-end">{{ c.default_base_price | number }}</td>
                <td class="text-end">{{ c.counts.assigned }}</td>
                <td class="text-end">{{ c.counts.sold }}</td>
                <td><div class="form-check form-switch mb-0"><input class="form-check-input" type="checkbox" role="switch" [checked]="c.is_active" [disabled]="busy()"
                      (change)="run(api.setCategoryActive(c.id, !c.is_active))" [attr.aria-label]="c.name + ' is active'"></div></td>
                <td class="text-end text-nowrap">
                  <button type="button" class="btn btn-sm btn-outline-primary" (click)="openForm(c)" [attr.aria-label]="'Edit ' + c.name"><i class="bi bi-pencil" aria-hidden="true"></i></button>
                  <button type="button" class="btn btn-sm btn-outline-danger ms-1" (click)="remove(c)" [disabled]="busy()" [attr.aria-label]="'Delete ' + c.name"><i class="bi bi-trash" aria-hidden="true"></i></button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="empty"><i class="bi bi-tags" aria-hidden="true"></i>{{ loaded() ? 'No categories yet. Add the first one.' : 'Loading…' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>
    @if (list().length) { <a class="btn btn-primary btn-icon mt-3" routerLink="/pre-auction/categorisation">Next: put players in categories <i class="bi bi-arrow-right" aria-hidden="true"></i></a> }

    @if (formOpen()) {
      <app-modal [title]="editing() ? 'Edit category' : 'Add category'" width="560px" (closed)="formOpen.set(false)">
        <form id="catForm" [formGroup]="form" (ngSubmit)="save()" novalidate class="row g-3">
          <div class="col-9"><label class="form-label" for="c-name">Category name</label>
            <input id="c-name" class="form-control" formControlName="name" maxlength="60" [class.is-invalid]="bad('name')"><div class="invalid-feedback">Name is required.</div></div>
          <div class="col-3"><label class="form-label" for="c-color">Colour</label>
            <input id="c-color" type="color" class="form-control form-control-color w-100" formControlName="color"></div>
          <div class="col-12"><label class="form-label" for="c-desc">Description</label>
            <input id="c-desc" class="form-control" formControlName="description" maxlength="255"></div>
          <div class="col-sm-6"><label class="form-label" for="c-price">Default base price</label>
            <input id="c-price" type="number" min="1" max="1000000" step="1" class="form-control" formControlName="default_base_price" [class.is-invalid]="bad('default_base_price')"><div class="invalid-feedback">Enter a whole number from 1 to 1,000,000.</div>
            @if (editing()?.counts?.assigned) { <div class="form-text">Players already in this category keep their price.</div> }</div>
          <div class="col-sm-6"><label class="form-label" for="c-order">Display order / auction priority</label>
            <input id="c-order" type="number" min="0" max="9999" class="form-control" formControlName="display_order" placeholder="Last"></div>
          <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="c-active" formControlName="is_active"><label class="form-check-label" for="c-active">Active</label></div></div>
        </form>
        <div footer>
          <button type="button" class="btn btn-outline-secondary" (click)="formOpen.set(false)">Cancel</button>
          <button type="submit" form="catForm" class="btn btn-primary ms-2" [disabled]="busy()">Save category</button>
        </div>
      </app-modal>
    }
  `,
})
export class PlayerCategoriesComponent {
  protected readonly api = inject(AuctionPoolService);
  private readonly ui = inject(UiService);

  protected readonly list = signal<AuctionCategory[]>([]);
  protected readonly season = signal<number | null>(null);
  protected readonly loaded = signal(false);
  protected readonly failed = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly formOpen = signal(false);
  protected readonly editing = signal<AuctionCategory | null>(null);
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.pattern(/\S/)]],
    description: [''],
    color: ['#f47a20'],
    default_base_price: [50, [Validators.required, Validators.min(1), Validators.max(1000000), Validators.pattern(/^\d+$/)]],
    display_order: [null as number | null, [Validators.min(0), Validators.max(9999)]],
    is_active: [true],
  });

  constructor() {
    this.api.categories().subscribe({
      next: (r) => { this.show(r); this.loaded.set(true); },
      error: (e) => { this.loaded.set(true); this.failed.set(this.ui.apiMessage(e)); },
    });
  }

  bad(c: 'name' | 'default_base_price'): boolean { return this.form.controls[c].invalid && this.form.controls[c].touched; }

  openForm(c: AuctionCategory | null): void {
    this.editing.set(c);
    this.form.reset(c ? { ...c, description: c.description ?? '' } : {});
    this.formOpen.set(true);
  }

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.run(this.api.saveCategory({ ...this.form.getRawValue(), id: this.editing()?.id }), () => { this.formOpen.set(false); this.ui.toast('Category saved'); });
  }

  move(i: number, by: -1 | 1): void {
    const ids = this.list().map((c) => c.id);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    this.run(this.api.reorderCategories(ids));
  }

  async remove(c: AuctionCategory): Promise<void> {
    const n = c.counts.assigned;
    const text = n ? `${n} player${n === 1 ? '' : 's'} will have no category and leave the auction pool until you assign a new one.` : 'No players are in this category.';
    if (await this.ui.confirm(`Delete ${c.name}?`, text, 'Delete', true)) this.run(this.api.deleteCategory(c.id), () => this.ui.toast('Category deleted', 'info'));
  }

  private show(r: CategoryResult): void { this.list.set(r.data ?? []); this.season.set(r.season); }

  protected run(call: Observable<CategoryResult>, done?: () => void): void {
    this.busy.set(true);
    call.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (r) => { this.show(r); done?.(); },
      // New row objects put a refused switch back to what the server has.
      error: (e) => { this.list.update((l) => l.map((c) => ({ ...c }))); this.ui.error('Could not save', this.ui.apiMessage(e)); },
    });
  }
}

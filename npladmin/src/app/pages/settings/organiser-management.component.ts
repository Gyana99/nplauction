import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import { ApiResult, Organiser } from '../../core/models/models';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { ImageChange, ImagePickerComponent } from '../../shared/image-picker.component';
import { ModalComponent } from '../../shared/modal.component';

/** Organiser: the organising committee shown on the dashboard and in the auction presentation. */
@Component({
  selector: 'app-organiser-management',
  standalone: true,
  imports: [ReactiveFormsModule, AvatarComponent, ImagePickerComponent, ModalComponent],
  template: `
    <section class="panel" aria-labelledby="orgTitle">
      <div class="panel-head"><h2 id="orgTitle">Organiser management</h2>
        <button type="button" class="btn btn-sm btn-accent btn-icon" (click)="openForm(null)"><i class="bi bi-plus-lg" aria-hidden="true"></i> Add organiser</button></div>
      <div class="table-responsive">
        <table class="table table-npl">
          <thead><tr><th>Order</th><th>Organiser</th><th>Position</th><th>Season</th><th>Active</th><th>In presentation</th><th><span class="visually-hidden">Actions</span></th></tr></thead>
          <tbody>
            @for (o of list(); track o.id; let i = $index, first = $first, last = $last) {
              <tr [class.opacity-50]="!o.is_active">
                <td class="text-nowrap">
                  <button type="button" class="btn btn-sm btn-link p-1" (click)="move(i, -1)" [disabled]="first || busy()" [attr.aria-label]="'Move ' + o.name + ' up'"><i class="bi bi-arrow-up" aria-hidden="true"></i></button>
                  <button type="button" class="btn btn-sm btn-link p-1" (click)="move(i, 1)" [disabled]="last || busy()" [attr.aria-label]="'Move ' + o.name + ' down'"><i class="bi bi-arrow-down" aria-hidden="true"></i></button>
                  {{ o.display_order }}
                </td>
                <td><div class="d-flex align-items-center gap-2"><app-avatar [src]="photo(o)" [name]="o.name" /><strong>{{ o.name }}</strong></div></td>
                <td>{{ o.designation }}</td>
                <td>{{ o.season_year || 'All' }}</td>
                <td><div class="form-check form-switch mb-0"><input class="form-check-input" type="checkbox" role="switch" [checked]="!!o.is_active" [disabled]="busy()"
                      (change)="run(api.setOrganiserStatus(o.id, { is_active: !o.is_active }))" [attr.aria-label]="o.name + ' is active'"></div></td>
                <td><div class="form-check form-switch mb-0"><input class="form-check-input" type="checkbox" role="switch" [checked]="!!o.show_in_presentation" [disabled]="busy()"
                      (change)="run(api.setOrganiserStatus(o.id, { show_in_presentation: !o.show_in_presentation }))" [attr.aria-label]="'Show ' + o.name + ' in the auction presentation'"></div></td>
                <td class="text-end text-nowrap">
                  <button type="button" class="btn btn-sm btn-outline-primary" (click)="openForm(o)" [attr.aria-label]="'Edit ' + o.name"><i class="bi bi-pencil" aria-hidden="true"></i></button>
                  <button type="button" class="btn btn-sm btn-outline-danger ms-1" (click)="remove(o)" [disabled]="busy()" [attr.aria-label]="'Delete ' + o.name"><i class="bi bi-trash" aria-hidden="true"></i></button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="empty"><i class="bi bi-people" aria-hidden="true"></i>{{ loaded() ? 'No organisers yet. Add the first one.' : 'Loading…' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    @if (formOpen()) {
      <app-modal [title]="editing() ? 'Edit organiser' : 'Add organiser'" width="600px" (closed)="formOpen.set(false)">
        <form id="orgForm" [formGroup]="form" (ngSubmit)="save()" novalidate class="row g-3">
          <div class="col-md-7"><label class="form-label" for="o-name">Organiser name</label>
            <input id="o-name" class="form-control" formControlName="name" maxlength="120" [class.is-invalid]="bad('name')"><div class="invalid-feedback">Name is required.</div></div>
          <div class="col-md-5"><label class="form-label" for="o-pos">Position / designation</label>
            <input id="o-pos" class="form-control" formControlName="designation" maxlength="80" list="o-positions" [class.is-invalid]="bad('designation')"><div class="invalid-feedback">Position is required.</div>
            <datalist id="o-positions">@for (p of positions; track p) { <option [value]="p"></option> }</datalist></div>
          <div class="col-12"><span class="form-label d-block">Profile image</span>
            <app-image-picker label="Profile image" shape="round" [current]="editing() ? photo(editing()!) : null" [(change)]="image" /></div>
          <div class="col-md-5"><label class="form-label" for="o-phone">Phone (staff only)</label>
            <input id="o-phone" class="form-control" formControlName="phone" maxlength="20" inputmode="tel"></div>
          <div class="col-6 col-md-4"><label class="form-label" for="o-season">Season</label>
            <input id="o-season" type="number" class="form-control" formControlName="season_year" placeholder="All seasons"></div>
          <div class="col-6 col-md-3"><label class="form-label" for="o-order">Display order</label>
            <input id="o-order" type="number" min="0" class="form-control" formControlName="display_order" placeholder="Last"></div>
          <div class="col-sm-6"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="o-active" formControlName="is_active"><label class="form-check-label" for="o-active">Active</label></div></div>
          <div class="col-sm-6"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="o-show" formControlName="show_in_presentation"><label class="form-check-label" for="o-show">Show in auction presentation</label></div></div>
        </form>
        <div footer>
          <button type="button" class="btn btn-outline-secondary" (click)="formOpen.set(false)">Cancel</button>
          <button type="submit" form="orgForm" class="btn btn-primary ms-2" [disabled]="busy()">Save organiser</button>
        </div>
      </app-modal>
    }
  `,
})
export class OrganiserManagementComponent {
  protected readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);

  /** Suggestions only: any position can be typed. */
  protected readonly positions = ['President', 'Vice President', 'Secretary', 'Tournament Organiser', 'Auction Coordinator', 'Chief Guest', 'Sponsor'];
  protected readonly list = signal<Organiser[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busy = signal(false);
  protected readonly formOpen = signal(false);
  protected readonly editing = signal<Organiser | null>(null);
  protected readonly image = signal<ImageChange>(null);
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.pattern(/\S/)]],
    designation: ['', [Validators.required, Validators.pattern(/\S/)]],
    phone: [''],
    season_year: [null as number | null],
    display_order: [null as number | null],
    is_active: [true],
    show_in_presentation: [true],
  });

  constructor() {
    this.api.organisers().subscribe({
      next: (l) => { this.list.set(l); this.loaded.set(true); },
      error: (e) => { this.loaded.set(true); this.ui.error('Could not load organisers', this.ui.apiMessage(e)); },
    });
  }

  photo(o: Organiser): string | null { return o.photo ? this.api.img.organiser + o.photo : null; }
  bad(c: 'name' | 'designation'): boolean { return this.form.controls[c].invalid && this.form.controls[c].touched; }

  openForm(o: Organiser | null): void {
    this.editing.set(o);
    this.image.set(null);
    this.form.reset(o ? { ...o, phone: o.phone ?? '', is_active: !!o.is_active, show_in_presentation: !!o.show_in_presentation } : {});
    this.formOpen.set(true);
  }

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const img = this.image();
    this.run(this.api.saveOrganiser({
      ...this.form.getRawValue(), id: this.editing()?.id,
      ...(img === 'removed' ? { remove_photo: true } : img ? { photo: img.data } : {}),
    }), () => { this.formOpen.set(false); this.ui.toast('Organiser saved'); });
  }

  move(i: number, by: -1 | 1): void {
    const ids = this.list().map((o) => o.id);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    this.run(this.api.reorderOrganisers(ids));
  }

  async remove(o: Organiser): Promise<void> {
    if (await this.ui.confirm(`Delete ${o.name}?`, 'They are removed from the dashboard and the auction presentation.', 'Delete', true)) {
      this.run(this.api.deleteOrganiser(o.id), () => this.ui.toast('Organiser deleted', 'info'));
    }
  }

  protected run(call: Observable<ApiResult<Organiser[]>>, done?: () => void): void {
    this.busy.set(true);
    call.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (r) => { this.list.set(r.data ?? []); done?.(); },
      error: (e) => { this.list.update((l) => l.map((o) => ({ ...o }))); this.ui.error('Could not save', this.ui.apiMessage(e)); },
    });
  }
}

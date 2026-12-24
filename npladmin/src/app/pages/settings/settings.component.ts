import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { Settings } from '../../core/models/models';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { BrandingSettingsComponent } from './branding-settings.component';
import { OrganiserManagementComponent } from './organiser-management.component';
import { RegistrationControlComponent } from './registration-control.component';

/** Organiser: branding, the organising committee, and league rules that used to be hard-coded (purse, bid step, squad size, registration). */
@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [ReactiveFormsModule, BrandingSettingsComponent, OrganiserManagementComponent, RegistrationControlComponent],
  template: `
    <div class="page-head"><div><h1>Settings</h1><p>Branding, the organising committee and the league rules.</p></div></div>

    <app-registration-control class="d-block mb-4" [settings]="saved()" (changed)="registrationChanged($event)" />
    <app-branding-settings class="d-block mb-4" />
    <app-organiser-management class="d-block mb-4" />

    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <div class="row g-4">
        <div class="col-lg-6">
          <section class="panel h-100">
            <div class="panel-head"><h2>Registration rules</h2></div>
            <div class="panel-body row g-3">
              <div class="col-12"><label class="form-label" for="s-closes">Close automatically at (Indian time)</label><input id="s-closes" type="datetime-local" class="form-control" formControlName="registration_closes_at">
                <div class="form-text">Nobody can register from this moment on. To open again, choose a later time or clear it.</div></div>
              <div class="col-6"><label class="form-label" for="s-min">Minimum age</label><input id="s-min" type="number" class="form-control" formControlName="min_age"></div>
              <div class="col-6"><label class="form-label" for="s-max">Maximum age</label><input id="s-max" type="number" class="form-control" formControlName="max_age"></div>
              <div class="col-6"><label class="form-label" for="s-photo">Max photo size (MB)</label><input id="s-photo" type="number" class="form-control" formControlName="max_photo_mb"></div>
              <div class="col-6"><label class="form-label" for="s-year">Season year</label><input id="s-year" type="number" class="form-control" formControlName="season_year">
                <div class="form-text">Used in new Player IDs (NPL{{ form.controls.season_year.value % 100 }}-0001).</div></div>
            </div>
          </section>
        </div>
        <div class="col-lg-6">
          <section class="panel h-100">
            <div class="panel-head"><h2>Auction &amp; squads</h2></div>
            <div class="panel-body row g-3">
              <div class="col-6"><label class="form-label" for="s-purse">Team purse (points)</label><input id="s-purse" type="number" class="form-control" formControlName="team_purse">
                <div class="form-text">Applied when you use "Set purse" on a team.</div></div>
              <div class="col-6"><label class="form-label" for="s-inc">Bid increment</label><input id="s-inc" type="number" class="form-control" formControlName="bid_increment"></div>
              <div class="col-6"><label class="form-label" for="s-base">Default base price</label><input id="s-base" type="number" class="form-control" formControlName="default_base_price">
                <div class="form-text">For new registrations.</div></div>
              <div class="col-3"><label class="form-label" for="s-smin">Squad min</label><input id="s-smin" type="number" class="form-control" formControlName="squad_min"></div>
              <div class="col-3"><label class="form-label" for="s-smax">Squad max</label><input id="s-smax" type="number" class="form-control" formControlName="squad_max"></div>
            </div>
          </section>
        </div>
      </div>
      @if (form.invalid && form.touched) { <div class="alert alert-danger mt-3 mb-0">All values must be whole numbers of 0 or more, and minimums cannot exceed maximums.</div> }
      <div class="d-flex justify-content-end gap-2 mt-4">
        <button type="button" class="btn btn-outline-secondary" (click)="load()" [disabled]="saving()">Discard changes</button>
        <button type="submit" class="btn btn-primary" [disabled]="saving() || !form.dirty">@if (saving()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> } Save settings</button>
      </div>
    </form>
  `,
})
export class SettingsComponent {
  private readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);
  protected readonly saving = signal(false);
  /** Settings as stored on the server. */
  protected readonly saved = signal<Settings | null>(null);
  private readonly n = [Validators.required, Validators.min(0), Validators.pattern(/^\d+$/)];
  protected readonly form = inject(NonNullableFormBuilder).group({
    registration_closes_at: [''], min_age: [15, this.n], max_age: [60, this.n], max_photo_mb: [5, [...this.n, Validators.min(1)]],
    season_year: [2027, this.n], team_purse: [5000, this.n], bid_increment: [100, [...this.n, Validators.min(1)]],
    default_base_price: [50, this.n], squad_min: [11, this.n], squad_max: [15, [...this.n, Validators.min(1)]],
  });

  constructor() { this.load(); }

  load(): void {
    this.api.settings().subscribe({
      next: (s) => {
        this.saved.set(s);
        const v: Record<string, number | string> = {};
        Object.keys(this.form.controls).forEach((k) => { if (s[k] !== undefined) v[k] = k === 'registration_closes_at' ? s[k] : Number(s[k]); });
        this.form.reset({ ...this.form.getRawValue(), ...v });
      },
      error: (e) => this.ui.error('Could not load settings', this.ui.apiMessage(e)),
    });
  }

  /** Registration was stopped or started: keep other unsaved edits, but follow a cleared closing time. */
  registrationChanged(s: Settings): void {
    const before = this.saved()?.['registration_closes_at'] ?? '', after = s['registration_closes_at'] ?? '';
    this.saved.set(s);
    if (before !== after) this.form.controls.registration_closes_at.reset(String(after));
  }

  save(): void {
    const v = this.form.getRawValue();
    if (this.form.invalid || v.min_age > v.max_age || v.squad_min > v.squad_max) { this.form.markAllAsTouched(); this.ui.error('Check the values', 'Minimums cannot exceed maximums.'); return; }
    this.saving.set(true);
    this.api.updateSettings(v).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (r) => { if (r.data) this.saved.set(r.data); this.ui.toast('Settings saved'); this.form.markAsPristine(); },
      error: (e) => this.ui.error('Could not save settings', this.ui.apiMessage(e)),
    });
  }
}

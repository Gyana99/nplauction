import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { BRAND_DEFAULTS } from '../../core/config/brand-defaults';
import { BrandingService, BrandingUpdate } from '../../core/services/branding.service';
import { UiService } from '../../core/services/ui.service';
import { ImageChange, ImagePickerComponent } from '../../shared/image-picker.component';

/** Organiser: tournament name, tagline, logo and favicon used by the website, this admin portal and the presentation. */
@Component({
  selector: 'app-branding-settings',
  standalone: true,
  imports: [FormsModule, ImagePickerComponent],
  template: `
    <section class="panel" aria-labelledby="brandingTitle">
      <div class="panel-head"><h2 id="brandingTitle">Branding settings</h2></div>
      <form class="panel-body row g-4" (ngSubmit)="save()">
        <div class="col-lg-6">
          <label class="form-label" for="b-name">Brand / tournament name</label>
          <input id="b-name" name="name" class="form-control" maxlength="100" [ngModel]="name()" (ngModelChange)="name.set($event)" [placeholder]="defaults.brand">
          <div class="form-text mb-3">Leave empty to use the built-in name ({{ defaults.brand }} – {{ defaults.name }}).</div>
          <label class="form-label" for="b-tag">Tournament tagline</label>
          <input id="b-tag" name="tagline" class="form-control" maxlength="200" [ngModel]="tagline()" (ngModelChange)="tagline.set($event)">
          <div class="row g-3 mt-1">
            <div class="col-sm-6"><span class="form-label d-block">Brand logo</span>
              <app-image-picker label="Brand logo" [types]="['png', 'jpg', 'svg', 'webp']" [current]="savedLogo()" [placeholder]="defaults.logo" [(change)]="logo" /></div>
            <div class="col-sm-6"><span class="form-label d-block">Favicon</span>
              <app-image-picker label="Favicon" [types]="['png', 'ico', 'svg', 'jpg', 'webp']" [current]="savedFavicon()" [placeholder]="previewLogo()" [(change)]="favicon" />
              <div class="form-text">Without a favicon the logo is used.</div></div>
          </div>
        </div>
        <div class="col-lg-6">
          <span class="form-label d-block">Logo preview</span>
          <div class="brand-preview dark"><img [src]="previewLogo()" alt=""><span class="min-w-0"><strong>{{ name() || defaults.brand }}</strong><small>{{ tagline() || (name() ? '' : defaults.name) }}</small></span></div>
          <div class="brand-preview light"><img [src]="previewLogo()" alt=""><span class="min-w-0"><strong>{{ name() || defaults.brand }}</strong><small>{{ tagline() || (name() ? '' : defaults.name) }}</small></span></div>
        </div>
        <div class="col-12 d-flex justify-content-end gap-2">
          <button type="button" class="btn btn-outline-secondary" (click)="reset()" [disabled]="!dirty() || saving()">Discard changes</button>
          <button type="submit" class="btn btn-primary" [disabled]="!dirty() || saving()">
            @if (saving()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> } {{ customised() ? 'Update branding' : 'Save branding' }}
          </button>
        </div>
      </form>
    </section>
  `,
  styles: [`
    .brand-preview { display: flex; align-items: center; gap: 1rem; padding: 1rem 1.25rem; border: 1px solid var(--bs-border-color); border-radius: .75rem; margin-bottom: .75rem; }
    .brand-preview img { flex: none; width: 96px; height: 72px; object-fit: contain; }
    .brand-preview strong { display: block; font: 800 1.6rem/1.1 'Barlow Condensed', sans-serif; overflow-wrap: anywhere; }
    .brand-preview small { overflow-wrap: anywhere; }
    .dark { background: #0b1b36; color: #fff; } .dark small { color: #a9b8d0; }
    .light { background: #fff; color: #142033; } .light small { color: #5b6b82; }
  `],
})
export class BrandingSettingsComponent {
  private readonly branding = inject(BrandingService);
  private readonly ui = inject(UiService);
  protected readonly defaults = BRAND_DEFAULTS;

  protected readonly name = signal(this.branding.data().name ?? '');
  protected readonly tagline = signal(this.branding.data().tagline ?? '');
  protected readonly logo = signal<ImageChange>(null);
  protected readonly favicon = signal<ImageChange>(null);
  protected readonly saving = signal(false);

  protected readonly savedLogo = computed(() => this.branding.url(this.branding.data().logo));
  protected readonly savedFavicon = computed(() => this.branding.url(this.branding.data().favicon));
  protected readonly customised = computed(() => Object.values(this.branding.data()).some(Boolean));
  protected readonly previewLogo = computed(() => {
    const c = this.logo();
    return (c === 'removed' ? null : c ? c.data : this.savedLogo()) ?? BRAND_DEFAULTS.logo;
  });
  protected readonly dirty = computed(() => this.name() !== (this.branding.data().name ?? '') || this.tagline() !== (this.branding.data().tagline ?? '')
    || this.logo() !== null || this.favicon() !== null);

  reset(): void {
    this.name.set(this.branding.data().name ?? '');
    this.tagline.set(this.branding.data().tagline ?? '');
    this.logo.set(null);
    this.favicon.set(null);
  }

  save(): void {
    if (!this.dirty() || this.saving()) return;
    const body: BrandingUpdate = { name: this.name(), tagline: this.tagline() };
    const logo = this.logo(), favicon = this.favicon();
    if (logo === 'removed') body.remove_logo = true; else if (logo) body.logo = logo.data;
    if (favicon === 'removed') body.remove_favicon = true; else if (favicon) body.favicon = favicon.data;
    this.saving.set(true);
    this.branding.save(body).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.reset(); this.ui.toast('Branding saved'); },
      error: (e) => this.ui.error('Could not save the branding', this.ui.apiMessage(e)),
    });
  }
}

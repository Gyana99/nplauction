import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SiteHeaderComponent } from './layout/site-header.component';
import { SiteFooterComponent } from './layout/site-footer.component';
import { ToastStackComponent } from './layout/toast-stack.component';
import { BrandingService } from './core/services/branding.service';
import { RegistrationStatusService } from './core/services/registration-status.service';
import { ThemeService } from './core/services/theme.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, SiteHeaderComponent, SiteFooterComponent, ToastStackComponent],
  template: `
    <a class="skip-link" href="#main">Skip to content</a>
    <app-site-header />
    <main id="main" tabindex="-1"><router-outlet /></main>
    <app-site-footer />
    <app-toast-stack />
  `,
})
export class AppComponent {
  constructor() {
    inject(ThemeService); // applies the saved theme on start
    inject(BrandingService).start(); // name, logo and favicon from the admin's Branding settings
    inject(RegistrationStatusService).start();
  }
}

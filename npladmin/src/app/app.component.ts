import { Component, inject } from '@angular/core';
import { BrandingService } from './core/services/branding.service';
import { UiService } from './core/services/ui.service';

@Component({
  selector: 'app-root',
  template: '<router-outlet />',
})
export class AppComponent {
  constructor() {
    inject(UiService); // applies the saved light/dark theme
    inject(BrandingService).start();
  }
}

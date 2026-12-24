import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BrandingService } from '../../core/services/branding.service';

/** Navy header band used at the top of every inner page. */
@Component({
  selector: 'app-page-header',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="page-header">
      <div class="container position-relative" style="z-index:1">
        <nav aria-label="breadcrumb">
          <ol class="breadcrumb">
            <li class="breadcrumb-item"><a routerLink="/">Home</a></li>
            @if (parent(); as p) { <li class="breadcrumb-item"><a [routerLink]="p.path">{{ p.label }}</a></li> }
            <li class="breadcrumb-item active" aria-current="page">{{ crumb() || title() }}</li>
          </ol>
        </nav>
        <span class="eyebrow">{{ eyebrow() || branding.site().brand }}</span>
        <h1>{{ title() }}</h1>
        @if (subtitle()) { <p>{{ subtitle() }}</p> }
        <ng-content />
      </div>
    </section>
  `,
})
export class PageHeaderComponent {
  protected readonly branding = inject(BrandingService);
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly eyebrow = input<string | null | undefined>(); // the brand name when empty
  readonly crumb = input<string>('');
  readonly parent = input<{ label: string; path: string } | null>(null);
}

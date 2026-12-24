import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BrandingService } from '../core/services/branding.service';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-site-footer',
  standalone: true,
  imports: [RouterLink],
  template: `
    <footer class="site-footer">
      <div class="container">
        <div class="row g-4">
          <div class="col-lg-5">
            <div class="d-flex align-items-center gap-3 mb-3">
              <img [src]="brand.logoSmall()" alt="" width="64" height="61" style="object-fit: contain">
              <div>
                <div class="footer-brand">{{ brand.site().brand }}</div>
                <div class="small text-white-50">{{ brand.subtitle() || brand.site().name }} · {{ brand.site().season }}</div>
              </div>
            </div>
            <p class="small text-white-50 mb-0">{{ brand.site().intro }}</p>
          </div>
          <div class="col-6 col-lg-2 offset-lg-1">
            <h2 class="footer-title">League</h2>
            <ul class="list-unstyled">
              <li><a routerLink="/about">About League</a></li>
              <li><a routerLink="/teams">Teams</a></li>
              <li><a routerLink="/auction">Auction</a></li>
              <li><a routerLink="/fixtures">Fixtures</a></li>
              <li><a routerLink="/live">Live scores</a></li>
              <li><a routerLink="/live" [queryParams]="{ tab: 'results' }">Results</a></li>
              <li><a routerLink="/live" [queryParams]="{ tab: 'points-table' }">Points table</a></li>
            </ul>
          </div>
          <div class="col-6 col-lg-2">
            <h2 class="footer-title">Players</h2>
            <ul class="list-unstyled">
              <li><a routerLink="/register">Player Registration</a></li>
              <li><a routerLink="/players">All Players</a></li>
              <li><a routerLink="/login">Player Login</a></li>
              <li><a routerLink="/contact">Contact</a></li>
            </ul>
          </div>
          <div class="col-lg-2">
            <h2 class="footer-title">Officials</h2>
            <a class="btn btn-outline-light btn-sm btn-icon" [href]="adminUrl">
              <i class="bi bi-shield-lock" aria-hidden="true"></i> Admin / Team login
            </a>
          </div>
        </div>
        <hr class="border-secondary-subtle opacity-25 my-4">
        <div class="d-flex flex-column flex-md-row justify-content-between gap-2 small text-white-50">
          <span>© {{ brand.site().year }} {{ brand.site().name }}. All rights reserved.</span>
          <span>Built for the players of {{ brand.site().shortName }}.</span>
        </div>
      </div>
    </footer>
  `,
  styles: [`
    .site-footer { background: var(--npl-navy-950); color: #fff; padding: 3.5rem 0 2rem; border-top: 4px solid var(--npl-green); }
    .footer-brand { font-family: 'Barlow Condensed', sans-serif; font-weight: 800; font-size: 1.5rem; letter-spacing: .04em; }
    .footer-title { font-size: 1rem; letter-spacing: .12em; color: var(--npl-orange); margin-bottom: 1rem; }
    li { margin-bottom: .5rem; }
    a:not(.btn) { color: #c9d4e5; text-decoration: none; font-size: .925rem; }
    a:not(.btn):hover { color: #fff; text-decoration: underline; }
  `],
})
export class SiteFooterComponent {
  protected readonly brand = inject(BrandingService);
  protected readonly adminUrl = environment.adminUrl;
}

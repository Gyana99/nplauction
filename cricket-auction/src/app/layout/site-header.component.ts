import { Component, HostListener, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { BrandingService } from '../core/services/branding.service';
import { RegistrationStatusService } from '../core/services/registration-status.service';
import { ThemeService } from '../core/services/theme.service';
import { PlayerAuthService } from '../core/services/player-auth.service';

interface NavItem { label: string; path: string; exact?: boolean; }

@Component({
  selector: 'app-site-header',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './site-header.component.html',
  styleUrl: './site-header.component.scss',
})
export class SiteHeaderComponent {
  protected readonly brand = inject(BrandingService);
  protected readonly theme = inject(ThemeService);
  protected readonly playerAuth = inject(PlayerAuthService);
  protected readonly registration = inject(RegistrationStatusService);
  protected readonly menuOpen = signal(false);
  protected readonly scrolled = signal(false);

  protected readonly nav: NavItem[] = [
    { label: 'Home', path: '/', exact: true },
    { label: 'About League', path: '/about' },
    { label: 'All Players', path: '/players' },
    { label: 'Teams', path: '/teams' },
    { label: 'Auction', path: '/auction' },
    { label: 'Fixtures', path: '/fixtures' },
    { label: 'Live', path: '/live' },
  ];

  constructor() {
    inject(Router).events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.menuOpen.set(false));
  }

  @HostListener('window:scroll')
  onScroll(): void {
    this.scrolled.set(window.scrollY > 8);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.menuOpen.set(false);
  }
}

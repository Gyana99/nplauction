import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { AuthService, ROLE_LABEL, StaffRole } from '../services/auth.service';
import { BrandingService } from '../core/services/branding.service';
import { UiService } from '../core/services/ui.service';

interface NavItem { label: string; path: string; icon: string; roles?: StaffRole[]; }
interface NavGroup { title: string; items: NavItem[]; }

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent {
  protected readonly auth = inject(AuthService);
  protected readonly ui = inject(UiService);
  protected readonly branding = inject(BrandingService);
  protected readonly open = signal(false);

  private readonly groups: NavGroup[] = [
    { title: 'Overview', items: [
      { label: 'Dashboard', path: '/dashboard', icon: 'bi-speedometer2' },
      { label: 'Players', path: '/players', icon: 'bi-people' },
    ] },
    { title: 'Pre-Auction Management', items: [
      { label: 'Player Categories', path: '/pre-auction/categories', icon: 'bi-tags', roles: ['1', '4'] },
      { label: 'Player Categorisation', path: '/pre-auction/categorisation', icon: 'bi-person-check', roles: ['1', '4'] },
      { label: 'Auction Player Pool', path: '/pre-auction/pool', icon: 'bi-collection', roles: ['1', '4'] },
    ] },
    { title: 'Auction', items: [
      { label: 'Auction', path: '/auction', icon: 'bi-hammer', roles: ['1', '4'] },
      { label: 'Teams & purses', path: '/teams', icon: 'bi-shield', roles: ['1'] },
    ] },
    { title: 'Matches & scoring', items: [
      { label: 'Matches', path: '/matches', icon: 'bi-broadcast' },
      { label: 'Fixtures', path: '/fixtures', icon: 'bi-calendar-event', roles: ['1', '5'] },
      { label: 'Tournaments', path: '/tournaments', icon: 'bi-trophy' },
      { label: 'Points table', path: '/points-table', icon: 'bi-table' },
      { label: 'Stats & reports', path: '/stats', icon: 'bi-bar-chart' },
      { label: 'Scoring rules', path: '/rules', icon: 'bi-journal-text', roles: ['1', '3', '5'] },
    ] },
    { title: 'Organiser', items: [
      { label: 'Staff & roles', path: '/staff', icon: 'bi-person-badge', roles: ['1'] },
      { label: 'Settings', path: '/settings', icon: 'bi-sliders', roles: ['1'] },
    ] },
    { title: 'My team', items: [
      { label: 'Squad & points', path: '/my-team', icon: 'bi-shield-check', roles: ['2'] },
      { label: 'Playing XI', path: '/playing-xi', icon: 'bi-list-ol', roles: ['2'] },
    ] },
  ];

  protected readonly nav = computed(() => {
    const role = this.auth.role();
    return this.groups
      .map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || (role && i.roles.includes(role))) }))
      .filter((g) => g.items.length);
  });
  protected readonly roleLabel = computed(() => (this.auth.role() ? ROLE_LABEL[this.auth.role() as StaffRole] : ''));
  protected readonly initials = computed(() => (this.auth.user()?.userId ?? '?').slice(0, 2).toUpperCase());

  constructor() {
    inject(Router).events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe(() => this.open.set(false));
  }
}

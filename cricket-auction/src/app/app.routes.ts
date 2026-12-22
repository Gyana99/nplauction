import { Routes } from '@angular/router';
import { playerGuard } from './core/auth/player-auth';
import { SITE } from './core/config/site-content';

const title = (page: string) => `${page} | ${SITE.brand}`;

export const routes: Routes = [
  { path: '', title: `${SITE.brand} – ${SITE.name}`, loadComponent: () => import('./pages/home/home.component').then((m) => m.HomeComponent) },
  { path: 'about', title: title('About League'), loadComponent: () => import('./pages/about/about.component').then((m) => m.AboutComponent) },
  { path: 'register', title: title('Player Registration'), loadComponent: () => import('./pages/register/register.component').then((m) => m.RegisterComponent) },
  { path: 'players', title: title('All Players'), loadComponent: () => import('./pages/players/players.component').then((m) => m.PlayersComponent) },
  { path: 'players/:id', title: title('Player Profile'), loadComponent: () => import('./pages/player-detail/player-detail.component').then((m) => m.PlayerDetailComponent) },
  { path: 'teams', title: title('Teams'), loadComponent: () => import('./pages/teams/teams.component').then((m) => m.TeamsComponent) },
  { path: 'auction', title: title('Auction'), loadComponent: () => import('./pages/auction/auction.component').then((m) => m.AuctionComponent) },
  { path: 'fixtures', title: title('Fixtures'), loadComponent: () => import('./pages/fixtures/fixtures.component').then((m) => m.FixturesComponent) },
  // Results now live in a tab on the Live page; keep old links working.
  { path: 'results', redirectTo: () => '/live?tab=results' },
  { path: 'live', title: title('Match centre'), loadComponent: () => import('./pages/live/live.component').then((m) => m.LiveComponent) },
  { path: 'live/:id', title: title('Scorecard'), loadComponent: () => import('./pages/live-match/live-match.component').then((m) => m.LiveMatchComponent) },
  // The points table now lives in a tab on the Live page; keep old links working.
  { path: 'points-table', redirectTo: () => '/live?tab=points-table' },
  { path: 'contact', title: title('Contact'), loadComponent: () => import('./pages/contact/contact.component').then((m) => m.ContactComponent) },
  { path: 'my-registration', title: title('My Registration'), canActivate: [playerGuard], loadComponent: () => import('./pages/my-registration/my-registration.component').then((m) => m.MyRegistrationComponent) },
  { path: 'login', title: title('Login'), loadComponent: () => import('./pages/login/login.component').then((m) => m.LoginComponent) },
  { path: '**', title: title('Page not found'), loadComponent: () => import('./pages/not-found/not-found.component').then((m) => m.NotFoundComponent) },
];

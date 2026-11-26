import { Routes } from '@angular/router';
import { playerGuard } from './core/auth/player-auth';

const title = (page: string) => `${page} | NPL 2026`;

export const routes: Routes = [
  { path: '', title: 'NPL 2026 – Narendrapur Prativa League', loadComponent: () => import('./pages/home/home.component').then((m) => m.HomeComponent) },
  { path: 'about', title: title('About League'), loadComponent: () => import('./pages/about/about.component').then((m) => m.AboutComponent) },
  { path: 'register', title: title('Player Registration'), loadComponent: () => import('./pages/register/register.component').then((m) => m.RegisterComponent) },
  { path: 'players', title: title('Registered Players'), loadComponent: () => import('./pages/players/players.component').then((m) => m.PlayersComponent) },
  { path: 'players/:id', title: title('Player Profile'), loadComponent: () => import('./pages/player-detail/player-detail.component').then((m) => m.PlayerDetailComponent) },
  { path: 'teams', title: title('Teams'), loadComponent: () => import('./pages/teams/teams.component').then((m) => m.TeamsComponent) },
  { path: 'auction', title: title('Auction'), loadComponent: () => import('./pages/auction/auction.component').then((m) => m.AuctionComponent) },
  { path: 'fixtures', title: title('Fixtures'), loadComponent: () => import('./pages/fixtures/fixtures.component').then((m) => m.FixturesComponent) },
  { path: 'results', title: title('Results'), loadComponent: () => import('./pages/results/results.component').then((m) => m.ResultsComponent) },
  { path: 'contact', title: title('Contact'), loadComponent: () => import('./pages/contact/contact.component').then((m) => m.ContactComponent) },
  { path: 'my-registration', title: title('My Registration'), canActivate: [playerGuard], loadComponent: () => import('./pages/my-registration/my-registration.component').then((m) => m.MyRegistrationComponent) },
  { path: 'login', title: title('Login'), loadComponent: () => import('./pages/login/login.component').then((m) => m.LoginComponent) },
  { path: '**', title: title('Page not found'), loadComponent: () => import('./pages/not-found/not-found.component').then((m) => m.NotFoundComponent) },
];

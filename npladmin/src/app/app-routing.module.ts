import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AuthGuard, LoginPageGuard } from './guards/auth.guard';
import { ShellComponent } from './layout/shell.component';

const t = (page: string) => `${page} | NPL Admin`;

/**
 * Admin routes. data.roles limits a page to organisers ('1') or team owners ('2');
 * the API enforces the same rules from the JWT.
 * Old URLs from the previous admin app redirect to their new pages.
 */
const routes: Routes = [
  { path: 'login', title: t('Sign in'), canActivate: [LoginPageGuard], loadComponent: () => import('./pages/login/login.component').then((m) => m.LoginComponent) },
  {
    path: '',
    component: ShellComponent,
    canActivate: [AuthGuard],
    canActivateChild: [AuthGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: t('Dashboard'), loadComponent: () => import('./pages/dashboard/dashboard.component').then((m) => m.DashboardComponent) },
      { path: 'players', title: t('Players'), loadComponent: () => import('./pages/players/players.component').then((m) => m.PlayersComponent) },

      { path: 'auction', title: t('Auction'), data: { roles: ['1'] }, loadComponent: () => import('./pages/auction/auction.component').then((m) => m.AuctionComponent) },
      { path: 'teams', title: t('Teams'), data: { roles: ['1'] }, loadComponent: () => import('./pages/teams/teams.component').then((m) => m.TeamsComponent) },
      { path: 'fixtures', title: t('Fixtures'), data: { roles: ['1'] }, loadComponent: () => import('./pages/fixtures/fixtures.component').then((m) => m.FixturesComponent) },
      { path: 'settings', title: t('Settings'), data: { roles: ['1'] }, loadComponent: () => import('./pages/settings/settings.component').then((m) => m.SettingsComponent) },

      { path: 'my-team', title: t('My team'), data: { roles: ['2'] }, loadComponent: () => import('./pages/my-team/my-team.component').then((m) => m.MyTeamComponent) },
      { path: 'playing-xi', title: t('Playing XI'), data: { roles: ['2'] }, loadComponent: () => import('./pages/playing-xi/playing-xi.component').then((m) => m.PlayingXiComponent) },

      // Old URLs
      { path: 'acce-players', redirectTo: 'players?tab=pool' },
      { path: 'sold-player', redirectTo: 'players?tab=sold' },
      { path: 'unsold-player', redirectTo: 'players?tab=unsold' },
      { path: 'select-player', redirectTo: 'auction' },
      { path: 'give-points', redirectTo: 'teams' },
      { path: 'mypoint', redirectTo: 'my-team' },
      { path: 'myteam', redirectTo: 'my-team' },
      { path: 'make11', redirectTo: 'playing-xi' },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { bindToComponentInputs: true, scrollPositionRestoration: 'top' })],
  exports: [RouterModule],
})
export class AppRoutingModule {}

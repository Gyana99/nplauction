import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AuthGuard, LoginPageGuard } from './guards/auth.guard';
import { ShellComponent } from './layout/shell.component';

/**
 * Admin routes. Titles get the brand name from BrandTitleStrategy. data.roles limits a page to staff roles (0 viewer, 1 organiser, 2 team owner,
 * 3 scorer, 4 auction manager, 5 tournament manager);
 * the API enforces the same rules from the JWT.
 * Old URLs from the previous admin app redirect to their new pages.
 */
const routes: Routes = [
  // Read-only audience screen for projector / TV (public data only, no login, no admin layout).
  { path: 'auction/display', title: 'Live Auction', loadComponent: () => import('./pages/auction-display/auction-display.component').then((m) => m.AuctionDisplayComponent) },
  { path: 'auction/presentation', title: 'Auction Presentation', loadComponent: () => import('./pages/auction-presentation/auction-presentation.component').then((m) => m.AuctionPresentationComponent) },
  { path: 'login', title: 'Sign in', canActivate: [LoginPageGuard], loadComponent: () => import('./pages/login/login.component').then((m) => m.LoginComponent) },
  {
    path: '',
    component: ShellComponent,
    canActivate: [AuthGuard],
    canActivateChild: [AuthGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Dashboard', loadComponent: () => import('./pages/dashboard/dashboard.component').then((m) => m.DashboardComponent) },
      { path: 'players', title: 'Players', loadComponent: () => import('./pages/players/players.component').then((m) => m.PlayersComponent) },

      { path: 'auction', title: 'Auction', data: { roles: ['1', '4'] }, loadComponent: () => import('./pages/auction/auction.component').then((m) => m.AuctionComponent) },
      { path: 'pre-auction', pathMatch: 'full', redirectTo: 'pre-auction/categories' },
      { path: 'pre-auction/categories', title: 'Player categories', data: { roles: ['1', '4'] }, loadComponent: () => import('./pages/pre-auction/categories.component').then((m) => m.PlayerCategoriesComponent) },
      { path: 'pre-auction/categorisation', title: 'Player categorisation', data: { roles: ['1', '4'] }, loadComponent: () => import('./pages/pre-auction/categorisation.component').then((m) => m.PlayerCategorisationComponent) },
      { path: 'pre-auction/pool', title: 'Auction player pool', data: { roles: ['1', '4'] }, loadComponent: () => import('./pages/pre-auction/player-pool.component').then((m) => m.PlayerPoolComponent) },
      { path: 'teams', title: 'Teams', data: { roles: ['1'] }, loadComponent: () => import('./pages/teams/teams.component').then((m) => m.TeamsComponent) },
      { path: 'fixtures', title: 'Fixtures', data: { roles: ['1', '5'] }, loadComponent: () => import('./pages/fixtures/fixtures.component').then((m) => m.FixturesComponent) },
      { path: 'staff', title: 'Staff & roles', data: { roles: ['1'] }, loadComponent: () => import('./pages/staff/staff.component').then((m) => m.StaffComponent) },
      { path: 'settings', title: 'Settings', data: { roles: ['1'] }, loadComponent: () => import('./pages/settings/settings.component').then((m) => m.SettingsComponent) },

      { path: 'my-team', title: 'My team', data: { roles: ['2'] }, loadComponent: () => import('./pages/my-team/my-team.component').then((m) => m.MyTeamComponent) },
      { path: 'playing-xi', title: 'Playing XI', data: { roles: ['2'] }, loadComponent: () => import('./pages/playing-xi/playing-xi.component').then((m) => m.PlayingXiComponent) },

      // Tournaments, live scoring and statistics (Run Count integration)
      { path: 'tournaments', title: 'Tournaments', loadComponent: () => import('./pages/tournaments/tournaments.component').then((m) => m.TournamentsComponent) },
      { path: 'matches', title: 'Matches', loadComponent: () => import('./pages/matches/matches.component').then((m) => m.MatchesComponent) },
      { path: 'matches/new', title: 'Start match', data: { roles: ['1', '3', '5'] }, loadComponent: () => import('./pages/match-setup/match-setup.component').then((m) => m.MatchSetupComponent) },
      { path: 'matches/:id/score', title: 'Live scoring', data: { roles: ['1', '3', '5'] }, loadComponent: () => import('./pages/score/score.component').then((m) => m.ScoreComponent) },
      { path: 'matches/:id', title: 'Scorecard', loadComponent: () => import('./pages/live-match/live-match.component').then((m) => m.LiveMatchComponent) },
      { path: 'points-table', title: 'Points table', loadComponent: () => import('./pages/points-table/points-table.component').then((m) => m.PointsTableComponent) },
      { path: 'stats', title: 'Statistics', loadComponent: () => import('./pages/stats/stats.component').then((m) => m.StatsComponent) },
      { path: 'reports', redirectTo: 'stats' },
      { path: 'rules', title: 'Scoring rules', loadComponent: () => import('./pages/rules/rules.component').then((m) => m.RulesComponent) },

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

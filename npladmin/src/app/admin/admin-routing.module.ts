import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { LoginComponent } from './login/login.component';
import { DashboardComponent } from './dashboard/dashboard.component';
import { AdmindasbordComponent } from './admindasbord/admindasbord.component';
import { AuthGuard, LoginPageGuard } from '../guards/auth.guard';
import { AllPlayerComponent } from './all-player/all-player.component';
import { AcceptedplayerComponent } from './acceptedplayer/acceptedplayer.component';
import { TeamComponent } from './team/team.component';
import { PointComponent } from './point/point.component';
import { CurentauctionComponent } from './curentauction/curentauction.component';
import { MypointComponent } from './mypoint/mypoint.component';
import { MyteamComponent } from './myteam/myteam.component';
import { MakeplayingelevenComponent } from './makeplayingeleven/makeplayingeleven.component';
import { SoldplayerComponent } from './soldplayer/soldplayer.component';
import { UnsoldplayerComponent } from './unsoldplayer/unsoldplayer.component';


const routes: Routes = [
  // This matches /admin/login
  { path: '', pathMatch: 'full', component: LoginComponent, canActivate: [LoginPageGuard] },
  { path: 'login', component: LoginComponent, canActivate: [LoginPageGuard] },
  {
    path: '',
    component: DashboardComponent,
    canActivate: [AuthGuard],
    canActivateChild: [AuthGuard],
    children: [
      // Any staff member
      { path: 'dashboard', component: AdmindasbordComponent },
      { path: 'players', component: AllPlayerComponent },
      { path: 'acce-players', component: AcceptedplayerComponent },
      { path: 'sold-player', component: SoldplayerComponent },
      { path: 'unsold-player', component: UnsoldplayerComponent },
      // Organiser (rollid 1)
      { path: 'teams', component: TeamComponent, data: { roles: ['1'] } },
      { path: 'give-points', component: PointComponent, data: { roles: ['1'] } },
      { path: 'select-player', component: CurentauctionComponent, data: { roles: ['1'] } },
      // Team owner (rollid 2)
      { path: 'mypoint', component: MypointComponent, data: { roles: ['2'] } },
      { path: 'myteam', component: MyteamComponent, data: { roles: ['2'] } },
      { path: 'make11', component: MakeplayingelevenComponent, data: { roles: ['2'] } },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class AdminRoutingModule {}

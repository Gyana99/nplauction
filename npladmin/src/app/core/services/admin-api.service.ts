import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from 'src/environments/environment';
import { ApiResult, BidLog, Fixture, Player, Settings, Team } from '../models/models';

/**
 * Typed wrapper around the NPL API for the admin app.
 * The JWT is added by authInterceptor; the server derives the acting user from it.
 */
@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly http = inject(HttpClient);
  readonly api = environment.apiUrl;
  readonly img = {
    player: `${this.api}storage/uploads/playerimage/`,
    logo: `${this.api}storage/uploads/logo/`,
    owner: `${this.api}storage/uploads/owner/`,
  };

  private post<T = ApiResult>(path: string, body: unknown = {}): Observable<T> {
    return this.http.post<T>(`${this.api}${path}`, body);
  }

  // ---------- Auth ----------
  login(userid: string, password: string) { return this.post<any>('login', { userid, password }); }

  // ---------- Players ----------
  players(): Observable<Player[]> {
    return this.post<ApiResult<Player[]>>('allplyer').pipe(map((r) => r.data ?? []));
  }
  approve(id: number) { return this.post('accept', { id }); }
  reject(id: number, reason: string) { return this.post('reject', { id, reason }); }
  updatePlayer(body: Partial<Player> & { id: number; photo?: string | null }) { return this.post('updatePlayer', body); }
  deletePlayer(id: number) { return this.post('deletePlyer', { id }); }
  resetPlayerPassword(id: number, password: string) { return this.post('admin/player-reset-password', { id, password }); }

  // ---------- Teams ----------
  teams(): Observable<Team[]> {
    return this.post<ApiResult<Team[]>>('viewTeam').pipe(map((r) => r.data ?? []));
  }
  addTeam(body: Partial<Team>) { return this.post('addteam', body); }
  updateTeam(body: Partial<Team> & { id: number }) { return this.post('updateTeam', body); }
  resetPurse(id: number) { return this.post('giveAmount', { id }); }

  // ---------- Auction ----------
  sell(player_id: number, team_id: number, bid_amount: number) {
    return this.post<ApiResult<{ player_name: string; team_name: string; bid_amount: number; team_amount_left: number }>>('updateBiding', { player_id, team_id, bid_amount });
  }
  markUnsold(player_id: number) { return this.post('markUnsold', { player_id }); }
  undoSale(player_id: number) { return this.post('undoSale', { player_id }); }
  bidHistory(limit = 30): Observable<BidLog[]> {
    return this.post<ApiResult<BidLog[]>>('bidHistory', { limit }).pipe(map((r) => r.data ?? []));
  }

  // ---------- Fixtures ----------
  fixtures(): Observable<Fixture[]> {
    return this.http.get<ApiResult<Fixture[]>>(`${this.api}public/fixtures`).pipe(map((r) => r.data ?? []));
  }
  saveFixture(body: Partial<Fixture>) { return this.post<ApiResult<Fixture>>('saveFixture', body); }
  deleteFixture(id: number) { return this.post('deleteFixture', { id }); }

  // ---------- Settings ----------
  settings(): Observable<Settings> {
    return this.post<ApiResult<Settings>>('getSettings').pipe(map((r) => r.data ?? {}));
  }
  updateSettings(body: Record<string, number>) { return this.post<ApiResult<Settings>>('updateSettings', body); }

  // ---------- Team owner ----------
  myTeam() {
    return this.post<{ status: boolean; amount: number; spent: number; squad_max: number; squad_min: number;
      team: Team | null; total_players: Player[] }>('mypointandhistry');
  }
  assignRole(id: number, roll: string) { return this.post('assignRole', { id, roll }); }
  playingXi(): Observable<{ player_id: number; order_no: number }[]> {
    return this.post<ApiResult<{ player_id: number; order_no: number }[]>>('getPlayingXi').pipe(map((r) => r.data ?? []));
  }
  savePlayingXi(players: number[]) { return this.post('savePlayingXi', { players }); }
}

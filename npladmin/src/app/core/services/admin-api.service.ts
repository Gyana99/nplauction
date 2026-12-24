import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from 'src/environments/environment';
import { ApiResult, BidLog, Fixture, FixtureSetup, Organiser, Player, PlayerStats, Settings, StaffAccount, StandingRow, Team, TeamStats, Tournament } from '../models/models';
import { MatchListItem, MatchRecord, MatchState, MatchSummary } from '../../scoring/models';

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
    organiser: `${this.api}storage/uploads/organiser/`,
    presentation: `${this.api}storage/uploads/presentation/`,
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
  /** Audience display: what is on the block now. SOLD / UNSOLD are set by the server when recorded. */
  setAuctionLive(body: { phase: 'bidding' | 'idle'; player_id?: number; bid?: number; team_id?: number | null; paused?: boolean } | { pause_only: true; paused: boolean }
    | { session: 'not_started' | 'live' | 'completed' }) {
    return this.post<{ status: boolean; version: number }>('auction/live', body);
  }
  auctionLive() {
    return this.http.get<{ status: boolean; data: { phase: string; session?: 'not_started' | 'live' | 'completed'; paused: boolean; bid: number | null; player: { id: number; auctionCategory?: { name: string; color: string } | null } | null; team: { id: number } | null } }>(`${this.api}public/auction/live`).pipe(map((r) => r.data));
  }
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
  updateSettings(body: Record<string, number | string>) { return this.post<ApiResult<Settings>>('updateSettings', body); }

  // ---------- Organising committee (each change returns the new list) ----------
  organisers(): Observable<Organiser[]> {
    return this.http.get<ApiResult<Organiser[]>>(`${this.api}organisers`).pipe(map((r) => r.data ?? []));
  }
  saveOrganiser(body: object) { return this.post<ApiResult<Organiser[]>>('organisers/save', body); }
  setOrganiserStatus(id: number, change: { is_active?: boolean; show_in_presentation?: boolean }) { return this.post<ApiResult<Organiser[]>>('organisers/status', { id, ...change }); }
  reorderOrganisers(ids: number[]) { return this.post<ApiResult<Organiser[]>>('organisers/reorder', { ids }); }
  deleteOrganiser(id: number) { return this.post<ApiResult<Organiser[]>>('organisers/delete', { id }); }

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
  // ---------- Tournaments ----------
  tournaments(): Observable<Tournament[]> {
    return this.http.get<ApiResult<Tournament[]>>(`${this.api}tournaments`).pipe(map((r) => r.data ?? []));
  }
  saveTournament(body: Partial<Tournament>) { return this.post<ApiResult<Tournament>>('saveTournament', body); }

  // ---------- Live scoring ----------
  matches(filters: { tournament_id?: number | null; status?: 'live' | 'finished' | ''; mine?: boolean } = {}): Observable<MatchListItem[]> {
    return this.http.get<ApiResult<MatchListItem[]>>(`${this.api}scoring/matches`, { params: this.params(filters) }).pipe(map((r) => r.data ?? []));
  }
  match(id: string): Observable<MatchRecord> {
    return this.http.get<ApiResult<MatchRecord>>(`${this.api}scoring/matches/${encodeURIComponent(id)}`).pipe(map((r) => r.data as MatchRecord));
  }
  fixtureSetup(fixtureId: number): Observable<FixtureSetup> {
    return this.http.get<ApiResult<FixtureSetup>>(`${this.api}scoring/fixtures/${fixtureId}/setup`).pipe(map((r) => r.data as FixtureSetup));
  }
  createMatch(state: MatchState, summary: MatchSummary, link?: { fixture_id: number; team_ids: [number, number] }) {
    return this.post<ApiResult<{ id: string; version: number }>>('scoring/matches', { state, summary, ...(link ?? {}) });
  }
  saveMatch(id: string, version: number, state: MatchState, summary: MatchSummary) {
    return this.http.put<ApiResult<{ version: number; updatedAt: string }>>(`${this.api}scoring/matches/${encodeURIComponent(id)}`, { version, state, summary });
  }
  deleteMatch(id: string) { return this.http.delete<ApiResult>(`${this.api}scoring/matches/${encodeURIComponent(id)}`); }

  // ---------- Statistics ----------
  pointsTable(tournamentId?: number | null): Observable<{ tournament_id: number | null; data: StandingRow[] }> {
    return this.http.get<{ tournament_id: number | null; data: StandingRow[] }>(`${this.api}stats/points-table`, { params: this.params({ tournament_id: tournamentId }) });
  }
  playerStats(tournamentId?: number | null): Observable<PlayerStats[]> {
    return this.http.get<ApiResult<PlayerStats[]>>(`${this.api}stats/players`, { params: this.params({ tournament_id: tournamentId }) }).pipe(map((r) => r.data ?? []));
  }
  teamStats(tournamentId?: number | null): Observable<TeamStats[]> {
    return this.http.get<ApiResult<TeamStats[]>>(`${this.api}stats/teams`, { params: this.params({ tournament_id: tournamentId }) }).pipe(map((r) => r.data ?? []));
  }

  // ---------- Staff accounts ----------
  staff(): Observable<StaffAccount[]> {
    return this.post<ApiResult<StaffAccount[]>>('staff/list').pipe(map((r) => r.data ?? []));
  }
  scorers(): Observable<Pick<StaffAccount, 'id' | 'userId' | 'rollid'>[]> {
    return this.post<ApiResult<StaffAccount[]>>('staff/scorers').pipe(map((r) => r.data ?? []));
  }
  saveStaff(body: { id?: number; userId: string; password?: string; rollid: number; team_id?: number }) { return this.post('staff/save', body); }
  deleteStaff(id: number) { return this.post('staff/delete', { id }); }

  /** Query params without empty values. */
  private params(o: Record<string, unknown>): Record<string, string> {
    const p: Record<string, string> = {};
    for (const [k, v] of Object.entries(o)) {
      if (v === null || v === undefined || v === '' || v === false) continue;
      p[k] = v === true ? '1' : String(v);
    }
    return p;
  }
}

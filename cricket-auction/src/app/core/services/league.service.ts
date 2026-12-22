import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, shareReplay } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiList, CompletedMatch, Fixture, LiveMatch, LiveMatchDetail, PageMeta, ResultsFilter, PlayerRow, PublicPlayer, PublicTournament, StandingRow, Team } from '../models/models';

/**
 * Read-only league data for the public site, from the GET /public/* endpoints.
 * Those return approved players only and never include contact details.
 */
@Injectable({ providedIn: 'root' })
export class LeagueService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  readonly playerImageBase = `${this.api}storage/uploads/playerimage/`;
  readonly teamLogoBase = `${this.api}storage/uploads/logo/`;
  readonly ownerImageBase = `${this.api}storage/uploads/owner/`;

  private players$?: Observable<PublicPlayer[]>;
  private teams$?: Observable<Team[]>;
  private fixtures$?: Observable<Fixture[]>;

  /**
   * Approved players, newest first. Cached for the session.
   * The list is small enough to filter in the browser; /public/players also supports
   * search/type/age/page parameters if the pool grows.
   */
  approvedPlayers(): Observable<PublicPlayer[]> {
    this.players$ ??= this.http.get<ApiList<PlayerRow>>(`${this.api}public/players`, { params: { per_page: 500 } }).pipe(
      map((res) => (res.status ? res.data : []).map((p) => this.toPublic(p))),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.players$;
  }

  /** Drop the cached players and teams (the live auction sold someone: prices, teams and purses changed). */
  refreshAuctionData(): void {
    this.players$ = undefined;
    this.teams$ = undefined;
  }

  player(id: number): Observable<PublicPlayer | undefined> {
    return this.approvedPlayers().pipe(map((list) => list.find((p) => p.id === id)));
  }

  teams(): Observable<Team[]> {
    this.teams$ ??= this.http.get<ApiList<Team>>(`${this.api}public/teams`).pipe(
      map((res) => (res.status ? res.data : [])),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.teams$;
  }

  fixtures(): Observable<Fixture[]> {
    this.fixtures$ ??= this.http.get<ApiList<Fixture>>(`${this.api}public/fixtures`).pipe(
      map((res) => (res.status ? res.data : [])),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.fixtures$;
  }

  /** Live and finished scored matches (not cached: polled by the live pages). */
  liveMatches(status: '' | 'live' | 'finished' = ''): Observable<LiveMatch[]> {
    return this.http.get<ApiList<LiveMatch>>(`${this.api}public/live`, { params: status ? { status } : {} }).pipe(map((r) => (r.status ? r.data : [])));
  }

  liveMatch(id: string): Observable<LiveMatchDetail> {
    return this.http.get<{ data: LiveMatchDetail }>(`${this.api}public/live/${encodeURIComponent(id)}`).pipe(map((r) => r.data));
  }

  /** Completed match history, newest first, with best batsman / bowler (GET /public/results). */
  results(filter: ResultsFilter = {}): Observable<{ data: CompletedMatch[]; meta: PageMeta }> {
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(filter)) if (v !== null && v !== undefined && v !== '' && v !== 0) params[k] = String(v);
    return this.http.get<{ status: boolean; data: CompletedMatch[]; meta: PageMeta }>(`${this.api}public/results`, { params }).pipe(
      map((r) => ({ data: r.status ? r.data : [], meta: r.meta ?? { page: 1, perPage: 12, total: 0, lastPage: 1 } })),
    );
  }

  playerPhoto(file: string | null | undefined): string | null {
    return file ? this.playerImageBase + file : null;
  }

  tournaments(): Observable<PublicTournament[]> {
    return this.http.get<ApiList<PublicTournament>>(`${this.api}public/tournaments`).pipe(map((r) => (r.status ? r.data : [])));
  }

  pointsTable(tournamentId?: number): Observable<StandingRow[]> {
    const params: Record<string, string> = tournamentId ? { tournament_id: String(tournamentId) } : {};
    return this.http.get<ApiList<StandingRow>>(`${this.api}public/points-table`, { params }).pipe(map((r) => (r.status ? r.data : [])));
  }

  logoUrl(file: string | null): string | null {
    return file ? this.teamLogoBase + file : null;
  }

  teamLogo(team: Team): string | null {
    return team.logo ? this.teamLogoBase + team.logo : null;
  }

  private toPublic(p: PlayerRow): PublicPlayer {
    const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
    return {
      id: Number(p.id),
      registrationNo: p.registration_no ?? null,
      name: (p.name ?? '').trim() || 'Unnamed player',
      age: Number(p.age),
      photoUrl: p.photo ? this.playerImageBase + p.photo : null,
      type: p.type_of_player && p.type_of_player !== 'NA' ? p.type_of_player : 'Player',
      battingStyle: p.batting_style ?? null,
      bowlingStyle: p.bowling_style ?? null,
      previousTeam: p.previous_team ?? null,
      previousTournament: p.previous_tournament ?? null,
      matches: num(p.prev_matches),
      runs: num(p.prev_runs),
      wickets: num(p.prev_wickets),
      highestScore: p.highest_score ?? null,
      battingAvg: num(p.batting_avg),
      bestBowling: p.best_bowling ?? null,
      bowlingAvg: num(p.bowling_avg),
      location: [p.district, p.state].filter(Boolean).join(', ') || null,
      basePrice: Number(p.base_price) || 0,
      soldPrice: p.auction_status === 'sold' ? Number(p.occupied_price) || 0 : 0,
      teamId: p.auction_status === 'sold' ? Number(p.team) || 0 : 0,
    };
  }
}

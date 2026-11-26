import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, shareReplay } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiList, PlayerRow, PublicPlayer, Team } from '../models/models';

/**
 * Read-only league data for the public site.
 *
 * Today it reads the existing POST /allplyer and /viewTeam endpoints and keeps only approved
 * players and public fields. Phase 3 adds GET /public/players (server-side filters and paging,
 * no contact data); only this service changes when that lands.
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

  /** Approved players only, newest first. Cached for the session. */
  approvedPlayers(): Observable<PublicPlayer[]> {
    this.players$ ??= this.http.post<ApiList<PlayerRow>>(`${this.api}allplyer`, null).pipe(
      map((res) => (res.status ? res.data : []).filter((p) => Number(p.status) === 1).map((p) => this.toPublic(p))),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.players$;
  }

  player(id: number): Observable<PublicPlayer | undefined> {
    return this.approvedPlayers().pipe(map((list) => list.find((p) => p.id === id)));
  }

  teams(): Observable<Team[]> {
    this.teams$ ??= this.http.post<ApiList<Team>>(`${this.api}viewTeam`, null).pipe(
      map((res) => (res.status ? res.data : []).filter((t) => Number(t.status) === 1)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.teams$;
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
      matches: num(p.prev_matches),
      runs: num(p.prev_runs),
      wickets: num(p.prev_wickets),
      highestScore: p.highest_score ?? null,
      battingAvg: num(p.batting_avg),
      bestBowling: p.best_bowling ?? null,
      bowlingAvg: num(p.bowling_avg),
      location: [p.district, p.state].filter(Boolean).join(', ') || null,
      basePrice: Number(p.base_price) || 0,
      soldPrice: Number(p.occupied_price) || 0,
      teamId: Number(p.team) || 0,
    };
  }
}

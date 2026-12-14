import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, map, tap } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface PlayerSession {
  token: string;
  exp: number; // ms
  id: number;
  name: string;
  registrationNo: string;
}

/** The logged-in player's own registration (GET /player/me). */
export interface PlayerProfile {
  id: number;
  registration_no: string;
  name: string;
  age: number;
  dob: string | null;
  gender: string | null;
  mobile_no: string;
  whatsapp_no: string | null;
  email: string | null;
  address: string | null;
  district: string | null;
  state: string | null;
  photo: string | null;
  type_of_player: string;
  batting_style: string | null;
  bowling_style: string | null;
  previous_team: string | null;
  previous_tournament: string | null;
  prev_runs: number | null;
  prev_wickets: number | null;
  category: string | null;
  availability: string | null;
  preferred_position: string | null;
  status: number; // 0 pending, 1 approved, 2 rejected
  reject_reason: string | null;
  base_price: number;
  occupied_price: number;
  auction_status: 'sold' | 'unsold' | null;
  team_name: string | null;
  created_at: string | null;
}

const KEY = 'npl_player_session';

/** Player login with JWT (POST /player/login). Separate from staff login in npladmin. */
@Injectable({ providedIn: 'root' })
export class PlayerAuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly api = environment.apiUrl;

  private readonly session = signal<PlayerSession | null>(this.load());
  readonly player = computed(() => this.session());
  readonly loggedIn = computed(() => !!this.session());

  login(login: string, password: string): Observable<PlayerSession> {
    return this.http.post<{ token: string; data: { id: number; name: string; registration_no: string } }>(
      `${this.api}player/login`, { login: login.trim(), password },
    ).pipe(
      map((res) => ({
        token: res.token, exp: this.expiryOf(res.token),
        id: res.data.id, name: res.data.name, registrationNo: res.data.registration_no,
      })),
      tap((s) => { this.session.set(s); localStorage.setItem(KEY, JSON.stringify(s)); }),
    );
  }

  me(): Observable<PlayerProfile> {
    return this.http.get<{ data: PlayerProfile }>(`${this.api}player/me`).pipe(map((r) => r.data));
  }

  changePassword(current: string, password: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.api}player/change-password`,
      { current_password: current, password, password_confirmation: password });
  }

  /** Token for API calls, or null when missing/expired (expired sessions are cleared). */
  token(): string | null {
    const s = this.session();
    if (!s) return null;
    if (Date.now() >= s.exp) { this.clear(); return null; }
    return s.token;
  }

  logout(expired = false): void {
    this.clear();
    this.router.navigate(['/login'], expired ? { queryParams: { expired: 1 } } : {});
  }

  private clear(): void {
    this.session.set(null);
    localStorage.removeItem(KEY);
  }

  private load(): PlayerSession | null {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as PlayerSession | null;
      return s && s.token && Date.now() < s.exp ? s : null;
    } catch {
      return null;
    }
  }

  private expiryOf(token: string): number {
    try {
      const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return Number(p.exp) * 1000;
    } catch {
      return Date.now() + 60 * 60 * 1000;
    }
  }
}

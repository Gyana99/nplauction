import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

export interface StaffUser {
  id: number;
  userId: string;
  rollid: number | string; // 0 viewer, 1 organiser, 2 team owner, 3 scorer, 4 auction manager, 5 tournament manager
  team_id?: number;
}

export interface LoginResponse {
  status: boolean;
  message?: string;
  token?: string;
  expires_at?: string;
  data?: StaffUser;
}

export type StaffRole = '0' | '1' | '2' | '3' | '4' | '5';
export const ROLE_LABEL: Record<StaffRole, string> = {
  '0': 'Viewer', '1': 'Organiser', '2': 'Team owner', '3': 'Scorer', '4': 'Auction manager', '5': 'Tournament manager',
};

/** Roles allowed to do things; the API enforces the same lists. */
export const CAN = {
  score: ['1', '3', '5'] as StaffRole[],
  auction: ['1', '4'] as StaffRole[],
  fixtures: ['1', '5'] as StaffRole[],
  organise: ['1'] as StaffRole[],
};

const KEY = 'npl_admin_session';
const LEGACY_KEYS = ['id', 'username', 'roll', 'npl_admin_token', 'npl_admin_exp'];

interface Session { token: string; exp: number; user: StaffUser; }

/**
 * Staff session (JWT from POST /login). The role kept here only drives the UI;
 * the API enforces every permission from the signed token.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly router = inject(Router);
  private readonly session = signal<Session | null>(this.load());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly role = computed<StaffRole | ''>(() => (this.session() ? (String(this.session()!.user.rollid) as StaffRole) : ''));
  readonly isOrganiser = computed(() => this.role() === '1');
  readonly isOwner = computed(() => this.role() === '2');

  /** True when the current role is in the list (see CAN). */
  can(roles: StaffRole[]): boolean { const r = this.role(); return !!r && roles.includes(r); }

  saveSession(res: LoginResponse): void {
    if (!res.token || !res.data) return;
    const s: Session = { token: res.token, exp: this.expiryOf(res.token), user: res.data };
    LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
    localStorage.setItem(KEY, JSON.stringify(s));
    this.session.set(s);
  }

  token(): string | null {
    const s = this.session();
    if (!s) return null;
    if (Date.now() >= s.exp) { this.clear(); return null; }
    return s.token;
  }

  isLoggedIn(): boolean { return !!this.token(); }

  logout(reason?: 'expired'): void {
    this.clear();
    this.router.navigate(['/login'], reason ? { queryParams: { reason } } : {});
  }

  private clear(): void {
    this.session.set(null);
    localStorage.removeItem(KEY);
    LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
  }

  private load(): Session | null {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null;
      return s?.token && Date.now() < s.exp ? s : null;
    } catch { return null; }
  }

  private expiryOf(token: string): number {
    try {
      const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return Number(p.exp) * 1000;
    } catch { return Date.now() + 8 * 60 * 60 * 1000; }
  }
}

import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { EncryptionService } from './encryption.service';

export interface StaffUser {
  id: number;
  userId: string;
  rollid: number | string; // 1 organiser, 2 team owner, 0 viewer
  team_id?: number;
}

export interface LoginResponse {
  status: boolean;
  message?: string;
  token?: string;
  expires_at?: string;
  data?: StaffUser;
}

const TOKEN_KEY = 'npl_admin_token';
const EXP_KEY = 'npl_admin_exp';

/**
 * Staff session for npladmin: the JWT from POST /login plus the user fields.
 * The legacy encrypted id / username / roll keys are still written so the existing pages keep working.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly router = inject(Router);
  private readonly en = inject(EncryptionService);

  saveSession(res: LoginResponse): void {
    if (!res.token || !res.data) return;
    localStorage.setItem(TOKEN_KEY, res.token);
    localStorage.setItem(EXP_KEY, String(this.expiryOf(res.token)));
    localStorage.setItem('id', this.en.encrypt(res.data.id));
    localStorage.setItem('username', this.en.encrypt(res.data.userId));
    localStorage.setItem('roll', this.en.encrypt(res.data.rollid));
  }

  token(): string | null {
    const t = localStorage.getItem(TOKEN_KEY);
    if (!t) return null;
    if (Date.now() >= Number(localStorage.getItem(EXP_KEY) || 0)) {
      this.clear();
      return null;
    }
    return t;
  }

  isLoggedIn(): boolean {
    return !!this.token();
  }

  /** Role from the stored session ('1', '2' or '0'), or '' when logged out. */
  role(): string {
    return this.isLoggedIn() ? this.en.decrypt(localStorage.getItem('roll')) : '';
  }

  logout(reason?: 'expired'): void {
    this.clear();
    this.router.navigate(['/login'], reason ? { queryParams: { reason } } : {});
  }

  private clear(): void {
    [TOKEN_KEY, EXP_KEY, 'id', 'username', 'roll'].forEach((k) => localStorage.removeItem(k));
  }

  /** Reads `exp` (seconds) from the JWT payload; falls back to 8 hours. */
  private expiryOf(token: string): number {
    try {
      const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return Number(payload.exp) * 1000;
    } catch {
      return Date.now() + 8 * 60 * 60 * 1000;
    }
  }
}

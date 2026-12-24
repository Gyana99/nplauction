import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { SITE } from '../config/site-content';

const MAX_TIMER_S = 86400;

/**
 * Is player registration open? Follows Admin > Settings (switch and closing time) and closes by itself at the
 * closing time while a page is open. The server refuses late registrations in any case.
 */
@Injectable({ providedIn: 'root' })
export class RegistrationStatusService {
  private readonly http = inject(HttpClient);
  readonly open = signal(SITE.registration.open);
  /** The last minute to register, such as "24 December 2026 at 11:59 pm" (clearer than 12:00 am of the next day); null when no closing time is set. */
  readonly closesAt = signal<string | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastLoad = 0;

  start(): void {
    this.load();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - this.lastLoad > 15000) this.load(); });
  }

  private load(): void {
    this.lastLoad = Date.now();
    this.http.get<{ data: { registration_open: boolean; registration_closes_at?: string | null; registration_closes_in?: number | null } }>(`${environment.apiUrl}public/settings`).subscribe({
      next: ({ data }) => {
        this.open.set(SITE.registration.open && data.registration_open);
        const at = data.registration_closes_at;
        this.closesAt.set(at ? new Date(Date.parse(at) - 60000).toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Kolkata' }) : null);
        if (this.timer) clearTimeout(this.timer);
        // Seconds left come from the server: the visitor's own clock may be wrong.
        const left = data.registration_closes_in;
        if (data.registration_open && left != null) this.timer = setTimeout(() => this.load(), Math.min(left + 1, MAX_TIMER_S) * 1000);
      },
      error: () => undefined,
    });
  }
}

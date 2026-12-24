import { Injectable, NgZone, OnDestroy, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

// Same feed as npladmin/src/app/pages/auction-display/auction-live.ts (the two apps share no code); keep them in step.

/** Public auction display state (GET /public/auction/live). Public player fields only. */
export interface AuctionLivePlayer {
  id: number;
  registrationNo: string | null;
  name: string;
  age: number | null;
  photo: string | null;
  role: string | null;
  category: string | null;
  /** The auction category of this season (not the free text from the registration form). */
  auctionCategory?: { name: string; color: string } | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  previousTeam: string | null;
  previousTournament: string | null;
  prevMatches: number | null;
  prevRuns: number | null;
  prevWickets: number | null;
  basePrice: number;
  reauction: boolean;
}
export interface AuctionLiveTeam { id: number; name: string; short: string | null; logo: string | null }
export interface AuctionLiveState {
  version: number;
  phase: 'idle' | 'bidding' | 'sold' | 'unsold';
  session: 'not_started' | 'live' | 'completed';
  paused: boolean;
  bid: number | null;
  player: AuctionLivePlayer | null;
  team: AuctionLiveTeam | null;
  tournament: { name: string | null; season: number | null };
  totals: { registered: number; sold: number; unsold: number; remaining: number };
  updatedAt: string | null;
}

/** Same-browser windows (admin page ↔ display window) ping each other here for an instant refresh. */
export const AUCTION_CHANNEL = 'npl-auction-live';

/** Tells display windows in this browser that the auction changed (they then read the server state). */
export function pingDisplays(): void {
  try {
    const ch = new BroadcastChannel(AUCTION_CHANNEL);
    ch.postMessage({ type: 'changed', at: Date.now() });
    ch.close();
  } catch { /* BroadcastChannel not supported: displays still get the change from the server stream */ }
}

/**
 * Keeps one display in sync with the auction:
 *  1. Server-Sent Events from /public/auction/stream (pushed within ~0.5 s of every change, auto-reconnect);
 *  2. a BroadcastChannel ping from the admin page in the same browser (instant);
 *  3. a slow safety poll, and a fast poll if the browser has no EventSource.
 * A state is only applied when its version is newer, so the sources can never move the screen backwards.
 */
@Injectable()
export class AuctionLiveFeed implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly zone = inject(NgZone);
  private readonly api = environment.apiUrl;

  readonly state = signal<AuctionLiveState | null>(null);
  /** connecting → live; "reconnecting" only after the stream has been down for a few seconds. */
  readonly status = signal<'connecting' | 'live' | 'reconnecting'>('connecting');

  private es: EventSource | null = null;
  private channel: BroadcastChannel | null = null;
  private poll: ReturnType<typeof setInterval> | null = null;
  private downTimer: ReturnType<typeof setTimeout> | null = null;
  private started = false;
  private readonly onOnline = () => { this.fetch(); this.reopen(); };
  private readonly onVisible = () => { if (!document.hidden) this.fetch(); };

  start(): void {
    if (this.started) return;
    this.started = true;
    this.fetch();
    this.zone.runOutsideAngular(() => {
      this.open();
      this.setPoll(typeof EventSource === 'undefined' ? 2000 : 15000);
      try {
        this.channel = new BroadcastChannel(AUCTION_CHANNEL);
        this.channel.onmessage = () => this.fetch();
      } catch { /* not supported */ }
    });
    window.addEventListener('online', this.onOnline);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  ngOnDestroy(): void {
    this.started = false;
    this.es?.close();
    this.channel?.close();
    if (this.poll) clearInterval(this.poll);
    if (this.downTimer) clearTimeout(this.downTimer);
    window.removeEventListener('online', this.onOnline);
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  /** Applies a state if it is newer than the one on screen. */
  apply(s: AuctionLiveState | null | undefined): void {
    if (!s) return;
    const cur = this.state();
    if (cur && s.version < cur.version) return;
    if (cur && JSON.stringify(s) === JSON.stringify(cur)) return;
    this.zone.run(() => this.state.set(s));
  }

  fetch(): void {
    this.http.get<{ status: boolean; data: AuctionLiveState }>(`${this.api}public/auction/live`).subscribe({
      next: (r) => { this.apply(r.data); if (!this.es) this.markUp(); },
      error: () => { if (!this.es) this.markDown(); },
    });
  }

  private open(): void {
    if (typeof EventSource === 'undefined' || !this.started) return;
    const v = this.state()?.version ?? -1;
    const es = new EventSource(`${this.api}public/auction/stream?v=${v}`);
    this.es = es;
    es.addEventListener('state', (e) => {
      try { this.apply(JSON.parse((e as MessageEvent).data)); } catch { /* ignore a bad frame */ }
      this.markUp();
    });
    es.onopen = () => this.markUp();
    // The server ends each stream after ~25 s and the browser reconnects; only a longer gap counts as "down".
    es.onerror = () => {
      this.markDown();
      if (es.readyState === EventSource.CLOSED) setTimeout(() => this.reopen(), 3000);
    };
  }

  /** Safety poll: slow while the stream is up, every 2 s while it is down. */
  private setPoll(ms: number): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = setInterval(() => this.fetch(), ms);
  }

  private reopen(): void {
    if (!this.started) return;
    if (this.es && this.es.readyState !== EventSource.CLOSED) return;
    this.es?.close();
    this.es = null;
    this.zone.runOutsideAngular(() => this.open());
  }

  private markUp(): void {
    if (this.downTimer) { clearTimeout(this.downTimer); this.downTimer = null; }
    if (this.status() !== 'live') {
      this.zone.run(() => this.status.set('live'));
      if (typeof EventSource !== 'undefined') this.zone.runOutsideAngular(() => this.setPoll(15000));
    }
  }

  private markDown(): void {
    if (this.downTimer) return;
    this.downTimer = setTimeout(() => {
      this.downTimer = null;
      this.zone.run(() => this.status.set('reconnecting'));
      this.fetch();
      this.setPoll(2000);
    }, 4000);
  }
}

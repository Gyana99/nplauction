import { HttpClient } from '@angular/common/http';
import { Directive, NgZone, OnDestroy, inject, signal } from '@angular/core';
import { environment } from 'src/environments/environment';

/** Tells windows in this browser that a state changed (they then read it from the server). */
export function pingChannel(name: string): void {
  try {
    const ch = new BroadcastChannel(name);
    ch.postMessage({ type: 'changed', at: Date.now() });
    ch.close();
  } catch { /* BroadcastChannel not supported: screens still get the change from the server stream */ }
}

/**
 * Keeps one screen in sync with a versioned server state:
 *  1. Server-Sent Events from {path}stream (pushed within ~0.5 s of every change, auto-reconnect);
 *  2. a BroadcastChannel ping from the admin page in the same browser (instant);
 *  3. a slow safety poll, and a fast poll if the browser has no EventSource.
 * A state is only applied when its version is newer, so the sources can never move the screen backwards.
 */
@Directive()
export abstract class LiveFeed<T extends { version: number }> implements OnDestroy {
  protected readonly http = inject(HttpClient);
  private readonly zone = inject(NgZone);

  /** Paths under the API URL. */
  protected abstract readonly stateUrl: string;
  protected abstract readonly streamUrl: string;
  protected abstract readonly channelName: string;

  readonly state = signal<T | null>(null);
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
        this.channel = new BroadcastChannel(this.channelName);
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
  apply(s: T | null | undefined): void {
    if (!s) return;
    const cur = this.state();
    if (cur && s.version < cur.version) return;
    if (cur && JSON.stringify(s) === JSON.stringify(cur)) return;
    this.zone.run(() => this.state.set(s));
  }

  fetch(): void {
    this.http.get<{ status: boolean; data: T }>(`${environment.apiUrl}${this.stateUrl}`).subscribe({
      next: (r) => { this.apply(r.data); if (!this.es) this.markUp(); },
      error: () => { if (!this.es) this.markDown(); },
    });
  }

  private open(): void {
    if (typeof EventSource === 'undefined' || !this.started) return;
    const v = this.state()?.version ?? -1;
    const es = new EventSource(`${environment.apiUrl}${this.streamUrl}?v=${v}`);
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

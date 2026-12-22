import { Injectable, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { AdminApiService } from '../core/services/admin-api.service';
import { matchSummary } from './engine';
import { MatchRecord, MatchState } from './models';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';

const MAX_HISTORY = 60;
const RETRY_MS = 4000;
/** Unsaved scoring survives a page refresh / closed tab: kept per match with the server version it builds on. */
const PENDING_KEY = (id: string) => `npl-score-pending:${id}`;
interface Pending { base: number; state: MatchState; at: number }

/**
 * The match being scored (port of Run Count's MatchService). The ICC engine runs here in the
 * browser; after every change the whole match is saved, one save at a time, with the version
 * last seen. A 409 means another device saved first: scoring stops until the scorer reloads,
 * so a ball can never be applied twice. Network errors keep the change and retry.
 */
@Injectable({ providedIn: 'root' })
export class MatchSessionService {
  private readonly api = inject(AdminApiService);

  private readonly _state = signal<MatchState | null>(null);
  readonly state = this._state.asReadonly();
  readonly record = signal<MatchRecord | null>(null);
  readonly matchId = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly canUndo = signal(false);
  readonly saveStatus = signal<SaveStatus>('idle');
  /** True when the last load brought back balls that were scored but not saved before a refresh. */
  readonly restored = signal(false);

  private history: MatchState[] = [];
  private version = 0;
  private dirty = false;
  private saving = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  /** True while there are changes the server has not stored yet. */
  hasUnsaved(): boolean {
    return this.dirty || this.saving || this.saveStatus() === 'error';
  }

  /** Opens a match for scoring. Unsaved changes for the same match are kept and saved again. */
  async load(id: string): Promise<MatchRecord | null> {
    if (this.dirty && this.matchId() === id && this._state()) {
      this.error.set(null);
      void this.flush();
      return this.record();
    }
    this.cancelRetry();
    this.dirty = false;
    const rec = await firstValueFrom(this.api.match(id));
    this.history = [];
    this.canUndo.set(false);
    this.error.set(null);
    this.matchId.set(rec.id);
    this.record.set(rec);
    this.version = rec.version;
    this.saveStatus.set('saved');
    this._state.set(rec.state);
    // Balls scored here but not saved before a refresh: only if nobody saved the match since (same version).
    const pending = this.readPending(rec.id);
    this.restored.set(false);
    if (pending && pending.base === rec.version && JSON.stringify(pending.state) !== JSON.stringify(rec.state)) {
      this._state.set(pending.state);
      this.restored.set(true);
      this.markDirty();
    } else {
      this.clearPending(rec.id);
    }
    return rec;
  }

  /** Throws away unsaved local changes and loads the server copy. */
  async reload(): Promise<void> {
    const id = this.matchId();
    if (!id) return;
    this.dirty = false;
    this.clearPending(id);
    await this.load(id);
  }

  /** Run an engine action on a copy. If the engine rejects it nothing changes. */
  act(fn: (draft: MatchState) => string | null | void): boolean {
    const cur = this._state();
    if (!cur) return false;
    if (this.saveStatus() === 'conflict') {
      this.error.set('This match was changed somewhere else. Reload to continue.');
      return false;
    }
    const draft = structuredClone(cur);
    const err = fn(draft);
    if (err) {
      this.error.set(err);
      return false;
    }
    this.error.set(null);
    this.history.push(cur);
    if (this.history.length > MAX_HISTORY) this.history.shift();
    this.canUndo.set(true);
    this._state.set(draft);
    this.markDirty();
    return true;
  }

  undo(): void {
    if (this.saveStatus() === 'conflict') return;
    const prev = this.history.pop();
    if (!prev) return;
    this.error.set(null);
    this._state.set(prev);
    this.canUndo.set(this.history.length > 0);
    this.markDirty();
  }

  private readPending(id: string): Pending | null {
    try {
      const raw = localStorage.getItem(PENDING_KEY(id));
      const p = raw ? (JSON.parse(raw) as Pending) : null;
      return p && typeof p.base === 'number' && p.state ? p : null;
    } catch {
      return null;
    }
  }

  private writePending(): void {
    const id = this.matchId();
    const state = this._state();
    if (!id || !state) return;
    try {
      localStorage.setItem(PENDING_KEY(id), JSON.stringify({ base: this.version, state, at: Date.now() } satisfies Pending));
    } catch {
      /* storage full or blocked: the in-memory retry still works */
    }
  }

  private clearPending(id: string): void {
    try { localStorage.removeItem(PENDING_KEY(id)); } catch { /* ignore */ }
  }

  private markDirty(): void {
    this.dirty = true;
    this.writePending();
    this.cancelRetry();
    void this.flush();
  }

  private cancelRetry(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private async flush(): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    try {
      while (this.dirty) {
        const id = this.matchId();
        const state = this._state();
        if (!id || !state) {
          this.dirty = false;
          break;
        }
        this.dirty = false;
        this.saveStatus.set('saving');
        try {
          const r = await firstValueFrom(this.api.saveMatch(id, this.version, state, matchSummary(state)));
          if (this.matchId() === id && r.data) this.version = r.data.version;
          this.saveStatus.set(this.dirty ? 'saving' : 'saved');
          if (this.dirty) this.writePending();
          else this.clearPending(id);
        } catch (e) {
          const status = e instanceof HttpErrorResponse ? e.status : 0;
          const msg = e instanceof HttpErrorResponse ? (e.error?.message as string | undefined) : undefined;
          this.error.set(status === 0 ? 'No connection. The change is kept and will be saved automatically.' : msg || 'Could not save.');
          if (status === 409) {
            this.saveStatus.set('conflict');
          } else if (status === 401 || status === 403 || status === 422) {
            this.dirty = true; // keep the change; it is saved after you log in again (422: shown to the scorer)
            this.saveStatus.set('error');
          } else {
            this.dirty = true;
            this.saveStatus.set('error');
            this.retryTimer = setTimeout(() => void this.flush(), RETRY_MS);
          }
          break;
        }
      }
    } finally {
      this.saving = false;
    }
  }
}

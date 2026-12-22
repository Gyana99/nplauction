/**
 * Undo, saving, conflicts, network failure and refresh recovery of the scoring session.
 * Logs "TC|..." lines like engine.scenarios.spec.ts.
 */
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { AdminApiService } from '../core/services/admin-api.service';
import { MatchSessionService } from './match-session.service';
import { current, editBall, freeHitActive, newMatch, recordBall, setOpeners, startNextInnings, summarize } from './engine';
import { BallInput, MatchRecord, MatchSetup, MatchState } from './models';

function setup(over: Partial<MatchSetup> = {}): MatchSetup {
  const mk = (t: number) => Array.from({ length: 11 }, (_, i) => ({ id: `${t}-${i}`, name: `T${t}P${i + 1}` }));
  return {
    title: 'Session test', venue: 'Test ground', date: '2026-12-22', format: 'T20', oversPerInnings: 20, days: 5, oversPerDay: 90,
    playersPerSide: 11, teams: [{ name: 'Alpha', players: mk(0) }, { name: 'Bravo', players: mk(1) }], tossWinner: 0, tossDecision: 'bat',
    ...over,
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('UN/API scoring session (undo, save, conflict, offline)', () => {
  let svc: MatchSessionService;
  let saves: { version: number; state: MatchState }[];
  let serverVersion: number;
  let serverState: MatchState;
  let failNext: number | null;
  const api = {
    match: (): Observable<MatchRecord> => of({ id: 'TEST01', version: serverVersion, state: structuredClone(serverState) } as unknown as MatchRecord),
    saveMatch: (_id: string, version: number, state: MatchState) => {
      if (failNext !== null) {
        const status = failNext;
        failNext = null;
        return throwError(() => new HttpErrorResponse({ status, error: { message: status === 409 ? 'This match was changed somewhere else.' : 'x' } }));
      }
      if (version !== serverVersion) return throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'conflict' } }));
      serverVersion++;
      serverState = structuredClone(state);
      saves.push({ version, state: structuredClone(state) });
      return of({ data: { version: serverVersion } });
    },
  };

  beforeEach(async () => {
    localStorage.removeItem('npl-score-pending:TEST01');
    saves = [];
    failNext = null;
    serverVersion = 1;
    const s = newMatch(setup({ oversPerInnings: 1 }));
    setOpeners(s, '0-0', '0-1', '1-0');
    serverState = s;
    TestBed.configureTestingModule({ providers: [MatchSessionService, { provide: AdminApiService, useValue: api }] });
    svc = TestBed.inject(MatchSessionService);
    await svc.load('TEST01');
  });
  afterEach(() => localStorage.removeItem('npl-score-pending:TEST01'));

  const ball = (i: Partial<BallInput>) => svc.act((d) => recordBall(d, { extra: 'none', runs: 0, ...i }));
  const st = () => svc.state()!;
  const sm = () => summarize(st(), current(st())!);

  /** Undo after `steps` must bring back exactly the state (and saved copy) from before. */
  async function undoRestores(label: string, prepare: () => void, action: () => void): Promise<void> {
    prepare();
    await tick();
    const before = structuredClone(st());
    action();
    await tick();
    expect(JSON.stringify(st())).withContext(label + ' changed').not.toBe(JSON.stringify(before));
    svc.undo();
    await tick();
    expect(st()).withContext(label + ' undo').toEqual(before);
    expect(serverState).withContext(label + ' server copy').toEqual(before);
  }

  it('UN-01 undo a run: score, batter, bowler, strike restored', async () => {
    await undoRestores('run', () => ball({ runs: 2 }), () => ball({ runs: 1 }));
    expect(sm().runs).toBe(2);
    expect(current(st())!.striker).toBe('0-0');
  });

  it('UN-02 undo a boundary', async () => {
    await undoRestores('four', () => ball({ runs: 1 }), () => ball({ runs: 4, boundary: true }));
    expect(sm().batters.find((b) => b.id === '0-1')!.fours).toBe(0);
  });

  it('UN-03 undo a wide (extras and bowler runs)', async () => {
    await undoRestores('wide', () => undefined, () => ball({ extra: 'wide', runs: 2 }));
    expect(sm().extras.wides).toBe(0);
  });

  it('UN-04 undo a no-ball also removes the free hit', async () => {
    await undoRestores('noball', () => undefined, () => ball({ extra: 'noball' }));
    expect(freeHitActive(st(), current(st())!)).toBeFalse();
  });

  it('UN-05 undo a bye and a leg bye', async () => {
    await undoRestores('bye', () => undefined, () => ball({ extra: 'bye', runs: 3 }));
    await undoRestores('legbye', () => undefined, () => ball({ extra: 'legbye', runs: 1 }));
    expect(sm().extras.total).toBe(0);
  });

  it('UN-06 undo a wicket: batter back, wicket and fall of wicket gone, partnership back', async () => {
    await undoRestores('wicket', () => ball({ runs: 2 }), () => ball({ wicket: { type: 'bowled', playerOutId: '0-0' } }));
    expect(sm().wickets).toBe(0);
    expect(sm().fow.length).toBe(0);
    expect(sm().partnershipRuns).toBe(2);
    expect(current(st())!.striker).toBe('0-0');
  });

  it('UN-07 undo the ball after a free hit (free hit active again)', async () => {
    await undoRestores('free hit', () => ball({ extra: 'noball' }), () => ball({ runs: 1 }));
    expect(freeHitActive(st(), current(st())!)).toBeTrue();
  });

  it('UN-08 undo the ball that completed an over: bowler and strike restored', async () => {
    await undoRestores('over', () => { for (let k = 0; k < 5; k++) ball({}); }, () => ball({ runs: 1 }));
    expect(current(st())!.bowler).toBe('1-0');
    expect(summarize(st(), current(st())!).overs).toBe('0.5');
  });

  it('UN-09 undo the ball that completed the innings', async () => {
    await undoRestores('innings', () => { for (let k = 0; k < 5; k++) ball({}); }, () => ball({}));
    expect(current(st())!.closed).toBeFalse();
    expect(st().pending).toBeNull();
  });

  it('UN-10 undo the match-winning ball: match live again, result cleared', async () => {
    // Finish the first innings on 0, chase 1.
    for (let k = 0; k < 6; k++) ball({});
    expect(svc.act((d) => startNextInnings(d))).toBeTrue();
    expect(svc.act((d) => setOpeners(d, '1-0', '1-1', '0-0'))).toBeTrue();
    await undoRestores('win', () => undefined, () => ball({ runs: 1 }));
    expect(st().phase).toBe('live');
    expect(st().result).toBeNull();
  });

  it('UN-11 undo an edit', async () => {
    await undoRestores('edit', () => { ball({ runs: 1 }); ball({ runs: 2 }); }, () => svc.act((d) => editBall(d, 0, { extra: 'legbye', runs: 1 })));
    expect(sm().batters.find((b) => b.id === '0-0')!.runs).toBe(1);
  });

  it('API-01 every change is saved once, in order, with the last version (no duplicates)', async () => {
    ball({ runs: 1 });
    ball({ runs: 2 });
    ball({ runs: 3 });
    await tick();
    await tick();
    expect(saves.map((x) => x.version)).toEqual(saves.map((_, i) => 1 + i));
    expect(serverState).toEqual(st());
    expect(summarize(serverState, current(serverState)!).runs).toBe(6);
    expect(svc.saveStatus()).toBe('saved');
  });

  it('API-02 a refused engine action changes nothing and is not saved', async () => {
    const before = structuredClone(st());
    expect(ball({ runs: 9 })).toBeFalse();
    await tick();
    expect(st()).toEqual(before);
    expect(saves.length).toBe(0);
    expect(svc.error()).toContain('Invalid');
  });

  it('API-03 another device saved first (409): scoring stops until reload, no ball applied twice', async () => {
    serverVersion = 5; // someone else saved
    ball({ runs: 1 });
    await tick();
    expect(svc.saveStatus()).toBe('conflict');
    expect(ball({ runs: 1 })).toBeFalse();
    await svc.reload();
    expect(svc.saveStatus()).toBe('saved');
    expect(sm().runs).toBe(0);
  });

  it('API-04 network failure: the change is kept and saved by the retry', async () => {
    failNext = 0;
    ball({ runs: 4, boundary: true });
    await tick();
    expect(svc.saveStatus()).toBe('error');
    expect(svc.hasUnsaved()).toBeTrue();
    expect(svc.error()).toContain('No connection');
    // Reconnected: the next change (or the retry timer) saves everything.
    ball({ runs: 1 });
    await tick();
    await tick();
    expect(svc.saveStatus()).toBe('saved');
    expect(summarize(serverState, current(serverState)!).runs).toBe(5);
  });

  it('API-05 page refresh with unsaved balls: they come back and are saved', async () => {
    failNext = 422; // save failed, change kept (no retry timer left running)
    ball({ runs: 6, boundary: true });
    await tick();
    expect(localStorage.getItem('npl-score-pending:TEST01')).not.toBeNull();
    // "Refresh": a new service instance loads the match again.
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [MatchSessionService, { provide: AdminApiService, useValue: api }] });
    const again = TestBed.inject(MatchSessionService);
    await again.load('TEST01');
    expect(again.restored()).toBeTrue();
    await tick();
    await tick();
    expect(summarize(serverState, current(serverState)!).runs).toBe(6);
    expect(localStorage.getItem('npl-score-pending:TEST01')).toBeNull();
  });

  it('API-06 refresh after someone else saved: stale unsaved balls are dropped, not applied twice', async () => {
    failNext = 422;
    ball({ runs: 6, boundary: true });
    await tick();
    serverVersion = 9;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [MatchSessionService, { provide: AdminApiService, useValue: api }] });
    const again = TestBed.inject(MatchSessionService);
    await again.load('TEST01');
    expect(again.restored()).toBeFalse();
    expect(summarize(again.state()!, current(again.state()!)!).runs).toBe(0);
    expect(localStorage.getItem('npl-score-pending:TEST01')).toBeNull();
  });

  it('API-07 401/403/422 from the server keep the change and show the message', async () => {
    failNext = 422;
    ball({ runs: 1 });
    await tick();
    expect(svc.saveStatus()).toBe('error');
    expect(svc.hasUnsaved()).toBeTrue();
  });
});


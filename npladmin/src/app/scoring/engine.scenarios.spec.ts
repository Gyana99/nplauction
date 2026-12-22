/**
 * Cricket scoring scenarios (MCC Laws + ICC playing conditions), one spec per test case ID.
 * Each spec logs "TC|<id and scenario>|<passed|failed>|<failure>" so a run can be turned into a report.
 */
import {
  allowedDismissals, ballClass, chipText, current, editBall, eligibleBatters, endInnings, endMatch, freeHitActive,
  newMatch, recordBall, recordPenalty, retireBatter, reviseInnings, setBowler, setNextBatter, setOpeners,
  startNextInnings, summarize, timedOutBatter,
} from './engine';
import { BallInput, DismissalType, MatchSetup, MatchState } from './models';

jasmine.getEnv().addReporter({
  specDone: (r) => console.log(`TC|${r.fullName}|${r.status}|${r.failedExpectations.map((f) => f.message).join(' ; ')}`),
});

function setup(over: Partial<MatchSetup> = {}): MatchSetup {
  const mk = (t: number) => Array.from({ length: 11 }, (_, i) => ({ id: `${t}-${i}`, name: `T${t}P${i + 1}` }));
  return {
    title: 'Scenario test', venue: 'Test ground', date: '2026-12-22', format: 'T20', oversPerInnings: 20, days: 5, oversPerDay: 90,
    playersPerSide: 11, teams: [{ name: 'Alpha', players: mk(0) }, { name: 'Bravo', players: mk(1) }], tossWinner: 0, tossDecision: 'bat',
    ...over,
  };
}

/** Match with Alpha batting: striker 0-0, non-striker 0-1, bowler 1-0. */
function mk(over: Partial<MatchSetup> = {}): MatchState {
  const s = newMatch(setup(over));
  expect(setOpeners(s, '0-0', '0-1', '1-0')).toBeNull();
  return s;
}
const inn = (s: MatchState) => current(s)!;
const sm = (s: MatchState) => summarize(s, inn(s));
const bat = (s: MatchState, id: string) => sm(s).batters.find((b) => b.id === id)!;
const bowl = (s: MatchState, id: string) => sm(s).bowlers.find((b) => b.id === id)!;
const last = (s: MatchState) => inn(s).deliveries[inn(s).deliveries.length - 1];

function ok(s: MatchState, i: Partial<BallInput> = {}): void {
  const err = recordBall(s, { extra: 'none', runs: 0, ...i });
  expect(err).withContext(JSON.stringify(i)).toBeNull();
}
/** Expect the engine to refuse the ball and leave the match unchanged. */
function refused(s: MatchState, i: Partial<BallInput>, msg?: string): void {
  const before = JSON.stringify(s);
  const err = recordBall(s, { extra: 'none', runs: 0, ...i });
  expect(err).withContext(JSON.stringify(i)).not.toBeNull();
  if (msg) expect(err!).toContain(msg);
  expect(JSON.stringify(s)).toBe(before);
}
const wk = (type: DismissalType, playerOutId: string, fielderId: string | null = null) => ({ type, playerOutId, fielderId });
/** Picks the next bowler (first eligible) when an over has ended. */
function nextOver(s: MatchState, id?: string): void {
  const i = inn(s);
  if (i.bowler) return;
  const pick = id ?? (i.lastOverBowler === '1-0' || i.lastOverBowler === '0-0' ? `${i.bowlingTeam}-1` : `${i.bowlingTeam}-0`);
  expect(setBowler(s, pick)).toBeNull();
}
function dots(s: MatchState, n: number): void {
  for (let k = 0; k < n; k++) {
    nextOver(s);
    ok(s);
  }
}
/** First innings ends on `runs` (Alpha), Bravo starts the chase: striker 1-0, non-striker 1-1, bowler 0-0. */
function chase(runs: number, over: Partial<MatchSetup> = {}): MatchState {
  const s = mk(over);
  let left = runs;
  while (left > 0) {
    nextOver(s);
    const r = Math.min(left, 6);
    ok(s, { runs: r, boundary: r === 4 || r === 6 });
    left -= r;
  }
  expect(endInnings(s, 'Innings closed')).toBeNull();
  expect(s.pending).toBe('next-innings');
  expect(startNextInnings(s)).toBeNull();
  expect(setOpeners(s, '1-0', '1-1', '0-0')).toBeNull();
  return s;
}

/* ================================================================== */
describe('NS normal scoring', () => {
  it('NS-01 dot ball: batter faces a ball, no run, strike stays', () => {
    const s = mk();
    ok(s);
    expect(sm(s).runs).toBe(0);
    expect(bat(s, '0-0').balls).toBe(1);
    expect(sm(s).legalBalls).toBe(1);
    expect(inn(s).striker).toBe('0-0');
    expect(chipText(last(s))).toBe('0');
    expect(ballClass(last(s))).toBe('dot');
  });

  for (const [r, swap] of [[1, true], [2, false], [3, true], [5, true], [7, true]] as const) {
    it(`NS-0${r === 1 ? 2 : r === 2 ? 3 : r === 3 ? 4 : r === 5 ? 5 : 6} ${r} run(s) completed: batter +${r}, ${swap ? 'batters change ends' : 'strike stays'}`, () => {
      const s = mk();
      ok(s, { runs: r });
      expect(sm(s).runs).toBe(r);
      expect(bat(s, '0-0').runs).toBe(r);
      expect(bat(s, '0-0').fours + bat(s, '0-0').sixes).toBe(0);
      expect(bowl(s, '1-0').runs).toBe(r);
      expect(inn(s).striker).toBe(swap ? '0-1' : '0-0');
    });
  }

  it('NS-07 four boundary: 4 runs, a four for the batter, no change of ends', () => {
    const s = mk();
    ok(s, { runs: 4, boundary: true });
    expect(bat(s, '0-0').runs).toBe(4);
    expect(bat(s, '0-0').fours).toBe(1);
    expect(inn(s).striker).toBe('0-0');
    expect(ballClass(last(s))).toBe('four');
  });

  it('NS-08 six boundary: 6 runs, a six for the batter, no change of ends', () => {
    const s = mk();
    ok(s, { runs: 6, boundary: true });
    expect(bat(s, '0-0').sixes).toBe(1);
    expect(sm(s).runs).toBe(6);
    expect(inn(s).striker).toBe('0-0');
    expect(ballClass(last(s))).toBe('six');
  });

  it('NS-09 overthrow to the boundary after 1 run (1 + 4 = 5, Law 19.8): 5 to the batter, not a four, ends change', () => {
    const s = mk();
    ok(s, { runs: 5 });
    expect(bat(s, '0-0').runs).toBe(5);
    expect(bat(s, '0-0').fours).toBe(0);
    expect(inn(s).striker).toBe('0-1');
  });

  it('NS-10 overthrow after 2 runs (2 + 4 = 6, not hit over the rope): not a six, strike stays', () => {
    const s = mk();
    ok(s, { runs: 6 });
    expect(bat(s, '0-0').runs).toBe(6);
    expect(bat(s, '0-0').sixes).toBe(0);
    expect(inn(s).striker).toBe('0-0');
  });

  it('NS-11 over completion: 0.5 then 1.0, batters change ends, new bowler needed', () => {
    const s = mk();
    dots(s, 5);
    expect(sm(s).overs).toBe('0.5');
    expect(inn(s).bowler).toBe('1-0');
    ok(s);
    expect(sm(s).overs).toBe('1.0');
    expect(inn(s).striker).toBe('0-1');
    expect(inn(s).nonStriker).toBe('0-0');
    expect(inn(s).bowler).toBeNull();
    expect(recordBall(s, { extra: 'none', runs: 0 })).toContain('bowler');
  });

  it('NS-12 single off the last ball: the same batter keeps strike for the next over', () => {
    const s = mk();
    dots(s, 5);
    ok(s, { runs: 1 });
    expect(inn(s).striker).toBe('0-0');
  });

  it('NS-13 bowler figures: 12 runs off an over = 1.0-0-12-0, economy 12.00', () => {
    const s = mk();
    for (const r of [4, 0, 2, 1, 1, 4]) ok(s, { runs: r, boundary: r === 4 });
    const b = bowl(s, '1-0');
    expect(b.overs).toBe('1.0');
    expect(b.runs).toBe(12);
    expect(b.economy).toBeCloseTo(12, 5);
    expect(b.maidens).toBe(0);
  });

  it('NS-14 strike rate and current run rate', () => {
    const s = mk();
    ok(s, { runs: 4, boundary: true });
    ok(s, { runs: 0 });
    ok(s, { runs: 2 });
    expect(bat(s, '0-0').strikeRate).toBeCloseTo(200, 5);
    expect(sm(s).runRate).toBeCloseTo(12, 5); // 6 runs off 3 balls
  });

  it('NS-15 invalid input refused: 8 runs, -1, 2.5, boundary of 5', () => {
    const s = mk();
    refused(s, { runs: 8 });
    refused(s, { runs: -1 });
    refused(s, { runs: 2.5 });
    refused(s, { runs: 5, boundary: true }, 'boundary');
  });
});

/* ================================================================== */
describe('WD wide ball (Law 22)', () => {
  for (const [runs, boundary, label] of [[0, false, '1WD'], [1, false, '2WD'], [2, false, '3WD'], [3, false, '4WD'], [4, true, '5WD']] as const) {
    it(`WD-0${runs + 1} wide + ${boundary ? 'boundary' : runs} = ${label}: all wides, charged to the bowler, no ball faced`, () => {
      const s = mk();
      ok(s, { extra: 'wide', runs, boundary });
      const t = 1 + runs;
      expect(chipText(last(s))).toBe(label);
      expect(sm(s).runs).toBe(t);
      expect(sm(s).extras.wides).toBe(t);
      expect(sm(s).extras.byes + sm(s).extras.legbyes).toBe(0);
      expect(sm(s).legalBalls).toBe(0);
      expect(bat(s, '0-0').balls).toBe(0);
      expect(bat(s, '0-0').runs).toBe(0);
      expect(bowl(s, '1-0').runs).toBe(t);
      expect(bowl(s, '1-0').wides).toBe(1);
      expect(inn(s).striker).toBe(runs % 2 === 1 && !boundary ? '0-1' : '0-0');
      expect(ballClass(last(s))).toBe('extra');
    });
  }

  it('WD-06 custom wide runs: wide + 5 = 6WD, wide + 7 = 8WD', () => {
    const s = mk();
    ok(s, { extra: 'wide', runs: 5 });
    expect(chipText(last(s))).toBe('6WD');
    ok(s, { extra: 'wide', runs: 7 });
    expect(chipText(last(s))).toBe('8WD');
    expect(sm(s).extras.wides).toBe(14);
    expect(sm(s).legalBalls).toBe(0);
  });

  it('WD-07 a wide can only reach the boundary for 4; wide runs cannot be byes / leg byes', () => {
    const s = mk();
    refused(s, { extra: 'wide', runs: 6, boundary: true });
    refused(s, { extra: 'wide', runs: 2, runsSource: 'bye' }, 'all wides');
    refused(s, { extra: 'wide', runs: 2, runsSource: 'legbye' }, 'all wides');
  });

  it('WD-08 stumped off a wide: 1 wide, wicket to the bowler, keeper credited', () => {
    const s = mk();
    refused(s, { extra: 'wide', runs: 0, wicket: wk('stumped', '0-0') }, 'fielder');
    ok(s, { extra: 'wide', runs: 0, wicket: wk('stumped', '0-0', '1-10') });
    expect(chipText(last(s))).toBe('W+1WD');
    expect(sm(s).runs).toBe(1);
    expect(sm(s).wickets).toBe(1);
    expect(bowl(s, '1-0').wickets).toBe(1);
    expect(bat(s, '0-0').howOut).toBe('st T1P11 b T1P1');
    expect(bat(s, '0-0').balls).toBe(0);
    expect(sm(s).legalBalls).toBe(0);
  });

  it('WD-09 run out off a wide after 1 run: 2 wides, no bowler credit', () => {
    const s = mk();
    ok(s, { extra: 'wide', runs: 1, wicket: wk('run out', '0-0', '1-3') });
    expect(chipText(last(s))).toBe('W+2WD');
    expect(sm(s).runs).toBe(2);
    expect(bowl(s, '1-0').wickets).toBe(0);
    expect(bat(s, '0-0').howOut).toBe('run out (T1P4)');
    expect(inn(s).striker).toBe('0-1');
    expect(inn(s).nonStriker).toBeNull();
  });

  it('WD-10 hit wicket off a wide: 1 wide, wicket to the bowler', () => {
    const s = mk();
    ok(s, { extra: 'wide', runs: 0, wicket: wk('hit wicket', '0-0') });
    expect(sm(s).runs).toBe(1);
    expect(bowl(s, '1-0').wickets).toBe(1);
    expect(bat(s, '0-0').howOut).toBe('hit wicket b T1P1');
  });

  it('WD-11 bowled / caught / lbw are not possible off a wide', () => {
    const s = mk();
    refused(s, { extra: 'wide', wicket: wk('bowled', '0-0') });
    refused(s, { extra: 'wide', wicket: wk('caught', '0-0', '1-2') });
    refused(s, { extra: 'wide', wicket: wk('lbw', '0-0') });
    expect(allowedDismissals('wide', false)).not.toContain('hit the ball twice');
  });

  it('WD-12 consecutive wides: no legal ball, the over does not move on', () => {
    const s = mk();
    for (let k = 0; k < 3; k++) ok(s, { extra: 'wide' });
    expect(sm(s).runs).toBe(3);
    expect(sm(s).overs).toBe('0.0');
    expect(sm(s).thisOver.map(chipText)).toEqual(['1WD', '1WD', '1WD']);
    expect(inn(s).bowler).toBe('1-0');
  });

  it('WD-13 wide on the last ball of an over: the ball is bowled again, the over ends on the next legal ball', () => {
    const s = mk();
    dots(s, 5);
    ok(s, { extra: 'wide' });
    expect(inn(s).bowler).toBe('1-0');
    expect(sm(s).overs).toBe('0.5');
    ok(s);
    expect(sm(s).overs).toBe('1.0');
    expect(inn(s).bowler).toBeNull();
    expect(bowl(s, '1-0').runs).toBe(1);
  });

  it('WD-14 winning runs from a wide', () => {
    const s = chase(10);
    ok(s, { runs: 4, boundary: true });
    ok(s, { runs: 4, boundary: true });
    ok(s, { runs: 2 });
    expect(s.phase).toBe('live');
    ok(s, { extra: 'wide' });
    expect(s.phase).toBe('finished');
    expect(s.result).toBe('Bravo won by 10 wickets');
    expect(inn(s).closeReason).toBe('Target reached');
  });
});

/* ================================================================== */
describe('NB no-ball (Law 21) and free hit', () => {
  it('NB-01 no-ball: 1 run, charged to the bowler, counts as a ball faced, not a legal ball', () => {
    const s = mk();
    ok(s, { extra: 'noball' });
    expect(sm(s).runs).toBe(1);
    expect(sm(s).extras.noballs).toBe(1);
    expect(bowl(s, '1-0').runs).toBe(1);
    expect(bowl(s, '1-0').noballs).toBe(1);
    expect(bat(s, '0-0').balls).toBe(1);
    expect(sm(s).legalBalls).toBe(0);
    expect(chipText(last(s))).toBe('Nb');
  });

  for (const r of [1, 2, 3]) {
    it(`NB-0${r + 1} no-ball + ${r} off the bat: ${r + 1} runs, batter +${r}`, () => {
      const s = mk();
      ok(s, { extra: 'noball', runs: r, runsSource: 'bat' });
      expect(sm(s).runs).toBe(r + 1);
      expect(bat(s, '0-0').runs).toBe(r);
      expect(bowl(s, '1-0').runs).toBe(r + 1);
      expect(sm(s).extras.noballs).toBe(1);
      expect(inn(s).striker).toBe(r % 2 === 1 ? '0-1' : '0-0');
    });
  }

  it('NB-05 no-ball + 4 off the bat: 5 runs, a four for the batter', () => {
    const s = mk();
    ok(s, { extra: 'noball', runs: 4, boundary: true, runsSource: 'bat' });
    expect(sm(s).runs).toBe(5);
    expect(bat(s, '0-0').fours).toBe(1);
    expect(bowl(s, '1-0').runs).toBe(5);
    expect(chipText(last(s))).toBe('Nb+4');
  });

  it('NB-06 no-ball + 6 off the bat: 7 runs, a six for the batter', () => {
    const s = mk();
    ok(s, { extra: 'noball', runs: 6, boundary: true, runsSource: 'bat' });
    expect(sm(s).runs).toBe(7);
    expect(bat(s, '0-0').sixes).toBe(1);
    expect(bowl(s, '1-0').runs).toBe(7);
  });

  it('NB-07 no-ball + 2 byes = 3: 1 no-ball + 2 byes, bowler charged 1, batter 0', () => {
    const s = mk();
    ok(s, { extra: 'noball', runs: 2, runsSource: 'bye' });
    expect(sm(s).runs).toBe(3);
    expect(sm(s).extras.noballs).toBe(1);
    expect(sm(s).extras.byes).toBe(2);
    expect(bowl(s, '1-0').runs).toBe(1);
    expect(bat(s, '0-0').runs).toBe(0);
    expect(bat(s, '0-0').balls).toBe(1);
  });

  it('NB-08 no-ball + 2 leg byes = 3', () => {
    const s = mk();
    ok(s, { extra: 'noball', runs: 2, runsSource: 'legbye' });
    expect(sm(s).runs).toBe(3);
    expect(sm(s).extras.legbyes).toBe(2);
    expect(bowl(s, '1-0').runs).toBe(1);
  });

  it('NB-09 no-ball + bye boundary = 5: 4 byes, strike stays, not a four for the batter', () => {
    const s = mk();
    ok(s, { extra: 'noball', runs: 4, boundary: true, runsSource: 'bye' });
    expect(sm(s).runs).toBe(5);
    expect(sm(s).extras.byes).toBe(4);
    expect(bat(s, '0-0').fours).toBe(0);
    expect(inn(s).striker).toBe('0-0');
    expect(ballClass(last(s))).toBe('extra');
  });

  it('NB-10 no-ball + leg-bye boundary = 5', () => {
    const s = mk();
    ok(s, { extra: 'noball', runs: 4, boundary: true, runsSource: 'legbye' });
    expect(sm(s).runs).toBe(5);
    expect(sm(s).extras.legbyes).toBe(4);
    expect(bowl(s, '1-0').runs).toBe(1);
  });

  it('NB-11 byes / leg byes can never be a six', () => {
    const s = mk();
    refused(s, { extra: 'noball', runs: 6, boundary: true, runsSource: 'bye' }, 'six');
    refused(s, { extra: 'legbye', runs: 6, boundary: true }, 'six');
  });

  it('NB-12 run out off a no-ball after 1 run: 2 runs, no bowler credit', () => {
    const s = mk();
    ok(s, { extra: 'noball', runs: 1, runsSource: 'bat', wicket: wk('run out', '0-1', '1-4') });
    expect(sm(s).runs).toBe(2);
    expect(sm(s).wickets).toBe(1);
    expect(bowl(s, '1-0').wickets).toBe(0);
    expect(bat(s, '0-0').runs).toBe(1);
  });

  it('NB-13 bowled, caught, lbw, stumped and hit wicket are not possible off a no-ball', () => {
    const s = mk();
    for (const t of ['bowled', 'lbw', 'stumped', 'hit wicket'] as DismissalType[]) refused(s, { extra: 'noball', wicket: wk(t, '0-0', '1-10') }, 'not allowed');
    refused(s, { extra: 'noball', wicket: wk('caught', '0-0', '1-2') }, 'not allowed');
  });

  it('NB-14 hit the ball twice is possible off a no-ball (Law 21.18), no bowler credit', () => {
    const s = mk();
    ok(s, { extra: 'noball', wicket: wk('hit the ball twice', '0-0') });
    expect(sm(s).wickets).toBe(1);
    expect(bowl(s, '1-0').wickets).toBe(0);
    expect(bat(s, '0-0').howOut).toBe('hit the ball twice');
  });

  it('NB-15 consecutive no-balls: no legal ball, each one keeps the free hit', () => {
    const s = mk();
    ok(s, { extra: 'noball' });
    ok(s, { extra: 'noball' });
    expect(sm(s).legalBalls).toBe(0);
    expect(sm(s).extras.noballs).toBe(2);
    expect(last(s).freeHit).toBeTrue();
    expect(freeHitActive(s, inn(s))).toBeTrue();
  });

  it('NB-16 winning runs from a no-ball', () => {
    const s = chase(4);
    ok(s, { runs: 2 });
    ok(s, { runs: 2 });
    expect(s.phase).toBe('live');
    ok(s, { extra: 'noball' });
    expect(s.phase).toBe('finished');
    expect(s.result).toBe('Bravo won by 10 wickets');
  });

  it('NB-17 no-ball on the final ball of the innings: innings goes on until a legal ball', () => {
    const s = mk({ oversPerInnings: 1 });
    dots(s, 5);
    ok(s, { extra: 'noball' });
    expect(inn(s).closed).toBeFalse();
    ok(s, { runs: 1 });
    expect(inn(s).closed).toBeTrue();
    expect(inn(s).closeReason).toBe('Overs completed');
    expect(s.pending).toBe('next-innings');
  });

  it('FH-01 free hit after a no-ball: bowled / caught / lbw / stumped refused, run out allowed', () => {
    const s = mk();
    ok(s, { extra: 'noball' });
    expect(freeHitActive(s, inn(s))).toBeTrue();
    refused(s, { wicket: wk('bowled', '0-0') }, 'free hit');
    refused(s, { wicket: wk('caught', '0-0', '1-2') }, 'free hit');
    refused(s, { wicket: wk('lbw', '0-0') }, 'free hit');
    refused(s, { wicket: wk('stumped', '0-0', '1-10') }, 'free hit');
    ok(s, { runs: 0, wicket: wk('run out', '0-1', '1-4') });
    expect(sm(s).wickets).toBe(1);
  });

  it('FH-02 wide during a free hit: free hit carries on; no stumping off that wide', () => {
    const s = mk();
    ok(s, { extra: 'noball' });
    refused(s, { extra: 'wide', wicket: wk('stumped', '0-0', '1-10') }, 'free hit');
    ok(s, { extra: 'wide' });
    expect(freeHitActive(s, inn(s))).toBeTrue();
    expect(last(s).freeHit).toBeTrue();
  });

  it('FH-03 no-ball on a free hit: the next ball is a free hit again', () => {
    const s = mk();
    ok(s, { extra: 'noball' });
    ok(s, { extra: 'noball', runs: 1, runsSource: 'bat' });
    expect(freeHitActive(s, inn(s))).toBeTrue();
  });

  it('FH-04 the free hit ends after a legal ball (including byes)', () => {
    const s = mk();
    ok(s, { extra: 'noball' });
    ok(s, { extra: 'bye', runs: 1 });
    expect(last(s).freeHit).toBeTrue();
    expect(freeHitActive(s, inn(s))).toBeFalse();
    ok(s, { wicket: wk('bowled', '0-1') });
  });

  it('FH-05 no free hits in Test matches', () => {
    const s = mk({ format: 'TEST' });
    ok(s, { extra: 'noball' });
    expect(freeHitActive(s, inn(s))).toBeFalse();
    ok(s, { wicket: wk('bowled', '0-0') });
  });
});

/* ================================================================== */
describe('BL byes and leg byes (Law 23)', () => {
  for (const kind of ['bye', 'legbye'] as const) {
    for (const r of [1, 2, 3, 4]) {
      const tag = kind === 'bye' ? 'B' : 'LB';
      it(`BL-${tag}${r} ${r}${tag}: team +${r}, extras, not the bowler, batter faces a ball`, () => {
        const s = mk();
        ok(s, { extra: kind, runs: r });
        expect(sm(s).runs).toBe(r);
        expect(kind === 'bye' ? sm(s).extras.byes : sm(s).extras.legbyes).toBe(r);
        expect(bowl(s, '1-0').runs).toBe(0);
        expect(bowl(s, '1-0').balls).toBe(1);
        expect(bat(s, '0-0').runs).toBe(0);
        expect(bat(s, '0-0').balls).toBe(1);
        expect(sm(s).legalBalls).toBe(1);
        expect(inn(s).striker).toBe(r % 2 === 1 ? '0-1' : '0-0');
        expect(chipText(last(s))).toBe(kind === 'bye' ? `${r}B` : `${r}Lb`);
      });
    }
  }

  it('BL-05 custom: 5 byes and 7 leg byes', () => {
    const s = mk();
    ok(s, { extra: 'bye', runs: 5 });
    ok(s, { extra: 'legbye', runs: 7 });
    expect(sm(s).extras.byes).toBe(5);
    expect(sm(s).extras.legbyes).toBe(7);
    expect(sm(s).extras.total).toBe(12);
  });

  it('BL-06 bye boundary / leg-bye boundary: 4 extras, strike stays, chip is an extra (not a batter four)', () => {
    const s = mk();
    ok(s, { extra: 'bye', runs: 4, boundary: true });
    expect(ballClass(last(s))).toBe('extra');
    ok(s, { extra: 'legbye', runs: 4, boundary: true });
    expect(sm(s).runs).toBe(8);
    expect(bat(s, '0-0').fours).toBe(0);
    expect(inn(s).striker).toBe('0-0');
  });

  it('BL-07 run out while taking a bye: runs completed count as byes, no bowler credit', () => {
    const s = mk();
    ok(s, { extra: 'bye', runs: 1, wicket: wk('run out', '0-0', '1-10') });
    expect(sm(s).extras.byes).toBe(1);
    expect(sm(s).wickets).toBe(1);
    expect(bowl(s, '1-0').wickets).toBe(0);
    expect(chipText(last(s))).toBe('W+1B');
  });

  it('BL-08 a bye / leg bye needs at least 1 run (0 is a dot ball) unless a run out happened', () => {
    const s = mk();
    refused(s, { extra: 'bye', runs: 0 }, 'at least 1');
    refused(s, { extra: 'legbye', runs: 0 }, 'at least 1');
    ok(s, { extra: 'legbye', runs: 0, wicket: wk('run out', '0-1', '1-4') });
  });

  it('BL-09 byes and leg byes do not spoil a maiden', () => {
    const s = mk();
    dots(s, 4);
    ok(s, { extra: 'bye', runs: 1 });
    ok(s, { extra: 'legbye', runs: 1 });
    expect(bowl(s, '1-0').maidens).toBe(1);
    expect(bowl(s, '1-0').runs).toBe(0);
  });

  it('BL-10 bowled / caught / lbw cannot be combined with byes (score them as a normal ball)', () => {
    const s = mk();
    refused(s, { extra: 'bye', runs: 1, wicket: wk('bowled', '0-0') }, 'not allowed');
    refused(s, { extra: 'legbye', runs: 1, wicket: wk('lbw', '0-0') }, 'not allowed');
  });
});

/* ================================================================== */
describe('WK dismissals (Laws 32-40)', () => {
  it('WK-01 bowled: striker out, bowler credited, "b <bowler>"', () => {
    const s = mk();
    ok(s, { wicket: wk('bowled', '0-0') });
    expect(bat(s, '0-0').howOut).toBe('b T1P1');
    expect(bowl(s, '1-0').wickets).toBe(1);
    expect(inn(s).striker).toBeNull();
    expect(inn(s).nonStriker).toBe('0-1');
    expect(sm(s).fow[0]).toEqual(jasmine.objectContaining({ n: 1, score: 0, playerId: '0-0', over: '0.1' }));
  });

  it('WK-02 caught: fielder required; new batter comes in at the striker\'s end (Law 18.11)', () => {
    const s = mk();
    ok(s, { runs: 1 }); // 0-1 now on strike
    refused(s, { wicket: wk('caught', '0-1') }, 'fielder');
    ok(s, { wicket: wk('caught', '0-1', '1-5') });
    expect(bat(s, '0-1').howOut).toBe('c T1P6 b T1P1');
    expect(inn(s).striker).toBeNull();
    expect(setNextBatter(s, '0-2')).toBeNull();
    expect(inn(s).striker).toBe('0-2');
    expect(inn(s).nonStriker).toBe('0-0');
  });

  it('WK-03 caught and bowled: "c & b <bowler>"', () => {
    const s = mk();
    ok(s, { wicket: wk('caught', '0-0', '1-0') });
    expect(bat(s, '0-0').howOut).toBe('c & b T1P1');
    expect(bowl(s, '1-0').wickets).toBe(1);
  });

  it('WK-04 lbw', () => {
    const s = mk();
    ok(s, { wicket: wk('lbw', '0-0') });
    expect(bat(s, '0-0').howOut).toBe('lbw b T1P1');
    expect(bowl(s, '1-0').wickets).toBe(1);
  });

  it('WK-05 run out (striker), no run: no bowler credit, fielder named', () => {
    const s = mk();
    ok(s, { wicket: wk('run out', '0-0', '1-7') });
    expect(bat(s, '0-0').howOut).toBe('run out (T1P8)');
    expect(bowl(s, '1-0').wickets).toBe(0);
    expect(inn(s).striker).toBeNull();
  });

  it('WK-06 run out (non-striker)', () => {
    const s = mk();
    ok(s, { wicket: wk('run out', '0-1', '1-7') });
    expect(bat(s, '0-1').out).toBeTrue();
    expect(inn(s).striker).toBe('0-0');
    expect(inn(s).nonStriker).toBeNull();
  });

  it('WK-07 stumped: keeper required, bowler credited', () => {
    const s = mk();
    refused(s, { wicket: wk('stumped', '0-0') }, 'fielder');
    ok(s, { wicket: wk('stumped', '0-0', '1-10') });
    expect(bowl(s, '1-0').wickets).toBe(1);
  });

  it('WK-08 hit wicket', () => {
    const s = mk();
    ok(s, { wicket: wk('hit wicket', '0-0') });
    expect(bowl(s, '1-0').wickets).toBe(1);
  });

  it('WK-09 obstructing the field: either batter, no bowler credit', () => {
    const s = mk();
    ok(s, { wicket: wk('obstructing the field', '0-1') });
    expect(bat(s, '0-1').howOut).toBe('obstructing the field');
    expect(bowl(s, '1-0').wickets).toBe(0);
  });

  it('WK-10 hit the ball twice: striker only, no runs, no bowler credit', () => {
    const s = mk();
    refused(s, { wicket: wk('hit the ball twice', '0-1') }, 'striker');
    refused(s, { runs: 1, wicket: wk('hit the ball twice', '0-0') }, 'No runs');
    ok(s, { wicket: wk('hit the ball twice', '0-0') });
    expect(bowl(s, '1-0').wickets).toBe(0);
    expect(sm(s).wickets).toBe(1);
  });

  it('WK-11 timed out: the incoming batter is out without facing, no bowler credit', () => {
    const s = mk();
    ok(s, { wicket: wk('bowled', '0-0') });
    expect(timedOutBatter(s, '0-2')).toBeNull();
    expect(bat(s, '0-2').howOut).toBe('timed out');
    expect(bat(s, '0-2').balls).toBe(0);
    expect(sm(s).wickets).toBe(2);
    expect(bowl(s, '1-0').wickets).toBe(1);
    expect(eligibleBatters(s, inn(s))).not.toContain('0-2');
  });

  it('WK-12 retired hurt: not a wicket, may come back; a new partnership starts', () => {
    const s = mk();
    ok(s, { runs: 2 });
    expect(retireBatter(s, '0-0', 'hurt')).toBeNull();
    expect(sm(s).wickets).toBe(0);
    expect(sm(s).fow.length).toBe(0);
    expect(sm(s).partnershipRuns).toBe(0);
    expect(eligibleBatters(s, inn(s))).toContain('0-0');
    expect(setNextBatter(s, '0-2')).toBeNull();
    ok(s, { runs: 1 });
    expect(sm(s).partnershipRuns).toBe(1);
  });

  it('WK-13 retired out: counts as a wicket, no bowler credit', () => {
    const s = mk();
    expect(retireBatter(s, '0-1', 'out')).toBeNull();
    expect(sm(s).wickets).toBe(1);
    expect(bat(s, '0-1').howOut).toBe('retired out');
    expect(eligibleBatters(s, inn(s))).not.toContain('0-1');
  });

  it('WK-14 wicket with completed runs: run out going for the 3rd after 2 runs', () => {
    const s = mk();
    ok(s, { runs: 2, wicket: wk('run out', '0-0', '1-3') });
    expect(sm(s).runs).toBe(2);
    expect(bat(s, '0-0').runs).toBe(2);
    expect(chipText(last(s))).toBe('W+2');
  });

  it('WK-15 wicket on the last ball of an over: the not-out batter takes strike next over', () => {
    const s = mk();
    dots(s, 5);
    ok(s, { wicket: wk('bowled', '0-0') });
    expect(inn(s).bowler).toBeNull();
    expect(inn(s).striker).toBe('0-1');
    expect(inn(s).nonStriker).toBeNull();
    expect(setNextBatter(s, '0-2')).toBeNull();
    expect(inn(s).nonStriker).toBe('0-2');
  });

  it('WK-16 last wicket: innings all out', () => {
    const s = mk({ playersPerSide: 3 });
    ok(s, { wicket: wk('bowled', '0-0') });
    expect(setNextBatter(s, '0-2')).toBeNull();
    ok(s, { wicket: wk('bowled', '0-2') });
    expect(inn(s).closed).toBeTrue();
    expect(inn(s).closeReason).toBe('All out');
    expect(s.pending).toBe('next-innings');
  });

  it('WK-17 bowled / caught / lbw / stumped / hit wicket only apply to the striker', () => {
    const s = mk();
    for (const t of ['bowled', 'lbw', 'hit wicket'] as DismissalType[]) refused(s, { wicket: wk(t, '0-1') }, 'striker');
    refused(s, { wicket: wk('caught', '0-1', '1-2') }, 'striker');
    refused(s, { wicket: wk('stumped', '0-1', '1-10') }, 'striker');
  });

  it('WK-18 the dismissed batter must be at the crease; no new batter twice', () => {
    const s = mk();
    refused(s, { wicket: wk('run out', '0-5', '1-3') }, 'crease');
    ok(s, { wicket: wk('bowled', '0-0') });
    expect(setNextBatter(s, '0-0')).not.toBeNull();
    expect(recordBall(s, { extra: 'none', runs: 0 })).toContain('batter');
    expect(setNextBatter(s, '0-2')).toBeNull();
    expect(setNextBatter(s, '0-3')).not.toBeNull();
  });
});

/* ================================================================== */
describe('OV overs and innings', () => {
  it('OV-01 a bowler cannot bowl two overs in a row', () => {
    const s = mk();
    dots(s, 6);
    expect(setBowler(s, '1-0')).toContain('consecutive');
    expect(setBowler(s, '1-1')).toBeNull();
  });

  it('OV-02 bowler quota: 10-over innings = 2 overs each', () => {
    const s = mk({ oversPerInnings: 10 });
    dots(s, 6); // 1-0
    nextOver(s, '1-1');
    dots(s, 6);
    nextOver(s, '1-0');
    dots(s, 6); // 1-0 has 2 overs
    nextOver(s, '1-1');
    dots(s, 6);
    expect(setBowler(s, '1-0')).toContain('at most 2');
  });

  it('OV-03 maiden: 6 dots = maiden; a wide or no-ball spoils it', () => {
    const s = mk();
    dots(s, 6);
    expect(bowl(s, '1-0').maidens).toBe(1);
    nextOver(s, '1-1');
    ok(s, { extra: 'wide' });
    dots(s, 6);
    expect(bowl(s, '1-1').maidens).toBe(0);
  });

  it('OV-04 overs completed close the innings; target = runs + 1', () => {
    const s = mk({ oversPerInnings: 1 });
    ok(s, { runs: 4, boundary: true });
    dots(s, 5);
    expect(inn(s).closeReason).toBe('Overs completed');
    expect(startNextInnings(s)).toBeNull();
    expect(inn(s).target).toBe(5);
    expect(inn(s).battingTeam).toBe(1);
  });

  it('OV-05 manual end of innings', () => {
    const s = mk();
    ok(s, { runs: 3 });
    expect(endInnings(s, 'Innings closed')).toBeNull();
    expect(inn(s).closed).toBeTrue();
    expect(s.pending).toBe('next-innings');
    expect(recordBall(s, { extra: 'none', runs: 0 })).not.toBeNull();
  });

  it('OV-06 second innings starts clean: new openers, its own totals and bowlers', () => {
    const s = chase(20);
    const a = summarize(s, s.innings[0]);
    expect(a.runs).toBe(20);
    expect(sm(s).runs).toBe(0);
    expect(sm(s).legalBalls).toBe(0);
    expect(sm(s).bowlers.map((b) => b.id)).toEqual([]);
    expect(inn(s).target).toBe(21);
    ok(s, { runs: 1 });
    expect(bowl(s, '0-0').runs).toBe(1);
    expect(summarize(s, s.innings[0]).runs).toBe(20);
  });

  it('OV-07 penalty runs (5) go to extras, not to a batter or bowler', () => {
    const s = mk();
    expect(recordPenalty(s)).toBeNull();
    expect(sm(s).runs).toBe(5);
    expect(sm(s).extras.penalty).toBe(5);
    expect(sm(s).legalBalls).toBe(0);
  });
});

/* ================================================================== */
describe('RS results', () => {
  it('RS-01 team batting first wins by runs', () => {
    const s = chase(20, { oversPerInnings: 1 });
    ok(s, { runs: 4, boundary: true });
    dots(s, 5);
    expect(s.phase).toBe('finished');
    expect(s.result).toBe('Alpha won by 16 runs');
    expect(s.winner).toBe(0);
  });

  it('RS-02 chasing team wins by wickets with a boundary (all 6 runs count, Law 16.6)', () => {
    const s = chase(10);
    ok(s, { runs: 6, boundary: true });
    ok(s, { wicket: wk('bowled', '1-0') });
    expect(setNextBatter(s, '1-2')).toBeNull();
    ok(s, { runs: 6, boundary: true });
    expect(sm(s).runs).toBe(12);
    expect(s.result).toBe('Bravo won by 9 wickets');
  });

  it('RS-03 tie: Super Over offered; Super Over decides the winner', () => {
    const s = chase(6, { oversPerInnings: 1 });
    ok(s, { runs: 6, boundary: true });
    dots(s, 5);
    expect(s.phase).toBe('live');
    expect(s.pending).toBe('super-over');
    expect(startNextInnings(s)).toBeNull();
    expect(inn(s).kind).toBe('super');
    expect(inn(s).battingTeam).toBe(1);
    expect(inn(s).maxWickets).toBe(2);
    expect(setOpeners(s, '1-0', '1-1', '0-0')).toBeNull();
    ok(s, { runs: 4, boundary: true });
    dots(s, 5);
    expect(s.pending).toBe('next-innings');
    expect(startNextInnings(s)).toBeNull();
    expect(inn(s).target).toBe(5);
    expect(setOpeners(s, '0-0', '0-1', '1-0')).toBeNull();
    ok(s, { runs: 6, boundary: true });
    expect(s.phase).toBe('finished');
    expect(s.result).toBe('Match tied. Alpha won the Super Over');
  });

  it('RS-04 tie called without a Super Over', () => {
    const s = chase(6, { oversPerInnings: 1 });
    ok(s, { runs: 6, boundary: true });
    dots(s, 5);
    expect(endMatch(s, 'tie')).toBeNull();
    expect(s.result).toBe('Match tied');
    expect(s.winner).toBeNull();
  });

  for (const [extra, src, label] of [['bye', undefined, 'byes'], ['legbye', undefined, 'leg byes'], ['noball', 'bye', 'no-ball + bye']] as const) {
    it(`RS-05 winning runs from ${label}`, () => {
      const s = chase(0);
      ok(s, { extra, runs: 1, runsSource: src });
      expect(s.phase).toBe('finished');
      expect(s.winner).toBe(1);
    });
  }

  it('RS-06 last-ball win', () => {
    const s = chase(5, { oversPerInnings: 1 });
    dots(s, 5);
    expect(s.phase).toBe('live');
    ok(s, { runs: 6, boundary: true });
    expect(s.result).toBe('Bravo won by 10 wickets');
  });

  it('RS-07 last-wicket win (one wicket left)', () => {
    const s = chase(3, { playersPerSide: 3 });
    ok(s, { wicket: wk('bowled', '1-0') });
    expect(setNextBatter(s, '1-2')).toBeNull();
    ok(s, { runs: 4, boundary: true });
    expect(s.result).toBe('Bravo won by 1 wicket');
  });

  it('RS-08 all out short of the target', () => {
    const s = chase(30, { playersPerSide: 3 });
    ok(s, { runs: 4, boundary: true, });
    ok(s, { wicket: wk('bowled', '1-0') });
    expect(setNextBatter(s, '1-2')).toBeNull();
    ok(s, { wicket: wk('lbw', '1-2') });
    expect(s.result).toBe('Alpha won by 26 runs');
  });

  it('RS-09 abandoned / no result', () => {
    const s = mk();
    ok(s, { runs: 1 });
    expect(endMatch(s, 'no-result')).toBeNull();
    expect(s.phase).toBe('finished');
    expect(s.result).toBe('No result');
    expect(s.winner).toBeNull();
  });

  it('RS-10 rain revision (DLS): reduced overs and revised target', () => {
    const s = chase(40);
    expect(reviseInnings(s, 2, 25)).toBeNull();
    expect(inn(s).oversLimit).toBe(2);
    expect(inn(s).target).toBe(25);
    dots(s, 12);
    expect(s.result).toBe('Alpha won by 24 runs (DLS method)');
  });

  it('RS-11 nothing can be scored after the match has finished', () => {
    const s = chase(0);
    ok(s, { runs: 1 });
    expect(s.phase).toBe('finished');
    expect(recordBall(s, { extra: 'none', runs: 0 })).not.toBeNull();
    expect(recordPenalty(s)).not.toBeNull();
    expect(endMatch(s, 'tie')).not.toBeNull();
  });
});

/* ================================================================== */
describe('ED edit a delivery', () => {
  it('ED-01 change the last ball from 1 to 2: totals and strike follow', () => {
    const s = mk();
    ok(s, { runs: 1 });
    expect(inn(s).striker).toBe('0-1');
    expect(editBall(s, 0, { extra: 'none', runs: 2 })).toBeNull();
    expect(sm(s).runs).toBe(2);
    expect(bat(s, '0-0').runs).toBe(2);
    expect(inn(s).striker).toBe('0-0');
  });

  it('ED-02 change an earlier ball: later balls keep who faced them, all totals recalculated', () => {
    const s = mk();
    ok(s, { runs: 2 });
    ok(s, { runs: 4, boundary: true });
    ok(s, { runs: 1 });
    expect(editBall(s, 0, { extra: 'legbye', runs: 2 })).toBeNull();
    expect(sm(s).runs).toBe(7);
    expect(bat(s, '0-0').runs).toBe(5);
    expect(bowl(s, '1-0').runs).toBe(5);
    expect(sm(s).extras.legbyes).toBe(2);
    expect(inn(s).deliveries.map((d) => d.striker)).toEqual(['0-0', '0-0', '0-0']);
    expect(inn(s).striker).toBe('0-1');
  });

  it('ED-03 change a wide: 1WD to 3WD', () => {
    const s = mk();
    ok(s, { extra: 'wide' });
    ok(s);
    expect(editBall(s, 0, { extra: 'wide', runs: 2 })).toBeNull();
    expect(sm(s).extras.wides).toBe(3);
    expect(bowl(s, '1-0').runs).toBe(3);
    expect(chipText(inn(s).deliveries[0])).toBe('3WD');
  });

  it('ED-04 change no-ball runs from the bat to leg byes', () => {
    const s = mk();
    ok(s, { extra: 'noball', runs: 2, runsSource: 'bat' });
    expect(editBall(s, 0, { extra: 'noball', runs: 2, runsSource: 'legbye' })).toBeNull();
    expect(bat(s, '0-0').runs).toBe(0);
    expect(sm(s).extras.legbyes).toBe(2);
    expect(bowl(s, '1-0').runs).toBe(1);
  });

  it('ED-05 a legal ball cannot become a wide (the overs would move) and the reverse', () => {
    const s = mk();
    ok(s);
    ok(s, { extra: 'wide' });
    const before = JSON.stringify(s);
    expect(editBall(s, 0, { extra: 'wide', runs: 0 })).toContain('Undo');
    expect(editBall(JSON.parse(before), 1, { extra: 'none', runs: 0 })).toContain('Undo');
  });

  it('ED-06 an edit that makes a later dismissal impossible is refused (wide -> no-ball before a bowled)', () => {
    const s = mk();
    ok(s, { extra: 'wide' });
    ok(s, { wicket: wk('bowled', '0-0') });
    expect(editBall(s, 0, { extra: 'noball', runs: 0 })).toContain('free hit');
  });

  it('ED-07 an edit that would reach the target before later balls is refused', () => {
    const s = chase(5);
    ok(s, { runs: 1 });
    ok(s, { runs: 1 });
    expect(editBall(s, 0, { extra: 'none', runs: 6, boundary: true })).toContain('ends the innings');
  });

  it('ED-08 the batter sent in and the bowler chosen after the last ball are kept', () => {
    const s = mk();
    dots(s, 5);
    ok(s, { wicket: wk('bowled', '0-0') });
    expect(setNextBatter(s, '0-2')).toBeNull();
    expect(setBowler(s, '1-1')).toBeNull();
    expect(editBall(s, 2, { extra: 'none', runs: 1 })).toBeNull();
    expect(inn(s).bowler).toBe('1-1');
    expect([inn(s).striker, inn(s).nonStriker].sort()).toEqual(['0-1', '0-2']);
    expect(sm(s).runs).toBe(1);
  });

  it('ED-09 runs on a run-out ball can be corrected; the wicket stays', () => {
    const s = mk();
    ok(s, { runs: 1, wicket: wk('run out', '0-0', '1-3') });
    expect(editBall(s, 0, { extra: 'none', runs: 2 })).toBeNull();
    expect(sm(s).runs).toBe(2);
    expect(sm(s).wickets).toBe(1);
    expect(last(s).wicket?.playerOutId).toBe('0-0');
  });
});

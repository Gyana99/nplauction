import { newMatch, recordBall, setOpeners, setBowler, setNextBatter, startNextInnings, current, eligibleBatters, eligibleBowlers, matchSummary } from 'scoring/engine';
import { BallInput, MatchSetup } from 'scoring/models';
declare const process: any; declare const Buffer: any;
const [a, b] = JSON.parse(Buffer.from(process.argv[2], 'base64').toString()) as [{ name: string; ids: number[] }, { name: string; ids: number[] }];
const setup: MatchSetup = { title: 'IT test', venue: 'Test ground', date: '2026-12-10', format: 'CUSTOM', oversPerInnings: 2, days: 1, oversPerDay: 90, playersPerSide: 3,
  teams: [a, b].map((t) => ({ name: t.name, players: t.ids.map((id) => ({ id: 'p' + id, name: 'X' + id })) })) as any, tossWinner: 0, tossDecision: 'bat' };
const s = newMatch(setup);
const out: any[] = [];
const snap = (tag: string) => out.push({ tag, state: JSON.parse(JSON.stringify(s)), summary: matchSummary(s) });
snap('start');
const ok = (e: string | null) => { if (e) throw new Error(e); };
const ball = (inp: Partial<BallInput>) => {
  const inn = current(s)!;
  if (!inn.striker && !inn.nonStriker) { const el = eligibleBatters(s, inn); ok(setOpeners(s, el[0], el[1], eligibleBowlers(s, inn)[0])); }
  if (!inn.striker || !inn.nonStriker) ok(setNextBatter(s, eligibleBatters(s, inn)[0]));
  if (!inn.bowler) ok(setBowler(s, eligibleBowlers(s, inn)[0]));
  // w: 1 = bowled, or a dismissal type; f: engine id of the fielder (catcher / keeper).
  const wv = (inp as any).w;
  const w = wv ? { type: (wv === 1 ? 'bowled' : wv) as any, playerOutId: inn.striker!, fielderId: (inp as any).f ?? null } : undefined;
  ok(recordBall(s, { extra: 'none', runs: 0, ...inp, w: undefined, f: undefined, ...(w ? { wicket: w } : {}) } as BallInput));
};
// Innings 1 (team A): 4 1 6 0 W 2 | wd 1 0 4 1 1  => 21/1 in 2 overs
[{ runs: 4, boundary: true }, { runs: 1 }, { runs: 6, boundary: true }].forEach(ball);
snap('mid1');
[{ runs: 0 }, { w: 1 }, { runs: 2 }, { extra: 'wide', runs: 0 }, { runs: 1 }, { runs: 0 }, { runs: 4, boundary: true }, { runs: 1 }, { runs: 1 }, { runs: 1 }].forEach(ball as any);
snap('end1');
console.error(s.phase, s.pending, s.innings.length, s.innings.map((i:any)=>[i.closed,i.deliveries.length]));
if (s.pending) ok(startNextInnings(s));
// Innings 2 (team B): caught (by team A's 2nd player) and stumped (by team A's 3rd player) => all out
[{ runs: 1 }, { w: 'caught', f: 'p' + a.ids[1] }, { runs: 0 }, { w: 'stumped', f: 'p' + a.ids[2] }].forEach(ball as any);
snap('final');
console.log(JSON.stringify(out));

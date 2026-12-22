import { CompletedMatch, Fixture, LiveMatch, LiveScoreLine } from '../../../core/models/models';
import { parseDate, teamScores } from './match-utils';

/** What the /live listing card shows: status, two teams with logo and score, one message. Nothing else. */
export interface MatchCardTeam {
  name: string;
  short: string | null;
  logo: string | null;
  /** "45/1" per innings ("120/4 & 85/2" in multi-innings games); empty = has not batted. */
  scores: { runs: number; wickets: number; overs: string }[];
  /** Shown instead of a score: "Yet to bat" (live), nothing for upcoming. */
  note: string | null;
  batting: boolean;
  winner: boolean;
}

export type MatchCardStatus = 'live' | 'upcoming' | 'completed';

export interface MatchCard {
  key: string;
  status: MatchCardStatus;
  /** Badge text: Live, Upcoming, Completed, Tied, Abandoned, No result. */
  statusLabel: string;
  teams: [MatchCardTeam, MatchCardTeam];
  message: string;
  /** Colour of the message: live situation, result with a winner, neutral. */
  tone: 'live' | 'win' | 'neutral';
  /** Detail page; null when there is no scorecard to open. */
  link: string[] | null;
  query: Record<string, string> | null;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "Team A won the toss and elected to bat." */
export function tossMessage(teams: (string | null)[] | undefined, toss: { winner: number; decision: string } | null | undefined): string | null {
  if (!teams || !toss || (toss.winner !== 0 && toss.winner !== 1) || !teams[toss.winner]) return null;
  return `${teams[toss.winner]} won the toss and elected to ${toss.decision === 'bowl' ? 'bowl' : 'bat'}.`;
}

/** Side (0/1) that bats first, from the toss: the winner bats if they chose to bat, otherwise the other side. */
export function battingFirstSide(toss: { winner: number; decision: string } | null | undefined): 0 | 1 | null {
  if (!toss || (toss.winner !== 0 && toss.winner !== 1)) return null;
  return (toss.decision === 'bowl' ? 1 - toss.winner : toss.winner) as 0 | 1;
}

const total = (lines: LiveScoreLine[]) => lines.reduce((n, l) => n + l.runs, 0);

function scoreRows(lines: LiveScoreLine[]): MatchCardTeam['scores'] {
  return lines.map((l) => ({ runs: l.runs, wickets: l.wickets, overs: l.overs }));
}

/** The one situation line for a match in progress. */
export function liveMessage(m: LiveMatch): string {
  const names = m.teams ?? [m.teamA?.name ?? null, m.teamB?.name ?? null];
  const l = m.live;
  const toss = tossMessage(names, m.toss);
  const scores = m.summary?.scores ?? [];
  if (!l || !scores.length) return toss ?? 'Match about to start';

  const batting = names[l.battingSide] ?? 'Batting side';
  const fielding = names[l.bowlingSide] ?? 'Fielding side';

  if (l.pending === 'super-over') return 'Scores level · Super Over to follow';
  if (l.pending) {
    // Innings over, next one not started. Limited overs: the side that just bowled chases runs + 1.
    if (scores.length === 1 && l.pending === 'next-innings' && !/test/i.test(m.format ?? '')) return `Innings break · ${fielding} need ${l.runs + 1} to win`;
    return 'Innings break';
  }
  if (l.target !== null && l.runsNeeded !== null) {
    if (l.runsNeeded <= 0) return `${batting} have reached the target`;
    const balls = l.ballsRemaining !== null ? ` from ${plural(l.ballsRemaining, 'ball')}` : '';
    return `${batting} need ${plural(l.runsNeeded, 'run')}${balls}`;
  }
  // Multi-innings match (no target yet): lead / trail once both sides have batted.
  const own = teamScores(scores, batting);
  const other = teamScores(scores, fielding);
  if (own.length && other.length) {
    const diff = total(own) - total(other);
    if (diff === 0) return 'Scores level';
    return `${batting} ${diff > 0 ? 'lead' : 'trail'} by ${plural(Math.abs(diff), 'run')}`;
  }
  return toss ?? `${l.inningsLabel} in progress`;
}

export function cardFromLive(m: LiveMatch): MatchCard {
  const names = m.teams ?? [m.teamA?.name ?? m.summary?.scores[0]?.team ?? null, m.teamB?.name ?? null];
  const refs = [m.teamA, m.teamB];
  const current = m.summary?.scores.find((s) => s.current)?.team;
  const battingSide = m.live?.battingSide ?? (current ? (names[1] === current ? 1 : 0) : battingFirstSide(m.toss));
  const teams = [0, 1].map((i) => {
    const scores = scoreRows(teamScores(m.summary?.scores, names[i]));
    return {
      name: names[i] || 'TBA',
      short: refs[i]?.short ?? null,
      logo: refs[i]?.logo ?? null,
      scores,
      note: scores.length ? null : 'Yet to bat',
      batting: battingSide === i,
      winner: false,
    };
  }) as [MatchCardTeam, MatchCardTeam];
  return { key: m.id, status: 'live', statusLabel: 'Live', teams, message: liveMessage(m), tone: 'live', link: ['/live', m.id], query: null };
}

const OUTCOME_LABEL: Record<string, string> = { won: 'Completed', tied: 'Tied', no_result: 'No result', abandoned: 'Abandoned', live: 'Live' };
const OUTCOME_TEXT: Record<string, string> = { tied: 'Match tied', no_result: 'No result', abandoned: 'Match abandoned' };

export function cardFromCompleted(m: CompletedMatch): MatchCard {
  const refs = [m.teamA, m.teamB];
  const teams = [0, 1].map((i) => {
    const name = m.teams[i] ?? refs[i]?.name ?? null;
    return {
      name: name || 'TBA',
      short: refs[i]?.short ?? null,
      logo: refs[i]?.logo ?? null,
      scores: scoreRows(teamScores(m.summary?.scores, name)),
      note: null,
      batting: false,
      winner: m.winnerSide === i,
    };
  }) as [MatchCardTeam, MatchCardTeam];
  const message = m.result || OUTCOME_TEXT[m.outcome] || (m.winnerName && m.margin ? `${m.winnerName} won by ${m.margin}` : 'Result not recorded');
  return {
    key: m.id ?? `f${m.fixtureId}`,
    status: 'completed',
    statusLabel: OUTCOME_LABEL[m.outcome] ?? 'Completed',
    teams,
    message,
    tone: m.winnerSide !== null ? 'win' : 'neutral',
    link: m.hasScorecard && m.id ? ['/live', m.id] : null,
    query: m.hasScorecard && m.id ? { from: 'completed' } : null,
  };
}

const DATE_FMT = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const TIME_FMT = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });

export function cardFromFixture(f: Fixture): MatchCard {
  const d = parseDate(f.match_date);
  const when = d ? `${DATE_FMT.format(d)} · ${TIME_FMT.format(d).toUpperCase()}` : null;
  const team = (name: string | null, short: string | null, logo: string | null): MatchCardTeam =>
    ({ name: name || 'TBA', short, logo, scores: [], note: null, batting: false, winner: false });
  return {
    key: `f${f.id}`,
    status: 'upcoming',
    statusLabel: 'Upcoming',
    teams: [team(f.team_a_name, f.team_a_short, f.team_a_logo), team(f.team_b_name, f.team_b_short, f.team_b_logo)],
    message: when ? `Starts ${when}` : 'Date to be announced',
    tone: 'neutral',
    link: f.runcount_match_id ? ['/live', f.runcount_match_id] : null,
    query: null,
  };
}

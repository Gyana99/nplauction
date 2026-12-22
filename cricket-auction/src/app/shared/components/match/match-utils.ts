import { LiveScoreLine } from '../../../core/models/models';

/** Innings scores of one team, e.g. "98/10 (6.3)" or "120/4 & 85/2" in multi-innings games. */
export function teamScores(scores: LiveScoreLine[] | undefined, team: string | null | undefined): LiveScoreLine[] {
  if (!scores || !team) return [];
  return scores.filter((s) => s.team === team && !/super/i.test(s.label));
}

/** Super-over lines, shown separately under the main scores. */
export function superOverScores(scores: LiveScoreLine[] | undefined): LiveScoreLine[] {
  return (scores ?? []).filter((s) => /super/i.test(s.label));
}

/** Date from "2026-12-18" / "2026-12-18 17:28:00" / ISO; null when it cannot be read (DatePipe would throw). */
export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2} \d/.test(value) ? value.replace(' ', 'T') : value);
  return isNaN(d.getTime()) ? null : d;
}

export function tossText(teams: (string | null)[] | undefined, toss: { winner: number; decision: string } | undefined | null): string | null {
  if (!teams || !toss || (toss.winner !== 0 && toss.winner !== 1) || !teams[toss.winner]) return null;
  return `${teams[toss.winner]} won the toss and chose to ${toss.decision === 'bowl' ? 'bowl' : 'bat'} first`;
}

export function economy(runs: number, overs: string): string {
  const [o, b] = overs.split('.').map(Number);
  const balls = (o || 0) * 6 + (b || 0);
  return balls ? ((runs * 6) / balls).toFixed(2) : '-';
}

export function strikeRate(runs: number, balls: number): string {
  return balls ? ((runs * 100) / balls).toFixed(1) : '-';
}

/** "NPL 2026" + 2026 → "NPL 2026"; "Premier Cup" + 2026 → "Premier Cup · 2026". */
export function tournamentLabel(name: string | null | undefined, season: number | null | undefined): string {
  if (!name) return 'Friendly match';
  return season && !name.includes(String(season)) ? `${name} · ${season}` : name;
}

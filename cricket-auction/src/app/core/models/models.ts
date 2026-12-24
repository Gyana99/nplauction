/** Row shape returned today by POST /allplyer (player_registration table). */
export interface PlayerRow {
  id: number;
  name: string | null;
  mobile_no: string | null;
  age: number;
  photo: string | null;
  base_price: number;
  occupied_price: number;
  status: number; // 0 pending, 1 approved, 2 rejected (Phase 3)
  team: number;
  type_of_player: string;
  player_roll: string | null;
  created_at: string | null;
  // Columns added in Phase 3 (may be missing on older rows / older API).
  registration_no?: string | null;
  batting_style?: string | null;
  bowling_style?: string | null;
  previous_team?: string | null;
  previous_tournament?: string | null;
  prev_runs?: number | null;
  prev_wickets?: number | null;
  prev_matches?: number | null;
  highest_score?: string | null;
  batting_avg?: number | null;
  best_bowling?: string | null;
  bowling_avg?: number | null;
  district?: string | null;
  state?: string | null;
  auction_status?: 'sold' | 'unsold' | null;
}

/** GET /public/fixtures row. */
export interface Fixture {
  id: number;
  match_no: number;
  stage: string;
  team_a_id: number;
  team_b_id: number;
  team_a_name: string | null;
  team_a_short: string | null;
  team_a_logo: string | null;
  team_b_name: string | null;
  team_b_short: string | null;
  team_b_logo: string | null;
  venue: string | null;
  match_date: string;
  status: 'scheduled' | 'live' | 'completed' | 'abandoned';
  result_text: string | null;
  winner_team_id: number | null;
  winner_name: string | null;
  runcount_match_id: string | null;
}

/** What the public site is allowed to show about a player — never contact details. */
export interface PublicPlayer {
  id: number;
  registrationNo: string | null;
  name: string;
  age: number;
  photoUrl: string | null;
  type: string;
  battingStyle: string | null;
  bowlingStyle: string | null;
  previousTeam: string | null;
  /** Season the runs/wickets below are from (e.g. 'NPL 2026'); null when not given. */
  previousTournament: string | null;
  matches: number | null;
  runs: number | null;
  wickets: number | null;
  highestScore: string | null;
  battingAvg: number | null;
  bestBowling: string | null;
  bowlingAvg: number | null;
  location: string | null;
  basePrice: number;
  soldPrice: number;
  teamId: number;
}

export interface Team {
  id: number;
  team_name: string;
  short_name: string;
  amount: number;
  logo: string | null;
  woner_name: string | null; // column name as in the existing DB
  woner_image: string | null;
  owner_designation?: string | null;
  tagline?: string | null;
  status: number;
  /** From GET /public/teams. */
  players?: number;
  spent?: number;
}

export interface ApiList<T> {
  status: boolean;
  message?: string;
  data: T[];
}

/* ---- Live scoring (GET /public/live, /public/live/{id}, /public/points-table) ---- */

export interface LiveScoreLine { team: string; label: string; runs: number; wickets: number; overs: string; current: boolean }

export interface MatchTeamRef { id: number; name: string | null; short: string | null; logo: string | null }

/** A ball in a "recent balls" / "this over" strip. */
export interface BallChip { label: string; extra: string | null; runs: number; boundary: boolean; wicket: boolean; legal: boolean; overNo?: number }
export interface LiveBatter { name: string; runs: number; balls: number; fours: number; sixes: number }
export interface LiveBowler { name: string; overs: string; maidens: number; runs: number; wickets: number }
/** Server-derived context of the innings in progress (GET /public/live, /public/live/{id}). */
export interface LiveContext {
  inningsLabel: string; battingSide: 0 | 1; bowlingSide: 0 | 1; runs: number; overs: string;
  currentRunRate: number; target: number | null; runsNeeded: number | null; ballsRemaining: number | null; requiredRunRate: number | null;
  striker: LiveBatter | null; nonStriker: LiveBatter | null; bowler: LiveBowler | null;
  partnership?: { runs: number; balls: number } | null;
  recentBalls: BallChip[]; thisOver: BallChip[]; pending: string | null;
}

export interface LiveMatch {
  id: string;
  tournamentId?: number | null;
  tournamentName: string | null;
  season?: number | null;
  fixtureId: number | null;
  fixtureDate?: string | null;
  matchNo: number | null;
  stage: string | null;
  teamA?: MatchTeamRef | null;
  teamB?: MatchTeamRef | null;
  title: string;
  venue: string;
  matchDate: string;
  format: string;
  status: 'live' | 'finished';
  result: string | null;
  winnerTeamId?: number | null;
  tossWinnerTeamId?: number | null;
  tossDecision?: 'bat' | 'bowl' | null;
  summary: { scores: LiveScoreLine[] };
  updatedAt: string;
  version: number;
  /** Live matches only (list endpoint). */
  teams?: [string, string];
  toss?: { winner: number; decision: 'bat' | 'bowl' };
  live?: LiveContext | null;
}

export interface ScoreBatRow { player_id: number | null; name: string; runs: number; balls: number; fours: number; sixes: number; is_out: number; how_out: string }
export interface ScoreBowlRow { player_id: number | null; name: string; overs: string; maidens: number; runs: number; wickets: number; wides: number; noballs: number }
export interface FowRow { n: number; score: number; name: string; over: string }
export interface PartnershipRow { wicket: number; batter1: string | null; batter1Runs: number; batter2: string | null; batter2Runs: number; runs: number; balls: number; unbroken: boolean; retired: boolean }
export interface CommentaryRow extends BallChip { over: string; bowler: string; batter: string; text: string; score: string }
export interface ScoreInnings {
  no: number; label: string; kind: string; battingSide: number; runs: number; wickets: number; overs: string; runRate: number;
  target: number | null; oversLimit: number | null; closed: boolean; closeReason: string | null;
  extras: { wides: number; noballs: number; byes: number; legbyes: number; penalty: number };
  batting: ScoreBatRow[]; bowling: ScoreBowlRow[];
  fallOfWickets?: FowRow[]; partnerships?: PartnershipRow[]; commentary?: CommentaryRow[]; commentaryTruncated?: boolean;
}
export interface LiveBall { extra: string | null; runs: number; boundary: boolean; wicket: boolean; legal: boolean }

/** Best batsman / bowler of a match, chosen on the server from the scorecard. */
export interface BestBatsman { playerId: number | null; name: string; team: string | null; photo: string | null; runs: number; balls: number; fours: number; sixes: number; notOut: boolean; strikeRate: number }
export interface BestBowler { playerId: number | null; name: string; team: string | null; photo: string | null; overs: string; balls: number; maidens: number; runs: number; wickets: number; economy: number }
export interface XiPlayer { playerId: number | null; name: string; photo: string | null; role: string | null; captain: boolean; sub: boolean }
export type MatchOutcome = 'won' | 'tied' | 'no_result' | 'abandoned' | 'live';

export interface LiveMatchDetail extends LiveMatch {
  teams: [string, string];
  toss: { winner: number; decision: 'bat' | 'bowl' };
  current: { striker: string | null; nonStriker: string | null; bowler: string | null; thisOver: LiveBall[] } | null;
  scorecard: ScoreInnings[];
  live?: LiveContext | null;
  oversPerInnings?: number | null;
  winnerSide?: 0 | 1 | null;
  margin?: string | null;
  outcome?: MatchOutcome;
  bestBatsman?: BestBatsman | null;
  bestBowler?: BestBowler | null;
  playingXi?: [XiPlayer[], XiPlayer[]];
}

/** GET /public/results row: a completed (or abandoned) match. id is null when the match was never scored. */
export interface CompletedMatch extends Omit<LiveMatch, 'id' | 'status' | 'teams' | 'toss' | 'live'> {
  id: string | null;
  status: 'finished' | 'abandoned';
  teams: [string | null, string | null];
  winnerSide: 0 | 1 | null;
  winnerName: string | null;
  margin: string | null;
  outcome: MatchOutcome;
  hasScorecard: boolean;
  bestBatsman: BestBatsman | null;
  bestBowler: BestBowler | null;
}
export interface PageMeta { page: number; perPage: number; total: number; lastPage: number }
export interface ResultsFilter { tournament_id?: number | null; season?: number | null; team_id?: number | null; date?: string | null; page?: number; per_page?: number }

export interface PublicTournament { id: number; name: string; season_year: number; status: string }
export interface StandingRow {
  position: number; team_id: number; team_name: string; short_name: string; logo: string | null;
  played: number; won: number; lost: number; tied: number; no_result: number; points: number; nrr: number;
  runs_for: number; overs_for: string; runs_against: number; overs_against: string; form: ('W' | 'L' | 'T' | 'N')[];
}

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

export interface LiveMatch {
  id: string;
  tournamentName: string | null;
  fixtureId: number | null;
  matchNo: number | null;
  stage: string | null;
  title: string;
  venue: string;
  matchDate: string;
  format: string;
  status: 'live' | 'finished';
  result: string | null;
  summary: { scores: LiveScoreLine[] };
  updatedAt: string;
  version: number;
}

export interface ScoreBatRow { player_id: number | null; name: string; runs: number; balls: number; fours: number; sixes: number; is_out: number; how_out: string }
export interface ScoreBowlRow { player_id: number | null; name: string; overs: string; maidens: number; runs: number; wickets: number; wides: number; noballs: number }
export interface ScoreInnings {
  no: number; label: string; kind: string; battingSide: number; runs: number; wickets: number; overs: string; runRate: number;
  target: number | null; oversLimit: number | null; closed: boolean; closeReason: string | null;
  extras: { wides: number; noballs: number; byes: number; legbyes: number; penalty: number };
  batting: ScoreBatRow[]; bowling: ScoreBowlRow[];
}
export interface LiveBall { extra: string | null; runs: number; boundary: boolean; wicket: boolean; legal: boolean }
export interface LiveMatchDetail extends LiveMatch {
  teams: [string, string];
  toss: { winner: number; decision: 'bat' | 'bowl' };
  current: { striker: string | null; nonStriker: string | null; bowler: string | null; thisOver: LiveBall[] } | null;
  scorecard: ScoreInnings[];
}

export interface PublicTournament { id: number; name: string; season_year: number; status: string }
export interface StandingRow {
  position: number; team_id: number; team_name: string; short_name: string; logo: string | null;
  played: number; won: number; lost: number; tied: number; no_result: number; points: number; nrr: number;
  runs_for: number; overs_for: string; runs_against: number; overs_against: string; form: ('W' | 'L' | 'T' | 'N')[];
}

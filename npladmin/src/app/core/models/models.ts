/** Player row as returned by POST /allplyer (staff only; never includes password_hash). */
export interface Player {
  id: number;
  registration_no: string | null;
  name: string;
  mobile_no: string | null;
  whatsapp_no?: string | null;
  email?: string | null;
  address?: string | null;
  district?: string | null;
  state?: string | null;
  age: number;
  dob?: string | null;
  gender?: string | null;
  photo: string | null;
  base_price: number;
  occupied_price: number;
  auction_status: 'sold' | 'unsold' | null;
  status: number; // 0 pending, 1 approved, 2 rejected
  reject_reason?: string | null;
  team: number;
  type_of_player: string;
  batting_style?: string | null;
  bowling_style?: string | null;
  previous_team?: string | null;
  previous_tournament?: string | null;
  prev_matches?: number | null;
  prev_runs?: number | null;
  highest_score?: string | null;
  batting_avg?: number | null;
  prev_wickets?: number | null;
  best_bowling?: string | null;
  bowling_avg?: number | null;
  experience?: string | null;
  category?: string | null;
  availability?: string | null;
  preferred_position?: string | null;
  emergency_contact?: string | null;
  player_roll: string | null;
  created_at: string | null;
  updated_at?: string | null;
}

export interface Team {
  id: number;
  team_name: string;
  short_name: string;
  amount: number;
  amount_status: number;
  logo: string | null;
  woner_name: string | null; // column name as in the DB
  woner_image: string | null;
  owner_designation?: string | null;
  tagline?: string | null;
  /** '#rrggbb', used as the card accent in the auction presentation. */
  theme_color?: string | null;
  display_order?: number;
  show_in_presentation?: number | boolean;
  status: number;
}

/** Organising committee member (GET /organisers). season_year null = every season. */
export interface Organiser {
  id: number;
  season_year: number | null;
  name: string;
  designation: string;
  phone: string | null;
  photo: string | null;
  display_order: number;
  is_active: number;
  show_in_presentation: number;
}

export interface Fixture {
  id: number;
  tournament_id?: number | null;
  scorer_admin_id?: number | null;
  match_no: number;
  stage: string;
  team_a_id: number;
  team_b_id: number;
  team_a_name?: string | null;
  team_b_name?: string | null;
  venue: string | null;
  match_date: string;
  status: 'scheduled' | 'live' | 'completed' | 'abandoned';
  result_text: string | null;
  winner_team_id: number | null;
  /** Public id of the scored match (score_matches.public_id), set when live scoring starts. */
  runcount_match_id: string | null;
}

export interface BidLog {
  id: number;
  player_id: number;
  player_name: string | null;
  team_id: number | null;
  team_name: string | null;
  amount: number;
  action: 'sold' | 'unsold' | 'undo';
  created_at: string;
}

export type Settings = Record<string, string>;

export interface ApiResult<T = unknown> {
  status: boolean;
  message?: string;
  data?: T;
  errors?: Record<string, string[]>;
}

/** Player state used across pages. */
export type PlayerState = 'pending' | 'rejected' | 'sold' | 'unsold' | 'pool';

export function playerState(p: Player): PlayerState {
  if (Number(p.status) === 0) return 'pending';
  if (Number(p.status) === 2) return 'rejected';
  if (p.auction_status === 'sold') return 'sold';
  if (p.auction_status === 'unsold') return 'unsold';
  return 'pool';
}

export const STATE_LABEL: Record<PlayerState, string> = {
  pending: 'Pending', rejected: 'Rejected', sold: 'Sold', unsold: 'Unsold', pool: 'In pool',
};

/* ---------------- Tournaments, scoring, statistics (Run Count integration) ---------------- */

export interface Tournament {
  id: number;
  name: string;
  season_year: number;
  format: 'T20' | 'ODI' | 'TEST' | 'CUSTOM';
  overs_per_innings: number | null;
  players_per_side: number;
  points_win: number;
  points_tie: number;
  points_nr: number;
  points_loss: number;
  status: 'upcoming' | 'active' | 'completed';
  start_date: string | null;
  end_date: string | null;
  fixtures?: number;
  completed?: number;
  live?: number;
}

export interface StandingRow {
  position: number;
  team_id: number;
  team_name: string;
  short_name: string;
  logo: string | null;
  played: number;
  won: number;
  lost: number;
  tied: number;
  no_result: number;
  points: number;
  nrr: number;
  runs_for: number;
  overs_for: string;
  runs_against: number;
  overs_against: string;
  form: ('W' | 'L' | 'T' | 'N')[];
}

export interface PlayerStats {
  player_id: number;
  registration_no: string | null;
  name: string;
  photo: string | null;
  role: string | null;
  team_id: number;
  team_name: string | null;
  team_short: string | null;
  matches: number;
  batting: { innings: number; runs: number; balls: number; not_outs: number; highest: string; average: number | null;
    strike_rate: number | null; fours: number; sixes: number; fifties: number; hundreds: number; ducks: number };
  bowling: { balls: number; overs: string; runs: number; wickets: number; maidens: number; best: string; average: number | null;
    economy: number | null; strike_rate: number | null; three_fers: number };
}

export interface TeamStats {
  team_id: number;
  team_name: string;
  short_name: string;
  logo: string | null;
  played: number;
  won: number;
  lost: number;
  tied: number;
  no_result: number;
  points: number;
  nrr: number;
  win_pct: number | null;
  runs: number;
  wickets_lost: number;
  run_rate: number | null;
  highest: number | null;
  lowest: number | null;
  wickets_taken: number;
  runs_conceded: number;
  extras_bowled: number;
  fours: number;
  sixes: number;
}

export interface StaffAccount {
  id: number;
  userId: string;
  rollid: number;
  team_id: number;
  team_name: string | null;
}

export interface SquadPlayer {
  id: number;
  registration_no: string | null;
  name: string;
  photo: string | null;
  type_of_player: string;
  batting_style: string | null;
  bowling_style: string | null;
  player_roll: string | null;
}

export interface FixtureSetup {
  fixture: Fixture & { tournament_name: string | null };
  teams: { team: Pick<Team, 'id' | 'team_name' | 'short_name' | 'logo'>; squad: SquadPlayer[]; saved_xi: number[] }[];
  defaults: { format: Tournament['format']; overs: number; players_per_side: number };
  match: unknown | null;
  can_start: boolean;
  start_error: string | null;
}

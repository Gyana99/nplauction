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
  status: number;
}

export interface Fixture {
  id: number;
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

import { Injectable } from '@angular/core';
import { LiveFeed, pingChannel } from '../../core/services/live-feed';

/** Public auction display state (GET /public/auction/live). Public player fields only. */
export interface AuctionLivePlayer {
  id: number;
  registrationNo: string | null;
  name: string;
  age: number | null;
  photo: string | null;
  role: string | null;
  category: string | null;
  /** The auction category of this season (not the free text from the registration form). */
  auctionCategory?: { name: string; color: string } | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  previousTeam: string | null;
  previousTournament: string | null;
  prevMatches: number | null;
  prevRuns: number | null;
  prevWickets: number | null;
  basePrice: number;
  reauction: boolean;
}
export interface AuctionLiveTeam { id: number; name: string; short: string | null; logo: string | null }
export interface AuctionLiveState {
  version: number;
  phase: 'idle' | 'bidding' | 'sold' | 'unsold';
  session: 'not_started' | 'live' | 'completed';
  paused: boolean;
  bid: number | null;
  player: AuctionLivePlayer | null;
  team: AuctionLiveTeam | null;
  tournament: { name: string | null; season: number | null };
  totals: { registered: number; sold: number; unsold: number; remaining: number };
  updatedAt: string | null;
}

/** Same-browser windows (admin page ↔ display window) ping each other here for an instant refresh. */
export const AUCTION_CHANNEL = 'npl-auction-live';

/** Tells display windows in this browser that the auction changed (they then read the server state). */
export function pingDisplays(): void { pingChannel(AUCTION_CHANNEL); }

/** Keeps one display in sync with the auction (GET /public/auction/live and /public/auction/stream). */
@Injectable()
export class AuctionLiveFeed extends LiveFeed<AuctionLiveState> {
  protected readonly stateUrl = 'public/auction/live';
  protected readonly streamUrl = 'public/auction/stream';
  protected readonly channelName = AUCTION_CHANNEL;
}

import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from 'src/environments/environment';
import { ApiResult } from '../models/models';

export interface CategoryCounts { assigned: number; total: number; available: number; live: number; sold: number; unsold: number; remaining: number; excluded: number }
export interface AuctionCategory {
  id: number; season_year: number; name: string; description: string | null; color: string;
  default_base_price: number; display_order: number; is_active: boolean; counts: CategoryCounts;
}
export type PoolState = 'available' | 'live' | 'sold' | 'unsold';
/** An approved player of this season; `blocked` says why they cannot be put up (null = in the pool). */
export interface PoolPlayer {
  id: number; registration_no: string | null; name: string; age: number | null; photo: string | null; type_of_player: string | null;
  previous_team: string | null; prev_runs: number | null; prev_wickets: number | null; base_price: number; occupied_price: number;
  auction_status: string | null; team_name: string | null; category_id: number | null; category_name: string | null; category_color: string | null;
  category_active: boolean | null; is_eligible: boolean; is_enabled: boolean; attempts: number; state: PoolState; blocked: string | null;
}
export interface LiveRow {
  version: number; phase: string; session: 'not_started' | 'live' | 'completed'; paused: boolean; player_id: number | null; bid: number | null; team_id: number | null;
}
export interface SelectorData { season: number; in_use: boolean; categories: AuctionCategory[]; players: PoolPlayer[]; live: LiveRow }
export interface PlayerHistory {
  attempts: { id: number; action: string; amount: number; base_price: number | null; team_name: string | null; category_name: string | null; created_at: string }[];
  changes: { id: number; action: string; details: Record<string, unknown> | null; admin: string | null; created_at: string }[];
}
export type CategoryResult = ApiResult<AuctionCategory[]> & { season: number };
export type PoolResult = ApiResult<PoolPlayer[]> & { season: number };

/** Player categories, categorisation and the auction pool of the current season. The server checks every rule again. */
@Injectable({ providedIn: 'root' })
export class AuctionPoolService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  private post<T>(path: string, body: unknown): Observable<T> { return this.http.post<T>(`${this.api}${path}`, body); }

  categories() { return this.http.get<CategoryResult>(`${this.api}auction-categories`); }
  saveCategory(body: object) { return this.post<CategoryResult>('auction-categories/save', body); }
  setCategoryActive(id: number, is_active: boolean) { return this.post<CategoryResult>('auction-categories/status', { id, is_active }); }
  reorderCategories(ids: number[]) { return this.post<CategoryResult>('auction-categories/reorder', { ids }); }
  deleteCategory(id: number) { return this.post<CategoryResult>('auction-categories/delete', { id }); }

  players() { return this.http.get<PoolResult>(`${this.api}auction-pool/players`); }
  assign(player_ids: number[], category_id: number, base_price: number) { return this.post<PoolResult>('auction-pool/assign', { player_ids, category_id, base_price }); }
  unassign(player_ids: number[]) { return this.post<PoolResult>('auction-pool/unassign', { player_ids }); }
  setBasePrice(player_ids: number[], base_price: number) { return this.post<PoolResult>('auction-pool/base-price', { player_ids, base_price }); }
  setEligible(player_ids: number[], is_eligible: boolean) { return this.post<PoolResult>('auction-pool/eligibility', { player_ids, is_eligible }); }
  setIncluded(player_ids: number[], is_enabled: boolean) { return this.post<PoolResult>('auction-pool/include', { player_ids, is_enabled }); }
  history(id: number): Observable<PlayerHistory> {
    return this.http.get<ApiResult<PlayerHistory>>(`${this.api}auction-pool/players/${id}/history`).pipe(map((r) => r.data!));
  }

  /** Live auction page: category tabs with counts, one list of players, and who is on the block. */
  selector(list: 'available' | 'unsold', categoryId: number | null): Observable<SelectorData> {
    const params: Record<string, string> = { list, ...(categoryId ? { category_id: String(categoryId) } : {}) };
    return this.http.get<ApiResult<SelectorData>>(`${this.api}auction-pool/selector`, { params }).pipe(map((r) => r.data!));
  }
  /** `manual`: chosen by hand on the auction page, also without a category. */
  start(player_id: number, base_price?: number, manual = false) { return this.post<ApiResult<PoolPlayer>>('auction-pool/start', { player_id, base_price: base_price ?? null, manual }); }
}

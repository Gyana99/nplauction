<?php

namespace App\Http\Controllers;

use App\Support\AuctionLive;
use App\Support\AuctionPool;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

/**
 * Pre-auction management (organiser, auction manager). Everything is for the current season.
 *  GET  /auction-categories                 categories in auction order with player counts
 *  POST /auction-categories/save            { id?, name, description?, color, default_base_price, display_order?, is_active }
 *  POST /auction-categories/status          { id, is_active }
 *  POST /auction-categories/reorder         { ids: [...] } in the new order
 *  POST /auction-categories/delete          { id } (kept in the table with deleted_at set)
 *  GET  /auction-pool/players               approved players with category, eligibility and auction status
 *  POST /auction-pool/assign                { player_ids, category_id, base_price? } (default: the category's base price)
 *  POST /auction-pool/unassign              { player_ids }
 *  POST /auction-pool/base-price            { player_ids, base_price }
 *  POST /auction-pool/eligibility           { player_ids, is_eligible }
 *  POST /auction-pool/include               { player_ids, is_enabled }
 *  GET  /auction-pool/selector              ?category_id=&list=available|unsold : category tabs, players and the live player
 *  POST /auction-pool/start                 { player_id, base_price?, manual? } put a player up (base_price: re-auction of unsold players only;
 *                                          manual: chosen by hand, also without a category or left out of the pool)
 *  GET  /auction-pool/players/{id}/history  earlier attempts and changes
 */
class AuctionPoolController extends Controller
{
    private const PRICE = ['integer', 'min:1', 'max:1000000'];

    // ---------------- Categories ----------------

    public function categories()
    {
        if (!AuctionPool::installed()) return $this->notInstalled();
        return $this->categoryList();
    }

    public function saveCategory(Request $request)
    {
        if ($r = $this->check($request, [
            'id' => ['nullable', 'integer'],
            'name' => ['required', 'string', 'max:60'],
            'description' => ['nullable', 'string', 'max:255'],
            'color' => ['required', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'default_base_price' => ['required', ...self::PRICE],
            'display_order' => ['nullable', 'integer', 'min:0', 'max:9999'],
            'is_active' => ['nullable', 'boolean'],
        ], ['name.required' => 'Category name is required.', 'color.regex' => 'Choose a colour.'])) return $r;

        $id = (int) $request->input('id');
        $name = trim($request->input('name'));
        $by = $this->by($request);

        return AuctionPool::locked(function ($live, $active) use ($request, $id, $name, $by) {
            $old = $id ? AuctionPool::categories()->where('id', $id)->first() : null;
            if ($id && !$old) return $this->fail('Category not found.', 404);
            if (AuctionPool::categories()->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])->where('id', '!=', $id)->exists()) {
                return $this->fail("There is already a category called {$name} this season.", 422, 'name');
            }
            $on = $request->boolean('is_active', true);
            if ($old && !$on && $active && $this->inCategory($active->id, $id)) return $this->fail(AuctionPool::busy($active), 409);

            $data = [
                'name' => $name,
                'description' => trim((string) $request->input('description')) ?: null,
                'color' => strtolower($request->input('color')),
                'default_base_price' => (int) $request->input('default_base_price'),
                'is_active' => (int) $on,
                'updated_by' => $by,
            ];
            if ($request->filled('display_order')) $data['display_order'] = (int) $request->input('display_order');
            elseif (!$id) $data['display_order'] = 1 + (int) AuctionPool::categories()->max('display_order');

            if ($id) DB::table('auction_categories')->where('id', $id)->update($data);
            else $id = DB::table('auction_categories')->insertGetId($data + ['season_year' => AuctionPool::season(), 'created_by' => $by]);
            AuctionPool::audit($old ? 'category_updated' : 'category_added', $by, null, $id, array_diff_key($data, ['updated_by' => 1]));
            $this->refreshLive($active, $by);
            return $this->categoryList($old ? 'Category updated' : 'Category added');
        });
    }

    public function categoryStatus(Request $request)
    {
        if ($r = $this->check($request, ['id' => ['required', 'integer'], 'is_active' => ['required', 'boolean']])) return $r;
        $id = (int) $request->input('id');
        $on = $request->boolean('is_active');
        $by = $this->by($request);
        return AuctionPool::locked(function ($live, $active) use ($id, $on, $by) {
            if (!AuctionPool::categories()->where('id', $id)->exists()) return $this->fail('Category not found.', 404);
            if (!$on && $active && $this->inCategory($active->id, $id)) return $this->fail(AuctionPool::busy($active), 409);
            DB::table('auction_categories')->where('id', $id)->update(['is_active' => (int) $on, 'updated_by' => $by]);
            AuctionPool::audit($on ? 'category_activated' : 'category_deactivated', $by, null, $id);
            return $this->categoryList($on ? 'Category is active' : 'Category is inactive');
        });
    }

    public function reorderCategories(Request $request)
    {
        if (!AuctionPool::installed()) return $this->notInstalled();
        $ids = $this->ids($request, 'ids');
        $by = $this->by($request);
        return AuctionPool::locked(function () use ($ids, $by) {
            $all = AuctionPool::categories()->pluck('id')->map(fn ($i) => (int) $i)->all();
            if (!$ids || count($ids) !== count($all) || array_diff($all, $ids)) return $this->fail('The list has changed. Refresh and try again.', 409);
            foreach ($ids as $i => $id) DB::table('auction_categories')->where('id', $id)->update(['display_order' => $i + 1]);
            AuctionPool::audit('categories_reordered', $by, null, null, ['ids' => $ids]);
            return $this->categoryList('Order saved');
        });
    }

    public function deleteCategory(Request $request)
    {
        if ($r = $this->check($request, ['id' => ['required', 'integer']])) return $r;
        $id = (int) $request->input('id');
        $by = $this->by($request);
        return AuctionPool::locked(function ($live, $active) use ($id, $by) {
            $c = AuctionPool::categories()->where('id', $id)->first();
            if (!$c) return $this->fail('Category not found.', 404);
            if ($active && $this->inCategory($active->id, $id)) return $this->fail(AuctionPool::busy($active), 409);
            $used = DB::table('bid_history')->where('category_id', $id)->exists()
                || AuctionPool::players()->where('m.category_id', $id)->where('p.auction_status', 'sold')->exists();
            if ($used) return $this->fail("Players of {$c->name} have already been auctioned, so it is part of the auction history. Make it inactive instead.", 409);

            $n = DB::table('player_auction_categories')->where('category_id', $id)->delete();
            DB::table('auction_categories')->where('id', $id)->update(['deleted_at' => date('Y-m-d H:i:s'), 'updated_by' => $by]);
            AuctionPool::audit('category_deleted', $by, null, $id, ['name' => $c->name, 'players_uncategorised' => $n]);
            return $this->categoryList('Category deleted');
        });
    }

    // ---------------- Categorisation and pool ----------------

    public function players()
    {
        if (!AuctionPool::installed()) return $this->notInstalled();
        return $this->playerList();
    }

    public function assign(Request $request)
    {
        if ($r = $this->check($request, ['category_id' => ['required', 'integer'], 'base_price' => ['nullable', ...self::PRICE]])) return $r;
        return $this->change($request, function (array $players, int $by) use ($request) {
            $c = AuctionPool::categories()->where('id', (int) $request->input('category_id'))->where('is_active', 1)->first();
            if (!$c) return $this->fail('Choose an active category.', 422);
            foreach ($players as $p) if (!$p->is_eligible) return $this->fail("{$p->name} is not eligible this season.", 409);

            $price = (int) ($request->input('base_price') ?? $c->default_base_price);
            foreach ($players as $p) {
                DB::table('player_auction_categories')->updateOrInsert(
                    ['season_year' => AuctionPool::season(), 'player_id' => $p->id],
                    ['category_id' => $c->id, 'assigned_by' => $by ?: null],
                );
                $this->setPrice($p, $price);
                AuctionPool::audit('player_assigned', $by, $p->id, (int) $c->id, ['category' => $c->name, 'from' => $p->category_name, 'base_price' => $price]);
            }
            return $this->playerList($this->n($players) . " assigned to {$c->name}");
        });
    }

    public function unassign(Request $request)
    {
        return $this->change($request, function (array $players, int $by) {
            DB::table('player_auction_categories')->where('season_year', AuctionPool::season())->whereIn('player_id', array_column($players, 'id'))->delete();
            foreach ($players as $p) if ($p->category_id) AuctionPool::audit('player_unassigned', $by, $p->id, $p->category_id, ['category' => $p->category_name]);
            return $this->playerList($this->n($players) . ' removed from their category');
        });
    }

    public function basePrice(Request $request)
    {
        if ($r = $this->check($request, ['base_price' => ['required', ...self::PRICE]])) return $r;
        return $this->change($request, function (array $players, int $by) use ($request) {
            $price = (int) $request->input('base_price');
            foreach ($players as $p) {
                $this->setPrice($p, $price);
                AuctionPool::audit('base_price_changed', $by, $p->id, $p->category_id, ['from' => $p->base_price, 'to' => $price]);
            }
            return $this->playerList('Base price updated for ' . $this->n($players));
        });
    }

    public function eligibility(Request $request)
    {
        if ($r = $this->check($request, ['is_eligible' => ['required', 'boolean']])) return $r;
        return $this->flag($request, 'is_eligible', 'player_eligible', 'player_ineligible', 'marked eligible', 'marked not eligible');
    }

    public function include(Request $request)
    {
        if ($r = $this->check($request, ['is_enabled' => ['required', 'boolean']])) return $r;
        return $this->flag($request, 'is_enabled', 'player_included', 'player_excluded', 'included in the auction', 'excluded from the auction');
    }

    private function flag(Request $request, string $field, string $onAction, string $offAction, string $onText, string $offText)
    {
        return $this->change($request, function (array $players, int $by) use ($request, $field, $onAction, $offAction, $onText, $offText) {
            $on = $request->boolean($field);
            foreach ($players as $p) {
                DB::table('auction_player_pool')->updateOrInsert(['season_year' => AuctionPool::season(), 'player_id' => $p->id], [$field => (int) $on, 'updated_by' => $by ?: null]);
                AuctionPool::audit($on ? $onAction : $offAction, $by, $p->id, $p->category_id);
            }
            return $this->playerList($this->n($players) . ' ' . ($on ? $onText : $offText));
        });
    }

    /** Applies a change to all the given players or to none: they must be approved, in this season, not sold and not on the block. */
    private function change(Request $request, callable $fn)
    {
        if (!AuctionPool::installed()) return $this->notInstalled();
        $ids = $this->ids($request, 'player_ids');
        if (!$ids || count($ids) > 1000) return $this->fail('Select at least one player.', 422);
        return AuctionPool::locked(function ($live, $active) use ($ids, $fn, $request) {
            DB::table('player_registration')->whereIn('id', $ids)->lockForUpdate()->get(['id']);
            $players = AuctionPool::rows(AuctionPool::players()->whereIn('p.id', $ids));
            if (count($players) !== count($ids)) return $this->fail('Only approved players of this season can be changed. Refresh and try again.', 422);
            foreach ($players as $p) {
                if ($p->state === 'sold') return $this->fail("{$p->name} is already sold.", 409);
                if ($active && (int) $active->id === $p->id) return $this->fail("{$p->name} is being auctioned now.", 409);
            }
            return $fn($players, $this->by($request) ?? 0);
        });
    }

    // ---------------- Live auction ----------------

    /** Polled by the auction page: categories with counts, one list of players, and who is on the block. */
    public function selector(Request $request)
    {
        if (!AuctionPool::installed()) return $this->notInstalled();
        $unsold = $request->query('list') === 'unsold';
        $category = (int) $request->query('category_id');
        $live = AuctionLive::row();
        $players = [];
        if ($category || $unsold) {
            $q = AuctionPool::selectable(AuctionPool::players())->where('p.id', '!=', $live->phase === 'bidding' ? (int) $live->player_id : 0);
            $unsold ? $q->where('p.auction_status', 'unsold') : $q->whereRaw("COALESCE(p.auction_status, '') <> 'unsold'");
            if ($category) $q->where('m.category_id', $category);
            $players = AuctionPool::rows($q);
        }
        return response()->json(['status' => true, 'data' => [
            'season' => AuctionPool::season(),
            'in_use' => AuctionPool::inUse(),
            'categories' => AuctionPool::counts(true),
            'players' => $players,
            'live' => ['version' => (int) $live->version, 'phase' => $live->phase, 'session' => $live->session, 'paused' => (bool) $live->paused,
                'player_id' => $live->player_id ? (int) $live->player_id : null, 'bid' => $live->bid === null ? null : (int) $live->bid,
                'team_id' => $live->team_id ? (int) $live->team_id : null],
        ]]);
    }

    public function start(Request $request)
    {
        if ($r = $this->check($request, ['player_id' => ['required', 'integer'], 'base_price' => ['nullable', ...self::PRICE], 'manual' => ['nullable', 'boolean']])) return $r;
        $id = (int) $request->input('player_id');
        $by = $this->by($request);
        return AuctionPool::locked(function ($live, $active) use ($request, $id, $by) {
            if ($active) {
                return $this->fail((int) $active->id === $id ? "{$active->name} is already being auctioned." : AuctionPool::busy($active), 409);
            }
            DB::table('player_registration')->where('id', $id)->lockForUpdate()->first(['id']);
            $p = AuctionPool::find($id);
            if (!$p) return $this->fail('Approved player of this season not found.', 404);
            // By hand: the category and the include switch do not count. Sold and not eligible players are always refused.
            $manual = $request->boolean('manual') && $p->state !== 'sold' && $p->is_eligible;
            if ($p->blocked && !$manual) return $this->fail("{$p->name} cannot be auctioned: " . lcfirst($p->blocked) . '.', 409);

            $price = $p->base_price;
            if ($request->input('base_price') !== null && (int) $request->input('base_price') !== $price) {
                if ($p->auction_status !== 'unsold') return $this->fail('The base price can be changed here only for the re-auction of an unsold player.', 422);
                $price = (int) $request->input('base_price');
                $this->setPrice($p, $price);
            }
            $version = AuctionLive::set(['phase' => 'bidding', 'player_id' => $id, 'bid' => $price, 'team_id' => null], $by);
            AuctionPool::audit($p->auction_status === 'unsold' ? 'reauction_started' : 'auction_started', $by, $id, $p->category_id,
                ['attempt' => $p->attempts + 1, 'base_price' => $price] + ($p->blocked ? ['manual' => true] : []) + ($price !== $p->base_price ? ['previous_base_price' => $p->base_price] : []));
            return response()->json(['status' => true, 'message' => "Auction started for {$p->name}", 'version' => $version, 'data' => AuctionPool::find($id)]);
        });
    }

    public function history(int $id)
    {
        if (!AuctionPool::installed()) return $this->notInstalled();
        return response()->json(['status' => true, 'data' => [
            'attempts' => DB::table('bid_history as b')->leftJoin('team as t', 't.id', '=', 'b.team_id')->leftJoin('auction_categories as c', 'c.id', '=', 'b.category_id')
                ->where('b.player_id', $id)->orderByDesc('b.id')->limit(100)
                ->get(['b.id', 'b.action', 'b.amount', 'b.base_price', 't.team_name', 'c.name as category_name', 'b.created_at']),
            'changes' => DB::table('auction_audit_log as a')->leftJoin('admin as u', 'u.id', '=', 'a.created_by')
                ->where('a.player_id', $id)->orderByDesc('a.id')->limit(100)
                ->get(['a.id', 'a.action', 'a.details', 'u.userId as admin', 'a.created_at'])
                ->map(function ($a) { $a->details = json_decode((string) $a->details, true) ?: null; return $a; }),
        ]]);
    }

    // ---------------- Helpers ----------------

    private function setPrice(object $p, int $price): void
    {
        if ($p->base_price !== $price) DB::table('player_registration')->where('id', $p->id)->update(['base_price' => $price, 'updated_at' => date('Y-m-d H:i:s')]);
    }

    private function inCategory(int $playerId, int $categoryId): bool
    {
        return DB::table('player_auction_categories')->where('player_id', $playerId)->where('season_year', AuctionPool::season())->where('category_id', $categoryId)->exists();
    }

    /** The category name / colour is on the screens while a player is up: send it again. */
    private function refreshLive(?object $active, ?int $by): void
    {
        if ($active) AuctionLive::set([], $by);
    }

    private function ids(Request $request, string $key): array
    {
        return array_values(array_unique(array_filter(array_map('intval', (array) $request->input($key, [])))));
    }

    private function by(Request $request): ?int
    {
        return (int) $request->input('admin', 0) ?: null;
    }

    private function n(array $players): string
    {
        return count($players) === 1 ? $players[0]->name : count($players) . ' players';
    }

    private function categoryList(string $message = '')
    {
        return response()->json(['status' => true, 'message' => $message, 'season' => AuctionPool::season(), 'data' => AuctionPool::counts()]);
    }

    private function playerList(string $message = '')
    {
        return response()->json(['status' => true, 'message' => $message, 'season' => AuctionPool::season(), 'data' => AuctionPool::rows(AuctionPool::players())]);
    }

    private function check(Request $request, array $rules, array $messages = [])
    {
        if (!AuctionPool::installed()) return $this->notInstalled();
        $v = Validator::make($request->all(), $rules, $messages + ['base_price.*' => 'Base price must be a whole number from 1 to 1,000,000.', 'default_base_price.*' => 'Base price must be a whole number from 1 to 1,000,000.']);
        return $v->fails() ? response()->json(['status' => false, 'message' => $v->errors()->first(), 'errors' => $v->errors()], 422) : null;
    }

    private function fail(string $message, int $code, ?string $field = null)
    {
        return response()->json(['status' => false, 'message' => $message] + ($field ? ['errors' => [$field => [$message]]] : []), $code);
    }

    private function notInstalled()
    {
        return $this->fail('Run database/sql/2026_12_25_auction_player_pool.sql in phpMyAdmin first.', 503);
    }
}

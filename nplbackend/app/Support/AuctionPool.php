<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

/**
 * Pre-auction categories and the auction player pool of the current season.
 *
 * A player can be put up only when approved, registered for this season, not sold, in an active category,
 * eligible and included. These rules start with the first category of the season; until then (or while the
 * tables are not installed) the auction works from the full player list as before.
 *
 * The `auction_live` row is the lock of the auction: every change that depends on who is on the block takes it
 * first (lockLive), so two admins can never put up different players at the same time.
 */
class AuctionPool
{
    private static ?bool $installed = null;

    /** Are the tables of 2026_12_25_auction_player_pool.sql there? */
    public static function installed(): bool
    {
        return self::$installed ??= (int) DB::selectOne("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE()
            AND table_name IN ('auction_categories', 'player_auction_categories', 'auction_player_pool', 'auction_audit_log')")->n === 4;
    }

    public static function season(): int
    {
        return Settings::int('season_year');
    }

    /** This season has categories, so only pool players can be auctioned. */
    public static function inUse(): bool
    {
        return self::installed() && self::categories()->exists();
    }

    /** Categories of this season that are not deleted. */
    public static function categories()
    {
        return DB::table('auction_categories')->where('season_year', self::season())->whereNull('deleted_at');
    }

    // ---------------- Player on the block ----------------

    /**
     * Runs $fn($live, $active) in a transaction that holds the auction lock. $active is the player being auctioned
     * now, or null. Everything read before the lock could be old, so setup reads are done first.
     */
    public static function locked(callable $fn)
    {
        AuctionLive::ensureTable();
        self::installed();
        self::season();
        return DB::transaction(function () use ($fn) {
            $live = self::lockLive();
            return $fn($live, self::active($live));
        });
    }

    /** Call AuctionLive::ensureTable() before the transaction starts. */
    public static function lockLive(): object
    {
        return DB::table('auction_live')->where('id', 1)->lockForUpdate()->first();
    }

    public static function active(object $live): ?object
    {
        if ($live->phase !== 'bidding' || !$live->player_id) return null;
        return DB::table('player_registration')->where('id', $live->player_id)->where('status', 1)
            ->where(fn ($q) => $q->whereNull('auction_status')->orWhere('auction_status', '!=', 'sold'))
            ->lockForUpdate()->first(['id', 'name', 'base_price', 'auction_status']);
    }

    /** Why SOLD / UNSOLD cannot be recorded for this player now (null = fine). Call inside a transaction, after lockLive(). */
    public static function resultBlocked(object $live, int $playerId): ?string
    {
        $active = self::active($live);
        if ($active && (int) $active->id !== $playerId) return self::busy($active);
        if (!$active && self::inUse()) return 'This player is not being auctioned any more. Refresh the page.';
        return null;
    }

    public static function busy(object $active): string
    {
        return $active->name . ' is being auctioned now. Mark them SOLD or UNSOLD, or cancel, before choosing another player.';
    }

    // ---------------- Players ----------------

    /** Approved players of this season with their category and pool flags. */
    public static function players()
    {
        $season = self::season();
        return DB::table('player_registration as p')
            ->leftJoin('player_auction_categories as m', fn ($j) => $j->on('m.player_id', '=', 'p.id')->where('m.season_year', $season))
            ->leftJoin('auction_categories as c', 'c.id', '=', 'm.category_id')
            ->leftJoin('auction_player_pool as o', fn ($j) => $j->on('o.player_id', '=', 'p.id')->where('o.season_year', $season))
            ->where('p.status', 1)->where('p.season_year', $season);
    }

    /** Adds the conditions that make a player selectable for the auction. */
    public static function selectable($q)
    {
        return $q->where('c.is_active', 1)->whereNull('c.deleted_at')
            ->whereRaw('COALESCE(o.is_eligible, 1) = 1')->whereRaw('COALESCE(o.is_enabled, 1) = 1')
            ->whereRaw("COALESCE(p.auction_status, '') <> 'sold'");
    }

    /** Player rows for the admin pages. */
    public static function rows($q): array
    {
        $live = AuctionLive::row();
        $liveId = $live->phase === 'bidding' ? (int) $live->player_id : 0;
        $rows = $q->leftJoin('team as t', 't.id', '=', 'p.team')->orderBy('p.id')->get([
            'p.id', 'p.registration_no', 'p.name', 'p.age', 'p.photo', 'p.type_of_player', 'p.previous_team', 'p.prev_runs', 'p.prev_wickets',
            'p.base_price', 'p.occupied_price', 'p.auction_status', 't.team_name', 'c.id as category_id', 'c.name as category_name', 'c.color as category_color',
            'c.is_active as category_active', DB::raw('COALESCE(o.is_eligible, 1) as is_eligible'), DB::raw('COALESCE(o.is_enabled, 1) as is_enabled'),
            DB::raw("(SELECT COUNT(*) FROM bid_history b WHERE b.player_id = p.id AND b.action IN ('sold', 'unsold')) as attempts"),
        ]);
        return $rows->map(function ($p) use ($liveId) {
            foreach (['id', 'base_price', 'occupied_price', 'attempts'] as $f) $p->$f = (int) $p->$f;
            foreach (['age', 'prev_runs', 'prev_wickets', 'category_id'] as $f) $p->$f = $p->$f === null ? null : (int) $p->$f;
            foreach (['is_eligible', 'is_enabled'] as $f) $p->$f = (bool) $p->$f;
            $p->category_active = $p->category_id ? (bool) $p->category_active : null;
            if ($p->auction_status !== 'sold') $p->team_name = null;
            $p->state = match (true) {
                $p->auction_status === 'sold' => 'sold',
                $p->id === $liveId => 'live',
                $p->auction_status === 'unsold' => 'unsold',
                default => 'available',
            };
            $p->blocked = self::reason($p);
            return $p;
        })->all();
    }

    /** Why a player cannot be put up (null = in the pool). */
    private static function reason(object $p): ?string
    {
        return match (true) {
            $p->auction_status === 'sold' => 'Already sold',
            !$p->is_eligible => 'Not eligible this season',
            !$p->category_id => 'No category',
            !$p->category_active => 'Category is inactive',
            !$p->is_enabled => 'Excluded from the auction',
            default => null,
        };
    }

    public static function find(int $id): ?object
    {
        return self::rows(self::players()->where('p.id', $id))[0] ?? null;
    }

    /** Categories in auction order with their player counts. */
    public static function counts(bool $activeOnly = false): array
    {
        $live = AuctionLive::row();
        $liveId = $live->phase === 'bidding' ? (int) $live->player_id : 0;
        $in = "(COALESCE(p.auction_status, '') <> 'sold' AND COALESCE(o.is_eligible, 1) = 1 AND COALESCE(o.is_enabled, 1) = 1)";
        $sum = self::players()->whereNotNull('m.category_id')->groupBy('m.category_id')->selectRaw("m.category_id,
            COUNT(*) AS assigned, SUM(p.auction_status = 'sold') AS sold, SUM($in) AS open,
            SUM($in AND p.auction_status = 'unsold' AND p.id <> ?) AS unsold, SUM($in AND p.id = ?) AS live", [$liveId, $liveId])->get()->keyBy('category_id');

        return self::categories()->when($activeOnly, fn ($q) => $q->where('is_active', 1))->orderBy('display_order')->orderBy('id')
            ->get(['id', 'season_year', 'name', 'description', 'color', 'default_base_price', 'display_order', 'is_active'])
            ->map(function ($c) use ($sum) {
                $s = $sum[$c->id] ?? null;
                [$assigned, $sold, $open, $unsold, $live] = array_map(fn ($f) => (int) ($s->$f ?? 0), ['assigned', 'sold', 'open', 'unsold', 'live']);
                $c->is_active = (bool) $c->is_active;
                $c->counts = [
                    'assigned' => $assigned,                    // everyone in the category
                    'total' => $sold + $open,                   // everyone in the auction (excluded players left out)
                    'available' => $open - $unsold - $live,     // not auctioned yet
                    'live' => $live,
                    'sold' => $sold,
                    'unsold' => $unsold,
                    'remaining' => $open - $unsold,             // still to come in the first round (with the player on the block)
                    'excluded' => $assigned - $sold - $open,
                ];
                return $c;
            })->all();
    }

    // ---------------- History ----------------

    /** Extra bid_history columns: the category and base price of this attempt. */
    public static function attempt(int $playerId, $basePrice): array
    {
        if (!self::installed()) return [];
        return [
            'category_id' => DB::table('player_auction_categories')->where('player_id', $playerId)->where('season_year', self::season())->value('category_id'),
            'base_price' => (int) $basePrice,
        ];
    }

    public static function audit(string $action, ?int $by, ?int $playerId = null, ?int $categoryId = null, array $details = []): void
    {
        if (!self::installed()) return;
        DB::table('auction_audit_log')->insert([
            'season_year' => self::season(), 'action' => $action, 'player_id' => $playerId, 'category_id' => $categoryId,
            'details' => $details ? json_encode($details, JSON_UNESCAPED_UNICODE) : null, 'created_by' => $by ?: null,
        ]);
    }
}

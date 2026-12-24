<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

/**
 * What the audience display shows: the player on the block, the current bid and leading team,
 * or the last SOLD / UNSOLD result. One row in `auction_live`; `version` goes up on every change.
 *
 * Only ids are stored. The public payload is built from the database each time and contains
 * public player fields only (never mobile, e-mail, address, date of birth or passwords).
 */
class AuctionLive
{
    public const PHASES = ['idle', 'bidding', 'sold', 'unsold'];
    /** Whole auction: not started yet, running, or finished (set by the organiser). */
    public const SESSIONS = ['not_started', 'live', 'completed'];

    private static bool $ready = false;

    /** Creates the table and its row on first use (same SQL as database/sql/2026_12_22_auction_live.sql). */
    public static function ensureTable(): void
    {
        if (self::$ready) return;
        // Look first: CREATE TABLE commits any open transaction, even when the table already exists.
        $exists = DB::selectOne("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'auction_live'");
        if ((int) $exists->n === 0) DB::statement("CREATE TABLE IF NOT EXISTS `auction_live` (
                `id` TINYINT NOT NULL, `version` INT UNSIGNED NOT NULL DEFAULT 0, `phase` VARCHAR(10) NOT NULL DEFAULT 'idle',
                `player_id` INT NULL, `bid` INT NULL, `team_id` INT NULL, `paused` TINYINT(1) NOT NULL DEFAULT 0, `updated_by` INT NULL,
                `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY (`id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        // Added after the first release of this table (2026_12_22_auction_live.sql, section 2).
        $col = DB::selectOne("SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'auction_live' AND column_name = 'session'");
        if ((int) $col->n === 0) {
            DB::statement("ALTER TABLE `auction_live` ADD COLUMN `session` VARCHAR(12) NOT NULL DEFAULT 'not_started' AFTER `version`");
            // A table that has already been used belongs to an auction that is running.
            DB::statement("UPDATE `auction_live` SET `session` = 'live' WHERE `version` > 0");
        }
        DB::statement("INSERT IGNORE INTO `auction_live` (`id`, `version`, `phase`) VALUES (1, 0, 'idle')");
        self::$ready = true;
    }

    public static function row(): object
    {
        self::ensureTable();
        return DB::table('auction_live')->where('id', 1)->first();
    }

    public static function version(): int
    {
        self::ensureTable();
        return (int) DB::table('auction_live')->where('id', 1)->value('version');
    }

    /** Writes the new state and bumps the version; returns the new version. */
    public static function set(array $state, ?int $by = null): int
    {
        self::ensureTable();
        $allowed = array_intersect_key($state, array_flip(['phase', 'player_id', 'bid', 'team_id', 'paused', 'session']));
        // Putting a player up, or recording a result, means the auction is running.
        if (in_array($allowed['phase'] ?? null, ['bidding', 'sold', 'unsold'], true)) $allowed['session'] = 'live';
        DB::table('auction_live')->where('id', 1)->update($allowed + [
            'version' => DB::raw('version + 1'),
            'updated_by' => $by,
        ]);
        return self::version();
    }

    /** After a sale is recorded: keep showing SOLD until the next player is put up. */
    public static function sold(int $playerId, int $teamId, int $amount, ?int $by): void
    {
        self::safely(fn () => self::set(['phase' => 'sold', 'player_id' => $playerId, 'team_id' => $teamId, 'bid' => $amount], $by));
    }

    public static function unsold(int $playerId, ?int $by): void
    {
        self::safely(fn () => self::set(['phase' => 'unsold', 'player_id' => $playerId, 'team_id' => null, 'bid' => null], $by));
    }

    /** A sale was reversed: if the display is still showing that sale, go back to the waiting screen. */
    public static function saleUndone(int $playerId, ?int $by): void
    {
        self::safely(function () use ($playerId, $by) {
            $r = self::row();
            if ($r->phase === 'sold' && (int) $r->player_id === $playerId) {
                self::set(['phase' => 'idle', 'player_id' => null, 'team_id' => null, 'bid' => null], $by);
            }
        });
    }

    /** The display must never break the auction itself: a failure here is logged and ignored. */
    private static function safely(callable $fn): void
    {
        try {
            $fn();
        } catch (\Throwable $e) {
            app('log')->warning('auction_live update failed: ' . $e->getMessage());
        }
    }

    /** The player's auction category this season: name and colour. */
    private static function auctionCategory(int $playerId): ?array
    {
        if (!AuctionPool::installed()) return null;
        $c = DB::table('player_auction_categories as m')->join('auction_categories as c', 'c.id', '=', 'm.category_id')
            ->where('m.player_id', $playerId)->where('m.season_year', AuctionPool::season())->first(['c.name', 'c.color']);
        return $c ? ['name' => $c->name, 'color' => $c->color] : null;
    }

    /** Public payload for the display. */
    public static function payload(): array
    {
        $r = self::row();

        $tournament = DB::table('tournaments')->orderByRaw("status = 'active' DESC")->orderByDesc('season_year')->orderByDesc('id')
            ->first(['name', 'season_year']);
        $season = (int) Settings::get('season_year');

        $approved = DB::table('player_registration')->where('status', 1);
        $counts = (clone $approved)->selectRaw(
            "COUNT(*) AS total, SUM(auction_status = 'sold') AS sold, SUM(auction_status = 'unsold') AS unsold"
        )->first();
        $total = (int) $counts->total;
        $sold = (int) $counts->sold;
        $unsold = (int) $counts->unsold;

        $player = null;
        if ($r->player_id && $r->phase !== 'idle') {
            $p = DB::table('player_registration')->where('id', $r->player_id)->where('status', 1)->first([
                'id', 'registration_no', 'name', 'age', 'photo', 'type_of_player', 'category', 'batting_style', 'bowling_style',
                'previous_team', 'previous_tournament', 'prev_matches', 'prev_runs', 'prev_wickets', 'base_price', 'auction_status',
            ]);
            if ($p) {
                $player = [
                    'id' => (int) $p->id,
                    'registrationNo' => $p->registration_no,
                    'name' => $p->name,
                    'age' => $p->age !== null ? (int) $p->age : null,
                    'photo' => $p->photo ?: null,
                    'role' => $p->type_of_player ?: null,
                    'category' => $p->category ?: null,
                    'auctionCategory' => self::auctionCategory((int) $p->id),
                    'battingStyle' => $p->batting_style ?: null,
                    'bowlingStyle' => $p->bowling_style ?: null,
                    'previousTeam' => $p->previous_team ?: null,
                    'previousTournament' => $p->previous_tournament ?: null,
                    'prevMatches' => $p->prev_matches !== null ? (int) $p->prev_matches : null,
                    'prevRuns' => $p->prev_runs !== null ? (int) $p->prev_runs : null,
                    'prevWickets' => $p->prev_wickets !== null ? (int) $p->prev_wickets : null,
                    'basePrice' => (int) $p->base_price,
                    // Put up again after going unsold in an earlier round.
                    'reauction' => $r->phase === 'bidding' && $p->auction_status === 'unsold',
                ];
            }
        }

        $team = null;
        if ($r->team_id && $player) {
            $t = DB::table('team')->where('id', $r->team_id)->first(['id', 'team_name', 'short_name', 'logo']);
            if ($t) $team = ['id' => (int) $t->id, 'name' => $t->team_name, 'short' => $t->short_name, 'logo' => $t->logo ?: null];
        }

        return [
            'version' => (int) $r->version,
            'phase' => $player ? $r->phase : 'idle',
            'paused' => (bool) $r->paused,
            'session' => in_array($r->session ?? null, self::SESSIONS, true) ? $r->session : 'live',
            'bid' => $player && $r->bid !== null ? (int) $r->bid : null,
            'player' => $player,
            'team' => $team,
            'tournament' => [
                'name' => $tournament->name ?? null,
                'season' => $tournament ? (int) $tournament->season_year : ($season ?: null),
            ],
            'totals' => ['registered' => $total, 'sold' => $sold, 'unsold' => $unsold, 'remaining' => max(0, $total - $sold - $unsold)],
            'updatedAt' => $r->updated_at,
        ];
    }
}

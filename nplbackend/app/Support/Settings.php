<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * League settings stored in the `settings` table (key/value).
 * Falls back to the old hard-coded values if the table does not exist yet.
 */
class Settings
{
    public const DEFAULTS = [
        'season_year' => '2026',
        'registration_open' => '1',
        'min_age' => '15',
        'max_age' => '60',
        'max_photo_mb' => '5',
        'team_purse' => '5000',
        'bid_increment' => '100',
        'squad_min' => '11',
        'squad_max' => '15',
        'default_base_price' => '50',
        // Scoring (Run Count integration)
        'default_overs' => '20',
        'default_players_per_side' => '11',
        'scorer_friendlies' => '1',
    ];

    private static ?array $cache = null;

    public static function all(): array
    {
        if (self::$cache === null) {
            $rows = [];
            try {
                $rows = DB::table('settings')->pluck('value', 'key')->all();
            } catch (\Throwable $e) {
                // settings table missing: use defaults
            }
            self::$cache = array_merge(self::DEFAULTS, $rows);
        }
        return self::$cache;
    }

    public static function get(string $key, $default = null)
    {
        return self::all()[$key] ?? $default;
    }

    public static function int(string $key): int
    {
        return (int) self::get($key, self::DEFAULTS[$key] ?? 0);
    }

    public static function set(string $key, string $value): void
    {
        DB::table('settings')->updateOrInsert(['key' => $key], ['value' => $value, 'updated_at' => date('Y-m-d H:i:s')]);
        self::$cache = null;
    }
}

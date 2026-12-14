<?php

namespace App\Support\Scoring;

/**
 * Checks match data sent by the scorer (ported unchanged from Run Count backend-laravel). Works on json_decode(..., false) output:
 * JSON objects are stdClass, JSON arrays are PHP lists.
 */
class MatchValidator
{
    private static function isObj(mixed $v): bool
    {
        return $v instanceof \stdClass;
    }

    private static function isList(mixed $v): bool
    {
        return is_array($v) && array_is_list($v);
    }

    /** Length in UTF-16 code units, the same way JavaScript counts string length. */
    private static function jsLength(string $s): int
    {
        return intdiv(strlen(mb_convert_encoding($s, 'UTF-16LE', 'UTF-8')), 2);
    }

    private static function isStr(mixed $v, int $max, int $min = 0): bool
    {
        if (! is_string($v)) {
            return false;
        }
        $len = self::jsLength($v);

        return $len >= $min && $len <= $max;
    }

    private static function get(\stdClass $o, string $key): mixed
    {
        return property_exists($o, $key) ? $o->{$key} : null;
    }

    /** Checks the shape of a full match state. */
    public static function validState(mixed $state): bool
    {
        if (! self::isObj($state)) {
            return false;
        }
        $s = self::get($state, 'setup');
        if (! self::isObj($s)) {
            return false;
        }
        if (! self::isStr(self::get($s, 'title'), 200) || ! self::isStr(self::get($s, 'venue'), 200)
            || ! self::isStr(self::get($s, 'date'), 40, 1) || ! self::isStr(self::get($s, 'format'), 40, 1)) {
            return false;
        }
        $teams = self::get($s, 'teams');
        if (! self::isList($teams) || count($teams) !== 2) {
            return false;
        }
        foreach ($teams as $t) {
            if (! self::isObj($t) || ! self::isStr(self::get($t, 'name'), 100)) {
                return false;
            }
            $players = self::get($t, 'players');
            if (! self::isList($players) || count($players) > 20) {
                return false;
            }
            foreach ($players as $p) {
                if (! self::isObj($p) || ! self::isStr(self::get($p, 'id'), 50) || ! self::isStr(self::get($p, 'name'), 100)) {
                    return false;
                }
            }
        }
        $innings = self::get($state, 'innings');
        if (! self::isList($innings) || count($innings) > 40) {
            return false;
        }
        foreach ($innings as $inn) {
            if (! self::isObj($inn)) {
                return false;
            }
            $deliveries = self::get($inn, 'deliveries');
            if (! self::isList($deliveries) || count($deliveries) > 5000) {
                return false;
            }
        }
        $phase = self::get($state, 'phase');
        if ($phase !== 'live' && $phase !== 'finished') {
            return false;
        }
        $result = self::get($state, 'result');
        if ($result !== null && ! self::isStr($result, 300)) {
            return false;
        }

        return true;
    }

    /** Returns a clean summary with only known fields, or null if the shape is wrong. */
    public static function cleanSummary(mixed $summary): ?array
    {
        if (! self::isObj($summary)) {
            return null;
        }
        $list = self::get($summary, 'scores');
        if (! self::isList($list) || count($list) > 40) {
            return null;
        }
        $scores = [];
        foreach ($list as $e) {
            if (! self::isObj($e)) {
                return null;
            }
            $team = self::get($e, 'team');
            $label = self::get($e, 'label');
            $overs = self::get($e, 'overs');
            $runs = self::get($e, 'runs');
            $wickets = self::get($e, 'wickets');
            $current = self::get($e, 'current');
            if (! self::isStr($team, 100) || ! self::isStr($label, 40) || ! self::isStr($overs, 10)) {
                return null;
            }
            if (! is_int($runs) || ! is_int($wickets) || ! is_bool($current)) {
                return null;
            }
            $scores[] = compact('team', 'label', 'runs', 'wickets', 'overs', 'current');
        }

        return ['scores' => $scores];
    }
}

<?php

namespace App\Support\Scoring;

/**
 * Checks match data sent by the scorer (ported unchanged from Run Count backend-laravel). Works on json_decode(..., false) output:
 * JSON objects are stdClass, JSON arrays are PHP lists.
 */
class MatchValidator
{
    /** Why the last validState() call failed, when it was a scoring rule (shown to the scorer). */
    public static ?string $lastError = null;

    /** Dismissals possible on each kind of ball (MCC Laws 21.18, 22.5, 32-39). Free hit: run out, obstructing, hit the ball twice. */
    private const DISMISSALS = [
        'none' => ['bowled', 'caught', 'lbw', 'run out', 'stumped', 'hit wicket', 'obstructing the field', 'hit the ball twice'],
        'wide' => ['run out', 'stumped', 'hit wicket', 'obstructing the field'],
        'noball' => ['run out', 'obstructing the field', 'hit the ball twice'],
        'bye' => ['run out', 'obstructing the field'],
        'legbye' => ['run out', 'obstructing the field'],
    ];
    private const STRIKER_ONLY = ['bowled', 'caught', 'lbw', 'stumped', 'hit wicket', 'hit the ball twice'];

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
        self::$lastError = null;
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
        $ids = array_map(fn ($t) => array_map(fn ($p) => $p->id, $t->players), $teams);
        foreach ($innings as $inn) {
            if (! self::isObj($inn)) {
                return false;
            }
            $batSide = self::get($inn, 'battingTeam');
            $bowlSide = self::get($inn, 'bowlingTeam');
            if (! in_array($batSide, [0, 1], true) || ! in_array($bowlSide, [0, 1], true) || $batSide === $bowlSide) {
                self::$lastError = 'Invalid batting / bowling side.';
                return false;
            }
            $deliveries = self::get($inn, 'deliveries');
            if (! self::isList($deliveries) || count($deliveries) > 5000) {
                return false;
            }
            foreach ($deliveries as $d) {
                if (($err = self::deliveryError($d, $ids[$batSide], $ids[$bowlSide])) !== null) {
                    self::$lastError = $err;
                    return false;
                }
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

    /**
     * Scoring rules for one delivery (MCC Laws 21, 22, 23, 19). Returns why it is invalid, or null.
     *  - wide / no-ball: totalRuns = 1 penalty + runs; never a legal ball.
     *  - runs on a wide are all wides: runsSource must be "wide" (never byes or leg byes).
     *  - a no-ball's runs may come off the bat, as byes or as leg byes.
     *  - a boundary is 4 or 6; a wide can only reach the boundary for 4.
     */
    public static function deliveryError(mixed $d, ?array $batIds = null, ?array $fieldIds = null): ?string
    {
        if (! self::isObj($d)) {
            return 'Invalid delivery.';
        }
        $kind = self::get($d, 'kind');
        $total = self::get($d, 'totalRuns');
        if (! is_int($total) || $total < 0 || $total > 20) {
            return 'Invalid total runs.';
        }
        $over = self::get($d, 'over');
        if (! is_int($over) || $over < 0) {
            return 'Invalid over number.';
        }
        $w = self::get($d, 'wicket');
        if ($w !== null && (! self::isObj($w) || ! is_string(self::get($w, 'type')) || ! is_string(self::get($w, 'playerOutId')))) {
            return 'Invalid wicket.';
        }
        // Players must belong to the right side (team / player ids of this match only).
        if ($batIds !== null && $fieldIds !== null) {
            if ($w !== null && ! in_array($w->playerOutId, $batIds, true)) {
                return 'The dismissed batter is not in the batting side.';
            }
            $fielder = $w !== null ? self::get($w, 'fielderId') : null;
            if ($fielder !== null && ! in_array($fielder, $fieldIds, true)) {
                return 'The fielder is not in the fielding side.';
            }
            if ($kind === 'ball' && (! in_array(self::get($d, 'striker'), $batIds, true) || ! in_array(self::get($d, 'nonStriker'), $batIds, true)
                || ! in_array(self::get($d, 'bowler'), $fieldIds, true))) {
                return 'A batter or the bowler is not in this match.';
            }
        }
        if ($kind === 'event') {
            if ($w !== null && ! in_array($w->type, ['retired hurt', 'retired out', 'timed out'], true)) {
                return 'Invalid dismissal.';
            }
            return null;
        }
        if ($kind !== 'ball') {
            return 'Invalid delivery kind.';
        }
        $extra = self::get($d, 'extra');
        $runs = self::get($d, 'runs');
        $source = self::get($d, 'runsSource');
        $boundary = self::get($d, 'boundary');
        $legal = self::get($d, 'legal');
        if (! is_int($runs) || $runs < 0 || $runs > 7 || ! is_bool($boundary) || ! is_bool($legal)) {
            return 'Invalid runs.';
        }
        $sources = ['none' => ['bat'], 'wide' => ['wide'], 'noball' => ['bat', 'bye', 'legbye'], 'bye' => ['bye'], 'legbye' => ['legbye']];
        if (! isset($sources[$extra]) || ! in_array($source, $sources[$extra], true)) {
            return $extra === 'wide' ? 'Runs off a wide are wides, not byes or leg byes.' : 'Only a no-ball can be combined with byes or leg byes.';
        }
        $penalty = ($extra === 'wide' || $extra === 'noball') ? 1 : 0;
        if ($total !== $runs + $penalty) {
            return 'Total runs do not match.';
        }
        if ($legal !== ($penalty === 0)) {
            return 'Wides and no-balls are not legal deliveries.';
        }
        if ($boundary && ! ($runs === 4 || ($runs === 6 && $source === 'bat'))) {
            return 'Invalid boundary.';
        }
        if ($w !== null) {
            $allowed = self::DISMISSALS[$extra];
            if (self::get($d, 'freeHit') === true) {
                $allowed = array_values(array_intersect($allowed, ['run out', 'obstructing the field', 'hit the ball twice']));
            }
            if (! in_array($w->type, $allowed, true)) {
                return "{$w->type} is not possible on this ball.";
            }
            if (in_array($w->type, self::STRIKER_ONLY, true) && ($w->playerOutId !== self::get($d, 'striker') || $runs !== 0)) {
                return "Only the striker can be out {$w->type}, with no runs.";
            }
        }
        return null;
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

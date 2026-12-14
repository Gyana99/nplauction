<?php

namespace App\Support\Scoring;

use Illuminate\Support\Facades\DB;

/**
 * Builds the batting / bowling / innings rows used for statistics, points table and NRR
 * from the deliveries in a match state. Server-side port of summarize() in the Angular
 * engine (npladmin/src/app/scoring/engine/engine.ts): the numbers never come from the browser.
 *
 * Players picked from NPL squads have engine ids "p<player_registration.id>".
 */
class ScorecardBuilder
{
    private const BOWLER_CREDIT = ['bowled', 'caught', 'lbw', 'stumped', 'hit wicket'];

    /** Registered player id from an engine id ("p12" -> 12), else null. */
    public static function playerIdOf(?string $engineId): ?int
    {
        return ($engineId !== null && preg_match('/^p([1-9][0-9]{0,9})$/', $engineId, $m)) ? (int) $m[1] : null;
    }

    private static function names(\stdClass $state): array
    {
        $names = [];
        foreach ($state->setup->teams as $team) {
            foreach ($team->players as $p) {
                $names[$p->id] = $p->name;
            }
        }
        return $names;
    }

    private static function bowlerRuns(\stdClass $d): int
    {
        if ($d->kind !== 'ball' || $d->extra === 'bye' || $d->extra === 'legbye') {
            return 0;
        }
        if ($d->extra === 'noball') {
            return 1 + ($d->runsSource === 'bat' ? (int) $d->runs : 0);
        }
        return (int) $d->totalRuns;
    }

    private static function howOut(array $names, \stdClass $d): string
    {
        $w = $d->wicket;
        $b = $names[$d->bowler] ?? '';
        $f = $w->fielderId !== null ? ($names[$w->fielderId] ?? '') : '';
        switch ($w->type) {
            case 'bowled': return "b {$b}";
            case 'caught': return $w->fielderId === $d->bowler ? "c & b {$b}" : "c {$f} b {$b}";
            case 'lbw': return "lbw b {$b}";
            case 'stumped': return "st {$f} b {$b}";
            case 'hit wicket': return "hit wicket b {$b}";
            case 'run out': return $f !== '' ? "run out ({$f})" : 'run out';
            default: return (string) $w->type;
        }
    }

    /** One innings -> ['innings' => row, 'batting' => rows, 'bowling' => rows]. */
    public static function innings(\stdClass $state, \stdClass $inn, array $names): array
    {
        $bat = [];
        $bowl = [];
        $order = 0;
        $batter = function (string $id) use (&$bat, &$order, $names) {
            if (!isset($bat[$id])) {
                $bat[$id] = ['engine_player_id' => $id, 'name' => $names[$id] ?? $id, 'position' => ++$order,
                    'runs' => 0, 'balls' => 0, 'fours' => 0, 'sixes' => 0, 'is_out' => 0, 'how_out' => 'not out', 'retired_hurt' => 0];
            }
            return $id;
        };
        $bowler = function (string $id) use (&$bowl, $names) {
            if (!isset($bowl[$id])) {
                $bowl[$id] = ['engine_player_id' => $id, 'name' => $names[$id] ?? $id,
                    'balls' => 0, 'maidens' => 0, 'runs' => 0, 'wickets' => 0, 'wides' => 0, 'noballs' => 0];
            }
            return $id;
        };
        foreach ($inn->battingOrder as $id) {
            $batter($id);
        }

        $runs = 0; $wickets = 0; $legal = 0;
        $ex = ['wides' => 0, 'noballs' => 0, 'byes' => 0, 'legbyes' => 0, 'penalty' => 0];
        $overs = [];

        foreach ($inn->deliveries as $d) {
            $runs += (int) $d->totalRuns;
            if ($d->kind === 'ball') {
                $bw = $bowler($d->bowler);
                $st = $batter($d->striker);
                $bowl[$bw]['runs'] += self::bowlerRuns($d);
                if ($d->extra === 'wide') {
                    $ex['wides'] += (int) $d->totalRuns;
                    $bowl[$bw]['wides']++;
                } elseif ($d->extra === 'noball') {
                    $ex['noballs'] += 1;
                    $bowl[$bw]['noballs']++;
                    if ($d->runsSource === 'bye') $ex['byes'] += (int) $d->runs;
                    if ($d->runsSource === 'legbye') $ex['legbyes'] += (int) $d->runs;
                } elseif ($d->extra === 'bye') {
                    $ex['byes'] += (int) $d->runs;
                } elseif ($d->extra === 'legbye') {
                    $ex['legbyes'] += (int) $d->runs;
                }
                if ($d->extra !== 'wide') $bat[$st]['balls']++;
                if ($d->runsSource === 'bat' && ($d->extra === 'none' || $d->extra === 'noball')) {
                    $bat[$st]['runs'] += (int) $d->runs;
                    if ($d->boundary && (int) $d->runs === 4) $bat[$st]['fours']++;
                    if ($d->boundary && (int) $d->runs === 6) $bat[$st]['sixes']++;
                }
                if ($d->legal) {
                    $legal++;
                    $bowl[$bw]['balls']++;
                }
                if ($d->wicket && in_array($d->wicket->type, self::BOWLER_CREDIT, true) && ($d->wicket->bowlerCredit ?? false)) {
                    $bowl[$bw]['wickets']++;
                }
                $overs[(int) $d->over][] = $d;
            } else {
                $ex['penalty'] += (int) $d->penaltyRuns;
            }
            if ($d->wicket) {
                $out = $batter($d->wicket->playerOutId);
                if ($d->wicket->type === 'retired hurt') {
                    $bat[$out]['retired_hurt'] = 1;
                    $bat[$out]['how_out'] = 'retired hurt';
                } else {
                    $wickets++;
                    $bat[$out]['is_out'] = 1;
                    $bat[$out]['retired_hurt'] = 0;
                    $bat[$out]['how_out'] = mb_substr(self::howOut($names, $d), 0, 120);
                }
            }
        }

        // Maidens: a completed over by one bowler with no runs charged to the bowler.
        foreach ($overs as $list) {
            $legalCount = count(array_filter($list, fn ($d) => $d->legal));
            $bowlers = array_unique(array_map(fn ($d) => $d->bowler, $list));
            $clean = array_reduce($list, fn ($ok, $d) => $ok && self::bowlerRuns($d) === 0, true);
            if ($legalCount === 6 && count($bowlers) === 1 && $clean) {
                $bowl[$list[0]->bowler]['maidens']++;
            }
        }

        foreach ($bat as $id => &$b) {
            $atCrease = $id === $inn->striker || $id === $inn->nonStriker;
            if ($atCrease) $b['retired_hurt'] = 0;
            if ($atCrease || (!$b['is_out'] && !$b['retired_hurt'])) $b['how_out'] = 'not out';
            $b['player_id'] = self::playerIdOf($id);
        }
        unset($b);
        foreach ($bowl as $id => &$b) {
            $b['player_id'] = self::playerIdOf($id);
        }
        unset($b);

        $closeReason = $inn->closeReason ?? null;
        return [
            'innings' => [
                'innings_no' => (int) $inn->index + 1,
                'label' => mb_substr((string) $inn->label, 0, 60),
                'kind' => $inn->kind === 'super' ? 'super' : 'normal',
                'batting_side' => (int) $inn->battingTeam,
                'runs' => $runs,
                'wickets' => $wickets,
                'legal_balls' => $legal,
                'overs_limit' => $inn->oversLimit !== null ? (int) $inn->oversLimit : null,
                'max_wickets' => (int) $inn->maxWickets,
                'all_out' => $closeReason === 'All out' ? 1 : 0,
                'extras_wides' => $ex['wides'],
                'extras_noballs' => $ex['noballs'],
                'extras_byes' => $ex['byes'],
                'extras_legbyes' => $ex['legbyes'],
                'extras_penalty' => $ex['penalty'],
                'target' => $inn->target !== null ? (int) $inn->target : null,
                'closed' => $inn->closed ? 1 : 0,
                'close_reason' => $closeReason !== null ? mb_substr((string) $closeReason, 0, 60) : null,
            ],
            'batting' => array_values($bat),
            'bowling' => array_values($bowl),
        ];
    }

    /**
     * Replaces the derived rows of one match. Call inside the transaction that saves the match.
     * $teamIds = [team id of setup.teams[0], team id of setup.teams[1]] (nulls for friendlies).
     */
    public static function rebuild(int $matchId, \stdClass $state, array $teamIds): void
    {
        DB::table('score_innings')->where('match_id', $matchId)->delete(); // cascades to batting / bowling
        $names = self::names($state);
        foreach ($state->innings as $inn) {
            $card = self::innings($state, $inn, $names);
            $side = $card['innings']['batting_side'];
            $batTeam = $teamIds[$side] ?? null;
            $bowlTeam = $teamIds[1 - $side] ?? null;
            $inningsId = DB::table('score_innings')->insertGetId($card['innings'] + [
                'match_id' => $matchId, 'batting_team_id' => $batTeam, 'bowling_team_id' => $bowlTeam,
            ]);
            foreach ($card['batting'] as $row) {
                DB::table('score_batting')->insert($row + ['innings_id' => $inningsId, 'match_id' => $matchId, 'team_id' => $batTeam]);
            }
            foreach ($card['bowling'] as $row) {
                DB::table('score_bowling')->insert($row + ['innings_id' => $inningsId, 'match_id' => $matchId, 'team_id' => $bowlTeam]);
            }
        }
    }
}

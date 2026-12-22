<?php

namespace Tests\Scoring;

/** Builds engine-shaped match states (as the admin scorer sends them) for the scoring tests. */
trait ScoringTestHelpers
{
    /** Engine delivery with sensible defaults; totalRuns / legal follow the extra unless given. */
    protected static function ball(array $a = []): \stdClass
    {
        $d = array_merge([
            'seq' => 0, 'kind' => 'ball', 'over' => 0, 'legal' => true, 'striker' => 'a0', 'nonStriker' => 'a1', 'bowler' => 'b0',
            'extra' => 'none', 'runs' => 0, 'runsSource' => 'bat', 'boundary' => false, 'penaltyRuns' => 0, 'freeHit' => false,
            'day' => 1, 'wicket' => null,
        ], $a);
        $pen = in_array($d['extra'], ['wide', 'noball'], true) ? 1 : 0;
        if (!array_key_exists('legal', $a)) $d['legal'] = $pen === 0;
        if (!array_key_exists('runsSource', $a)) {
            $d['runsSource'] = ['none' => 'bat', 'wide' => 'wide', 'noball' => 'bat', 'bye' => 'bye', 'legbye' => 'legbye'][$d['extra']];
        }
        if (!array_key_exists('totalRuns', $a)) $d['totalRuns'] = $d['runs'] + $pen;
        if (is_array($d['wicket'])) {
            $d['wicket'] = (object) array_merge(['fielderId' => null, 'bowlerCredit' => in_array($d['wicket']['type'], ['bowled', 'caught', 'lbw', 'stumped', 'hit wicket'], true)], $d['wicket']);
        }
        return json_decode(json_encode($d));
    }

    /** T20 match, Alpha (a0..a10) batting against Bravo (b0..b10), one innings with these deliveries. */
    protected static function state(array $deliveries, array $inn = []): \stdClass
    {
        foreach ($deliveries as $i => $d) {
            $d->seq = $i;
        }
        $team = fn (string $p, string $name) => ['name' => $name, 'players' => array_map(fn ($i) => ['id' => "{$p}{$i}", 'name' => strtoupper($p) . ($i + 1)], range(0, 10))];
        $s = [
            'setup' => ['title' => 'TEST automated scoring', 'venue' => 'Test ground', 'date' => '2026-12-22', 'format' => 'T20', 'oversPerInnings' => 20,
                'days' => 5, 'oversPerDay' => 90, 'playersPerSide' => 11, 'teams' => [$team('a', 'Alpha'), $team('b', 'Bravo')], 'tossWinner' => 0, 'tossDecision' => 'bat'],
            'innings' => [array_merge([
                'index' => 0, 'label' => '1st innings', 'kind' => 'normal', 'battingTeam' => 0, 'bowlingTeam' => 1, 'oversLimit' => 20, 'maxWickets' => 10,
                'target' => null, 'deliveries' => [], 'striker' => 'a0', 'nonStriker' => 'a1', 'bowler' => 'b0', 'lastOverBowler' => null,
                'battingOrder' => ['a0', 'a1'], 'closed' => false, 'closeReason' => null, 'dls' => false,
            ], $inn)],
            'phase' => 'live', 'pending' => null, 'day' => 1, 'followOn' => false, 'result' => null, 'winner' => null,
        ];
        $o = json_decode(json_encode($s));
        $o->innings[0]->deliveries = $deliveries;
        return $o;
    }

    protected static function summary(int $runs = 0, int $wickets = 0, string $overs = '0.0'): \stdClass
    {
        return json_decode(json_encode(['scores' => [['team' => 'Alpha', 'label' => '1st innings', 'runs' => $runs, 'wickets' => $wickets, 'overs' => $overs, 'current' => true]]]));
    }
}

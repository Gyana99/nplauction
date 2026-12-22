<?php

namespace App\Support\Scoring;

use Illuminate\Support\Facades\DB;

/**
 * Read-only extras for the public site, all derived from stored match data (never from the browser):
 *  - live context for a match card (batters at the crease, bowler, run rates, target, recent balls)
 *  - best batsman / best bowler of a finished match
 *  - fall of wickets, partnerships and ball-by-ball commentary for the scorecard page
 */
class MatchInsights
{
    /** Commentary kept per innings on the public scorecard (newest deliveries). */
    private const COMMENTARY_LIMIT = 300;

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

    private static function oversText(int $legalBalls): string
    {
        return intdiv($legalBalls, 6) . '.' . ($legalBalls % 6);
    }

    /** Short ball label used in "recent balls" strips: 0, 4, 6, W, 1WD, 3WD, 2nb, 1lb… */
    public static function ballLabel(\stdClass $d): string
    {
        $pre = ['wide' => 'wd', 'noball' => 'nb', 'bye' => 'b', 'legbye' => 'lb'][$d->extra] ?? '';
        $runs = (int) $d->runs;
        $label = match (true) {
            $d->extra === 'wide' => (1 + $runs) . 'WD', // all wide runs: 1 penalty + runs completed (5WD = to the boundary)
            $pre === '' => (string) $runs,
            default => ($runs ? $runs : '') . $pre,
        };
        if ($d->wicket && $d->wicket->type !== 'retired hurt') {
            // Runs on a wicket ball (e.g. run out going for the 2nd): W+1, W+2WD, W+nb.
            return $pre === '' && !$runs ? 'W' : 'W+' . $label;
        }
        return $label;
    }

    private static function ball(\stdClass $d): array
    {
        return [
            'label' => self::ballLabel($d),
            'extra' => $d->extra === 'none' ? null : $d->extra,
            'runs' => (int) $d->runs,
            // Coloured as a batter's four / six only when hit off the bat (4 byes or 5 wides stay extras).
            'boundary' => (bool) $d->boundary && $d->runsSource === 'bat',
            'wicket' => (bool) ($d->wicket && $d->wicket->type !== 'retired hurt'),
            'legal' => (bool) $d->legal,
            'overNo' => (int) $d->over + 1,
        ];
    }

    /**
     * Live context for a match card: who is batting / bowling, rates, target and recent balls.
     * $card = the innings array from MatchStore::scorecard() (same match).
     */
    public static function live(\stdClass $state, array $card): ?array
    {
        $last = end($state->innings) ?: null;
        if (!$last) {
            return null;
        }
        $names = self::names($state);
        $legal = 0;
        $runs = 0;
        foreach ($last->deliveries as $d) {
            $runs += (int) $d->totalRuns;
            if ($d->kind === 'ball' && $d->legal) $legal++;
        }
        $inn = null;
        foreach ($card as $c) {
            if ($c['no'] === (int) $last->index + 1) $inn = $c;
        }
        $batter = function (?string $id) use ($inn, $names) {
            if ($id === null) return null;
            $pid = ScorecardBuilder::playerIdOf($id);
            foreach (($inn['batting'] ?? []) as $b) {
                if (($pid !== null && (int) $b->player_id === $pid) || ($pid === null && $b->name === ($names[$id] ?? null))) {
                    return ['name' => $b->name, 'runs' => (int) $b->runs, 'balls' => (int) $b->balls, 'fours' => (int) $b->fours, 'sixes' => (int) $b->sixes];
                }
            }
            return ['name' => $names[$id] ?? $id, 'runs' => 0, 'balls' => 0, 'fours' => 0, 'sixes' => 0];
        };
        $bowlerId = $last->bowler ?? $last->lastOverBowler ?? null;
        $bowler = null;
        if ($bowlerId !== null) {
            $pid = ScorecardBuilder::playerIdOf($bowlerId);
            foreach (($inn['bowling'] ?? []) as $b) {
                if (($pid !== null && (int) $b->player_id === $pid) || ($pid === null && $b->name === ($names[$bowlerId] ?? null))) {
                    $bowler = ['name' => $b->name, 'overs' => $b->overs, 'maidens' => (int) $b->maidens, 'runs' => (int) $b->runs, 'wickets' => (int) $b->wickets];
                }
            }
            $bowler ??= ['name' => $names[$bowlerId] ?? $bowlerId, 'overs' => '0.0', 'maidens' => 0, 'runs' => 0, 'wickets' => 0];
        }

        $target = $last->target !== null ? (int) $last->target : null;
        $limit = $last->oversLimit !== null ? (int) $last->oversLimit * 6 : null;
        $remaining = $limit !== null ? max(0, $limit - $legal) : null;
        $need = $target !== null ? max(0, $target - $runs) : null;

        $balls = array_values(array_filter($last->deliveries, fn ($d) => $d->kind === 'ball'));
        $recent = array_map([self::class, 'ball'], array_slice($balls, -12));
        $currentOver = intdiv($legal, 6);
        $thisOver = array_map([self::class, 'ball'], array_values(array_filter($balls, fn ($d) => (int) $d->over === $currentOver)));

        // Current stand: runs and balls since the last wicket (or retirement).
        $pRuns = 0;
        $pBalls = 0;
        foreach ($last->deliveries as $d) {
            if ($d->wicket) {
                $pRuns = 0;
                $pBalls = 0;
                continue;
            }
            $pRuns += (int) $d->totalRuns;
            if ($d->kind === 'ball' && $d->extra !== 'wide') $pBalls++;
        }

        $open = !$last->closed && $state->phase === 'live';
        return [
            'partnership' => $open ? ['runs' => $pRuns, 'balls' => $pBalls] : null,
            'inningsLabel' => $last->label,
            'battingSide' => (int) $last->battingTeam,
            'bowlingSide' => (int) $last->bowlingTeam,
            'runs' => $runs,
            'overs' => self::oversText($legal),
            'currentRunRate' => $legal ? round($runs * 6 / $legal, 2) : 0.0,
            'target' => $target,
            'runsNeeded' => $need,
            'ballsRemaining' => $remaining,
            'requiredRunRate' => ($need !== null && $remaining) ? round($need * 6 / $remaining, 2) : null,
            'striker' => $open ? $batter($last->striker) : null,
            'nonStriker' => $open ? $batter($last->nonStriker) : null,
            'bowler' => $open ? $bowler : null,
            'recentBalls' => $recent,
            'thisOver' => $open ? $thisOver : [],
            'pending' => $state->pending ?? null,
        ];
    }

    // ------------------------------------------------------------------ best performers

    /**
     * Best batsman and best bowler of one or more matches, from score_batting / score_bowling.
     * Normal innings only (super-over figures are not counted). A player who batted twice
     * (multi-innings formats) is ranked on match totals.
     *
     * Batsman: most runs → higher strike rate → more boundaries → not out → earlier in the batting order → name.
     * Bowler (must have bowled at least one legal ball): most wickets → lower economy → fewer runs conceded
     *   → more balls bowled → name.
     *
     * @param int[] $matchIds score_matches.id
     * @param array<int, array{0: ?string, 1: ?string}> $teamNames match id => [setup team 0 name, setup team 1 name]
     * @return array<int, array{bestBatsman: ?array, bestBowler: ?array}>
     */
    public static function bestPerformers(array $matchIds, array $teamNames = []): array
    {
        $out = [];
        if (!$matchIds) {
            return $out;
        }
        $bat = DB::table('score_batting as b')
            ->join('score_innings as i', 'i.id', '=', 'b.innings_id')
            ->leftJoin('player_registration as p', 'p.id', '=', 'b.player_id')
            ->leftJoin('team as t', 't.id', '=', 'b.team_id')
            ->whereIn('b.match_id', $matchIds)->where('i.kind', 'normal')
            ->orderBy('i.innings_no')->orderBy('b.position')
            ->get(['b.match_id', 'b.engine_player_id', 'b.player_id', 'b.name', 'b.runs', 'b.balls', 'b.fours', 'b.sixes', 'b.is_out',
                'b.position', 'i.innings_no', 'i.batting_side', 't.team_name', 'p.photo']);
        $bowl = DB::table('score_bowling as b')
            ->join('score_innings as i', 'i.id', '=', 'b.innings_id')
            ->leftJoin('player_registration as p', 'p.id', '=', 'b.player_id')
            ->leftJoin('team as t', 't.id', '=', 'b.team_id')
            ->whereIn('b.match_id', $matchIds)->where('i.kind', 'normal')
            ->orderBy('i.innings_no')->orderBy('b.id')
            ->get(['b.match_id', 'b.engine_player_id', 'b.player_id', 'b.name', 'b.balls', 'b.maidens', 'b.runs', 'b.wickets',
                'i.batting_side', 't.team_name', 'p.photo']);

        $teamOf = function (object $r, int $side) use ($teamNames) {
            return $r->team_name ?? ($teamNames[(int) $r->match_id][$side] ?? null);
        };

        // ---- batting totals per match + player
        $batters = [];
        $order = 0;
        foreach ($bat as $r) {
            $k = $r->match_id . '|' . $r->engine_player_id;
            $batters[$k] ??= ['matchId' => (int) $r->match_id, 'playerId' => $r->player_id !== null ? (int) $r->player_id : null,
                'name' => $r->name, 'team' => $teamOf($r, (int) $r->batting_side), 'photo' => $r->photo,
                'runs' => 0, 'balls' => 0, 'fours' => 0, 'sixes' => 0, 'notOut' => true, 'order' => ++$order];
            $b = &$batters[$k];
            $b['runs'] += (int) $r->runs;
            $b['balls'] += (int) $r->balls;
            $b['fours'] += (int) $r->fours;
            $b['sixes'] += (int) $r->sixes;
            if ((int) $r->is_out) $b['notOut'] = false;
            unset($b);
        }
        foreach ($batters as &$b) {
            $b['strikeRate'] = $b['balls'] ? round($b['runs'] * 100 / $b['balls'], 2) : 0.0;
        }
        unset($b);
        $batters = array_values(array_filter($batters, fn ($b) => $b['balls'] > 0 || $b['runs'] > 0));
        usort($batters, fn ($a, $b) => [$b['runs'], $b['strikeRate'], $b['fours'] + $b['sixes'], (int) $b['notOut'], $a['order'], $a['name']]
            <=> [$a['runs'], $a['strikeRate'], $a['fours'] + $a['sixes'], (int) $a['notOut'], $b['order'], $b['name']]);

        // ---- bowling totals per match + player
        $bowlers = [];
        foreach ($bowl as $r) {
            $k = $r->match_id . '|' . $r->engine_player_id;
            // The bowling side is the side not batting in that innings.
            $bowlers[$k] ??= ['matchId' => (int) $r->match_id, 'playerId' => $r->player_id !== null ? (int) $r->player_id : null,
                'name' => $r->name, 'team' => $teamOf($r, 1 - (int) $r->batting_side), 'photo' => $r->photo,
                'balls' => 0, 'maidens' => 0, 'runs' => 0, 'wickets' => 0];
            $b = &$bowlers[$k];
            $b['balls'] += (int) $r->balls;
            $b['maidens'] += (int) $r->maidens;
            $b['runs'] += (int) $r->runs;
            $b['wickets'] += (int) $r->wickets;
            unset($b);
        }
        $bowlers = array_values(array_filter($bowlers, fn ($b) => $b['balls'] > 0));
        foreach ($bowlers as &$b) {
            $b['economy'] = round($b['runs'] * 6 / $b['balls'], 2);
            $b['overs'] = self::oversText($b['balls']);
        }
        unset($b);
        usort($bowlers, fn ($a, $b) => [$b['wickets'], $a['runs'] * 6 * $b['balls'], $a['runs'], $b['balls'], $a['name']]
            <=> [$a['wickets'], $b['runs'] * 6 * $a['balls'], $b['runs'], $a['balls'], $b['name']]);

        foreach ($matchIds as $id) {
            $out[(int) $id] = ['bestBatsman' => null, 'bestBowler' => null];
        }
        foreach ($batters as $b) {
            if ($out[$b['matchId']]['bestBatsman'] === null) {
                unset($b['order']);
                $out[$b['matchId']]['bestBatsman'] = $b;
            }
        }
        foreach ($bowlers as $b) {
            if ($out[$b['matchId']]['bestBowler'] === null) {
                $out[$b['matchId']]['bestBowler'] = $b;
            }
        }
        return $out;
    }

    // ------------------------------------------------------------------ scorecard extras

    /** Fall of wickets, partnerships and commentary per innings, keyed by innings number. */
    public static function inningsDetail(\stdClass $state): array
    {
        $names = self::names($state);
        $out = [];
        foreach ($state->innings as $inn) {
            $runs = 0; $legal = 0; $wkts = 0;
            $fow = [];
            $parts = [];
            $cur = null;
            $startPair = function (?string $a, ?string $b) use (&$cur, $names) {
                $cur = ['batter1' => $a !== null ? ($names[$a] ?? $a) : null, 'batter2' => $b !== null ? ($names[$b] ?? $b) : null,
                    'ids' => [$a, $b], 'runs' => 0, 'balls' => 0, 'b1' => 0, 'b2' => 0];
            };
            $comm = [];
            foreach ($inn->deliveries as $d) {
                if ($cur === null && $d->kind === 'ball') {
                    $startPair($d->striker, $d->nonStriker);
                }
                $runs += (int) $d->totalRuns;
                if ($cur !== null) {
                    $cur['runs'] += (int) $d->totalRuns;
                    if ($d->kind === 'ball' && $d->extra !== 'wide') $cur['balls']++;
                    if ($d->kind === 'ball' && $d->runsSource === 'bat' && ($d->extra === 'none' || $d->extra === 'noball')) {
                        if ($d->striker === $cur['ids'][0]) $cur['b1'] += (int) $d->runs;
                        elseif ($d->striker === $cur['ids'][1]) $cur['b2'] += (int) $d->runs;
                    }
                }
                if ($d->kind === 'ball' && $d->legal) $legal++;
                if ($d->kind === 'ball') {
                    $comm[] = [
                        'over' => '', // set below
                        'bowler' => $names[$d->bowler] ?? $d->bowler,
                        'batter' => $names[$d->striker] ?? $d->striker,
                        'text' => self::commentText($names, $d),
                        'score' => $runs . '/' . ($wkts + (($d->wicket && $d->wicket->type !== 'retired hurt') ? 1 : 0)),
                    ] + self::ball($d);
                }
                if ($d->wicket && $d->wicket->type !== 'retired hurt') {
                    $wkts++;
                    $fow[] = ['n' => $wkts, 'score' => $runs, 'name' => $names[$d->wicket->playerOutId] ?? $d->wicket->playerOutId,
                        'over' => self::oversText($legal)];
                    if ($cur !== null) {
                        $parts[] = self::partnership($cur, $wkts);
                        $cur = null;
                    }
                } elseif ($d->wicket && $cur !== null) {
                    // Retired hurt ends the stand without a wicket.
                    $parts[] = self::partnership($cur, $wkts + 1, true);
                    $cur = null;
                }
            }
            if ($cur !== null && ($cur['balls'] > 0 || $cur['runs'] > 0)) {
                $parts[] = self::partnership($cur, $wkts + 1, false, true);
            }
            // Over.ball labels: a legal ball is ball n of its over; an extra shows as the next ball (e.g. 3.4 wd).
            $legalSeen = 0;
            foreach ($comm as &$c) {
                if ($c['legal']) $legalSeen++;
                $c['over'] = intdiv(max(0, $legalSeen - ($c['legal'] ? 1 : 0)), 6) . '.' . ($c['legal'] ? (($legalSeen - 1) % 6) + 1 : ($legalSeen % 6) + 1);
            }
            unset($c);
            $out[(int) $inn->index + 1] = [
                'fallOfWickets' => $fow,
                'partnerships' => $parts,
                'commentary' => array_reverse(array_slice($comm, -self::COMMENTARY_LIMIT)),
                'commentaryTruncated' => count($comm) > self::COMMENTARY_LIMIT,
            ];
        }
        return $out;
    }

    private static function partnership(array $p, int $wicket, bool $retired = false, bool $unbroken = false): array
    {
        return ['wicket' => $wicket, 'batter1' => $p['batter1'], 'batter1Runs' => $p['b1'], 'batter2' => $p['batter2'], 'batter2Runs' => $p['b2'],
            'runs' => $p['runs'], 'balls' => $p['balls'], 'unbroken' => $unbroken, 'retired' => $retired];
    }

    private static function commentText(array $names, \stdClass $d): string
    {
        $bowler = $names[$d->bowler] ?? $d->bowler;
        $batter = $names[$d->striker] ?? $d->striker;
        $runs = (int) $d->runs;
        $what = match ($d->extra) {
            'wide' => $runs ? (1 + $runs) . ' wides' . ($d->boundary ? ' (wide to the boundary)' : " (wide + {$runs} run" . ($runs > 1 ? 's' : '') . ')') : 'wide',
            'noball' => 'no ball' . ($runs ? ', ' . ($d->boundary && $d->runsSource === 'bat' ? ($runs === 6 ? 'SIX' : 'FOUR') : $runs . ' run' . ($runs > 1 ? 's' : '')) . ($d->runsSource !== 'bat' ? " ({$d->runsSource})" : '') : ''),
            'bye' => "{$runs} bye" . ($runs > 1 ? 's' : ''),
            'legbye' => "{$runs} leg bye" . ($runs > 1 ? 's' : ''),
            default => $d->boundary ? ($runs === 6 ? 'SIX' : 'FOUR') : ($runs === 0 ? 'no run' : "{$runs} run" . ($runs > 1 ? 's' : '')),
        };
        $text = "{$bowler} to {$batter}, {$what}";
        if ($d->wicket && $d->wicket->type !== 'retired hurt') {
            $out = $names[$d->wicket->playerOutId] ?? $d->wicket->playerOutId;
            $text .= '. OUT! ' . $out . ' ' . $d->wicket->type;
        } elseif ($d->wicket) {
            $text .= '. ' . ($names[$d->wicket->playerOutId] ?? '') . ' retired hurt';
        }
        if (!empty($d->freeHit)) {
            $text .= ' (free hit)';
        }
        return $text;
    }

    /** Playing XI per side with photos and roles (registered players only have photos). */
    public static function playingXi(\stdClass $state): array
    {
        $ids = [];
        foreach ($state->setup->teams as $t) {
            foreach ($t->players as $p) {
                if ($pid = ScorecardBuilder::playerIdOf($p->id)) $ids[] = $pid;
            }
        }
        $info = $ids ? DB::table('player_registration')->whereIn('id', $ids)->get(['id', 'photo', 'type_of_player', 'player_roll'])->keyBy('id') : collect();
        $out = [];
        foreach ($state->setup->teams as $t) {
            $out[] = array_map(function ($p) use ($info) {
                $pid = ScorecardBuilder::playerIdOf($p->id);
                $row = $pid ? ($info[$pid] ?? null) : null;
                return ['playerId' => $pid, 'name' => $p->name, 'photo' => $row->photo ?? null,
                    'role' => $row && $row->type_of_player !== 'NA' ? $row->type_of_player : null,
                    'captain' => ($row->player_roll ?? null) === 'C', 'sub' => (bool) ($p->sub ?? false)];
            }, $t->players);
        }
        return $out;
    }

    /** "team2 won by 7 wickets" → "7 wickets"; null when no margin is given (tie, no result). */
    public static function margin(?string $result): ?string
    {
        if ($result && preg_match('/\bwon by (.+?)\s*$/i', $result, $m)) {
            return rtrim($m[1], '. ');
        }
        return null;
    }

    /** finished | tied | no_result | abandoned — from the result text. */
    public static function outcome(?string $result, ?int $winnerTeamId, bool $hasWinnerSide = false): string
    {
        $r = strtolower((string) $result);
        if (str_contains($r, 'abandon')) return 'abandoned';
        if (str_contains($r, 'super over') && ($winnerTeamId || $hasWinnerSide)) return 'won';
        if (str_contains($r, 'tie')) return 'tied';
        if (str_contains($r, 'no result') || str_contains($r, 'draw')) return 'no_result';
        return ($winnerTeamId || $hasWinnerSide || str_contains($r, 'won')) ? 'won' : 'no_result';
    }
}

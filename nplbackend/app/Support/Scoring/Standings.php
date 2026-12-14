<?php

namespace App\Support\Scoring;

use Illuminate\Support\Facades\DB;

/**
 * Points table and net run rate for one tournament.
 *
 * Results come from fixtures (completed / abandoned). When a fixture was scored here, its
 * result and run-rate figures come from the scored match; fixtures whose result was typed by
 * hand count for points but not for NRR.
 *
 * NRR (ICC): runs scored / overs faced  -  runs conceded / overs bowled, using the first two
 * (normal) innings only. A side bowled out is counted as having faced its full quota of overs
 * (the innings' overs limit, which includes any revision). No-result matches are left out of NRR.
 */
class Standings
{
    public static function table(int $tournamentId): array
    {
        $t = DB::table('tournaments')->where('id', $tournamentId)->first();
        if (!$t) {
            return [];
        }
        $pts = ['W' => (int) $t->points_win, 'T' => (int) $t->points_tie, 'N' => (int) $t->points_nr, 'L' => (int) $t->points_loss];

        $rows = [];
        $row = function (int $teamId) use (&$rows) {
            if (!isset($rows[$teamId])) {
                $rows[$teamId] = ['team_id' => $teamId, 'played' => 0, 'won' => 0, 'lost' => 0, 'tied' => 0, 'no_result' => 0,
                    'points' => 0, 'runs_for' => 0, 'balls_for' => 0, 'runs_against' => 0, 'balls_against' => 0, 'form' => []];
            }
        };

        // Every team in a fixture of this tournament appears, even before it has played.
        $fixtures = DB::table('fixtures as f')
            ->leftJoin('score_matches as m', 'm.fixture_id', '=', 'f.id')
            ->where('f.tournament_id', $tournamentId)
            ->orderBy('f.match_date')->orderBy('f.match_no')
            ->get(['f.id', 'f.team_a_id', 'f.team_b_id', 'f.status', 'f.winner_team_id', 'f.result_text',
                'm.id as match_id', 'm.status as match_status', 'm.result as match_result']);

        foreach ($fixtures as $f) {
            $a = (int) $f->team_a_id;
            $b = (int) $f->team_b_id;
            $row($a);
            $row($b);

            if ($f->status !== 'completed' && $f->status !== 'abandoned') {
                continue;
            }
            $outcome = self::outcome($f);
            foreach ([$a, $b] as $team) {
                $rows[$team]['played']++;
                if ($outcome === 'N') {
                    $rows[$team]['no_result']++;
                    $rows[$team]['points'] += $pts['N'];
                    $rows[$team]['form'][] = 'N';
                } elseif ($outcome === 'T') {
                    $rows[$team]['tied']++;
                    $rows[$team]['points'] += $pts['T'];
                    $rows[$team]['form'][] = 'T';
                } elseif ((int) $f->winner_team_id === $team) {
                    $rows[$team]['won']++;
                    $rows[$team]['points'] += $pts['W'];
                    $rows[$team]['form'][] = 'W';
                } else {
                    $rows[$team]['lost']++;
                    $rows[$team]['points'] += $pts['L'];
                    $rows[$team]['form'][] = 'L';
                }
            }

            if ($outcome !== 'N' && $f->match_id && $f->match_status === 'finished') {
                $innings = DB::table('score_innings')->where('match_id', $f->match_id)->where('kind', 'normal')
                    ->orderBy('innings_no')->limit(2)->get();
                if (count($innings) === 2) {
                    foreach ($innings as $inn) {
                        if (!$inn->batting_team_id || !$inn->bowling_team_id) {
                            continue;
                        }
                        $balls = ($inn->all_out && $inn->overs_limit) ? $inn->overs_limit * 6 : (int) $inn->legal_balls;
                        $rows[$inn->batting_team_id]['runs_for'] += (int) $inn->runs;
                        $rows[$inn->batting_team_id]['balls_for'] += $balls;
                        $rows[$inn->bowling_team_id]['runs_against'] += (int) $inn->runs;
                        $rows[$inn->bowling_team_id]['balls_against'] += $balls;
                    }
                }
            }
        }

        $teams = DB::table('team')->whereIn('id', array_keys($rows))->get(['id', 'team_name', 'short_name', 'logo'])->keyBy('id');
        $out = [];
        foreach ($rows as $id => $r) {
            $for = $r['balls_for'] ? $r['runs_for'] / ($r['balls_for'] / 6) : 0;
            $against = $r['balls_against'] ? $r['runs_against'] / ($r['balls_against'] / 6) : 0;
            $r['nrr'] = ($r['balls_for'] || $r['balls_against']) ? round($for - $against, 3) : 0.0;
            $r['overs_for'] = intdiv($r['balls_for'], 6) . '.' . ($r['balls_for'] % 6);
            $r['overs_against'] = intdiv($r['balls_against'], 6) . '.' . ($r['balls_against'] % 6);
            $r['form'] = array_slice($r['form'], -5);
            $t = $teams[$id] ?? null;
            $r['team_name'] = $t->team_name ?? ('Team #' . $id);
            $r['short_name'] = $t->short_name ?? '';
            $r['logo'] = $t->logo ?? null;
            $out[] = $r;
        }
        usort($out, fn ($x, $y) => [$y['points'], $y['won'], $y['nrr'], $x['team_name']] <=> [$x['points'], $x['won'], $x['nrr'], $y['team_name']]);
        foreach ($out as $i => &$r) {
            $r['position'] = $i + 1;
        }
        return $out;
    }

    /** 'R' = decided (winner_team_id), 'T' = tie, 'N' = no result / abandoned / draw. */
    private static function outcome(object $f): string
    {
        if ($f->status === 'abandoned') {
            return 'N';
        }
        if ($f->winner_team_id) {
            return 'R';
        }
        if ($f->match_id && $f->match_result !== null) {
            $result = (string) $f->match_result;
            return stripos($result, 'tied') !== false ? 'T' : 'N';
        }
        return preg_match('/tie/i', (string) $f->result_text) ? 'T' : 'N';
    }
}

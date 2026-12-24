<?php

namespace App\Http\Controllers;

use App\Support\Scoring\Standings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Points table, NRR, player and team statistics. Built only from finished matches' derived
 * scorecards (score_innings / score_batting / score_bowling). Used by staff and the public site.
 */
class StatsController extends Controller
{
    private static function tournamentId(Request $request): ?int
    {
        $id = (int) $request->query('tournament_id', 0);
        if ($id) {
            return $id;
        }
        // Default: the active tournament with the latest season.
        $t = DB::table('tournaments')->orderByRaw("status = 'active' DESC")->orderByDesc('season_year')->orderByDesc('id')->value('id');
        return $t ? (int) $t : null;
    }

    /** GET /stats/points-table?tournament_id=  (also /public/points-table) */
    public function pointsTable(Request $request)
    {
        $tid = self::tournamentId($request);
        return response()->json(['status' => true, 'tournament_id' => $tid, 'data' => $tid ? Standings::table($tid) : []]);
    }

    /** Finished matches in scope; only fixture-linked (registered-player) matches count for player stats. */
    private static function matchScope(?int $tid)
    {
        $q = DB::table('score_matches')->where('status', 'finished');
        if ($tid) {
            $q->where('tournament_id', $tid);
        }
        return $q->pluck('id')->all();
    }

    /** GET /stats/players?tournament_id=&team_id=  (also /public/stats/players) */
    public function players(Request $request)
    {
        $tid = self::tournamentId($request);
        $teamId = (int) $request->query('team_id', 0);
        return response()->json(['status' => true, 'tournament_id' => $tid, 'data' => self::playerRows($tid, $teamId)]);
    }

    /**
     * Per-player batting, bowling and fielding totals for one tournament (or all, when $tid is null).
     * $onlyPlayerIds limits the result to those registered players (used by the registration history lookup).
     */
    public static function playerRows(?int $tid, int $teamId = 0, ?array $onlyPlayerIds = null): array
    {
        $ids = self::matchScope($tid);

        $bat = DB::table('score_batting as b')->join('score_innings as i', 'i.id', '=', 'b.innings_id')
            ->whereIn('b.match_id', $ids ?: [0])->whereNotNull('b.player_id')->where('i.kind', 'normal')
            ->groupBy('b.player_id')
            ->selectRaw('b.player_id, COUNT(DISTINCT b.match_id) AS bat_matches, COUNT(*) AS innings, SUM(b.runs) AS runs, SUM(b.balls) AS balls,
                SUM(b.fours) AS fours, SUM(b.sixes) AS sixes, SUM(b.is_out) AS outs, MAX(b.runs) AS highest,
                SUM(b.runs >= 50 AND b.runs < 100) AS fifties, SUM(b.runs >= 100) AS hundreds, SUM(b.runs = 0 AND b.is_out = 1) AS ducks')
            ->get()->keyBy('player_id');
        // Highest score is "not out" (e.g. 54*) if any innings with that score was not out.
        $hsNotOut = DB::table('score_batting as b')->join('score_innings as i', 'i.id', '=', 'b.innings_id')
            ->whereIn('b.match_id', $ids ?: [0])->whereNotNull('b.player_id')->where('i.kind', 'normal')->where('b.is_out', 0)
            ->groupBy('b.player_id')->selectRaw('b.player_id, MAX(b.runs) AS hs')->pluck('hs', 'player_id');

        $bowl = DB::table('score_bowling as w')->join('score_innings as i', 'i.id', '=', 'w.innings_id')
            ->whereIn('w.match_id', $ids ?: [0])->whereNotNull('w.player_id')->where('i.kind', 'normal')
            ->groupBy('w.player_id')
            ->selectRaw('w.player_id, COUNT(DISTINCT w.match_id) AS bowl_matches, SUM(w.balls) AS balls, SUM(w.runs) AS runs, SUM(w.wickets) AS wickets,
                SUM(w.maidens) AS maidens, SUM(w.wickets >= 3) AS three_fers, SUM(w.wides) AS wides, SUM(w.noballs) AS noballs')
            ->get()->keyBy('player_id');
        $best = DB::table('score_bowling as w')->join('score_innings as i', 'i.id', '=', 'w.innings_id')
            ->whereIn('w.match_id', $ids ?: [0])->whereNotNull('w.player_id')->where('i.kind', 'normal')
            ->orderByDesc('w.wickets')->orderBy('w.runs')->get(['w.player_id', 'w.wickets', 'w.runs'])
            ->unique('player_id')->keyBy('player_id');

        // Appearances: the player was in a finished match's XI (engine id "p<id>" in setup.teams).
        // Fielding is not stored in the scorecard tables, so it is counted from the deliveries:
        // catches (incl. caught & bowled), stumpings and run-outs credited to wicket.fielderId, normal innings only.
        $appearances = [];
        $fielding = [];
        foreach (DB::table('score_matches')->whereIn('id', $ids ?: [0])->whereNotNull('fixture_id')->pluck('state_json') as $json) {
            $state = json_decode($json);
            foreach (($state->setup->teams ?? []) as $team) {
                foreach ($team->players as $pl) {
                    if (empty($pl->sub) && preg_match('/^p(\d+)$/', $pl->id, $m)) {
                        $appearances[(int) $m[1]] = ($appearances[(int) $m[1]] ?? 0) + 1;
                    }
                }
            }
            foreach (($state->innings ?? []) as $inn) {
                if (($inn->kind ?? 'normal') === 'super') {
                    continue;
                }
                foreach (($inn->deliveries ?? []) as $d) {
                    $w = $d->wicket ?? null;
                    if (!$w || !in_array($w->type ?? '', ['caught', 'stumped', 'run out'], true)) {
                        continue;
                    }
                    $fid = \App\Support\Scoring\ScorecardBuilder::playerIdOf($w->fielderId ?? null);
                    if ($fid) {
                        $key = ['caught' => 'catches', 'stumped' => 'stumpings', 'run out' => 'run_outs'][$w->type];
                        $fielding[$fid][$key] = ($fielding[$fid][$key] ?? 0) + 1;
                    }
                }
            }
        }

        $playerIds = array_unique(array_merge($bat->keys()->all(), $bowl->keys()->all(), array_keys($appearances), array_keys($fielding)));
        if ($onlyPlayerIds !== null) {
            $playerIds = array_values(array_intersect($playerIds, array_map('intval', $onlyPlayerIds)));
        }
        $players = DB::table('player_registration as p')->leftJoin('team as t', 't.id', '=', 'p.team')
            ->whereIn('p.id', $playerIds ?: [0])
            ->when($teamId, fn ($q) => $q->where('p.team', $teamId))
            ->get(['p.id', 'p.registration_no', 'p.name', 'p.photo', 'p.type_of_player', 'p.team', 't.team_name', 't.short_name']);

        $out = [];
        foreach ($players as $p) {
            $b = $bat[$p->id] ?? null;
            $w = $bowl[$p->id] ?? null;
            $bb = $best[$p->id] ?? null;
            $runs = (int) ($b->runs ?? 0);
            $outs = (int) ($b->outs ?? 0);
            $balls = (int) ($b->balls ?? 0);
            $wBalls = (int) ($w->balls ?? 0);
            $wRuns = (int) ($w->runs ?? 0);
            $wkts = (int) ($w->wickets ?? 0);
            $hs = (int) ($b->highest ?? 0);
            $out[] = [
                'player_id' => $p->id, 'registration_no' => $p->registration_no, 'name' => $p->name, 'photo' => $p->photo,
                'role' => $p->type_of_player, 'team_id' => $p->team, 'team_name' => $p->team_name, 'team_short' => $p->short_name,
                'matches' => (int) ($appearances[$p->id] ?? 0),
                'batting' => [
                    'innings' => (int) ($b->innings ?? 0), 'runs' => $runs, 'balls' => $balls, 'not_outs' => (int) ($b->innings ?? 0) - $outs,
                    'highest' => $b ? ($hs . (isset($hsNotOut[$p->id]) && (int) $hsNotOut[$p->id] === $hs ? '*' : '')) : '-',
                    'average' => $outs ? round($runs / $outs, 2) : null,
                    'strike_rate' => $balls ? round($runs * 100 / $balls, 2) : null,
                    'fours' => (int) ($b->fours ?? 0), 'sixes' => (int) ($b->sixes ?? 0),
                    'fifties' => (int) ($b->fifties ?? 0), 'hundreds' => (int) ($b->hundreds ?? 0), 'ducks' => (int) ($b->ducks ?? 0),
                ],
                'bowling' => [
                    'balls' => $wBalls, 'overs' => intdiv($wBalls, 6) . '.' . ($wBalls % 6), 'runs' => $wRuns, 'wickets' => $wkts,
                    'maidens' => (int) ($w->maidens ?? 0),
                    'best' => $bb ? $bb->wickets . '/' . $bb->runs : '-',
                    'average' => $wkts ? round($wRuns / $wkts, 2) : null,
                    'economy' => $wBalls ? round($wRuns * 6 / $wBalls, 2) : null,
                    'strike_rate' => $wkts ? round($wBalls / $wkts, 1) : null,
                    'three_fers' => (int) ($w->three_fers ?? 0),
                ],
                'fielding' => [
                    'catches' => (int) ($fielding[$p->id]['catches'] ?? 0),
                    'stumpings' => (int) ($fielding[$p->id]['stumpings'] ?? 0),
                    'run_outs' => (int) ($fielding[$p->id]['run_outs'] ?? 0),
                    'dismissals' => (int) (($fielding[$p->id]['catches'] ?? 0) + ($fielding[$p->id]['stumpings'] ?? 0)),
                ],
            ];
        }
        usort($out, fn ($a, $b) => [$b['batting']['runs'], $b['bowling']['wickets']] <=> [$a['batting']['runs'], $a['bowling']['wickets']]);
        return $out;
    }

    /** GET /stats/teams?tournament_id= */
    public function teams(Request $request)
    {
        $tid = self::tournamentId($request);
        $standings = $tid ? collect(Standings::table($tid))->keyBy('team_id') : collect();
        $ids = self::matchScope($tid);

        $inn = DB::table('score_innings')->whereIn('match_id', $ids ?: [0])->where('kind', 'normal')->whereNotNull('batting_team_id')
            ->groupBy('batting_team_id')
            ->selectRaw('batting_team_id AS team_id, COUNT(*) AS innings, SUM(runs) AS runs, SUM(wickets) AS wickets_lost,
                SUM(legal_balls) AS balls, MAX(runs) AS highest, MIN(runs) AS lowest,
                SUM(extras_wides + extras_noballs + extras_byes + extras_legbyes + extras_penalty) AS extras_received')
            ->get()->keyBy('team_id');
        $bowled = DB::table('score_innings')->whereIn('match_id', $ids ?: [0])->where('kind', 'normal')->whereNotNull('bowling_team_id')
            ->groupBy('bowling_team_id')
            ->selectRaw('bowling_team_id AS team_id, SUM(wickets) AS wickets_taken, SUM(runs) AS runs_conceded,
                SUM(extras_wides + extras_noballs) AS extras_bowled')
            ->get()->keyBy('team_id');
        $boundaries = DB::table('score_batting')->whereIn('match_id', $ids ?: [0])->whereNotNull('team_id')
            ->groupBy('team_id')->selectRaw('team_id, SUM(fours) AS fours, SUM(sixes) AS sixes')->get()->keyBy('team_id');

        $teamIds = array_unique(array_merge($standings->keys()->all(), $inn->keys()->all()));
        $teams = DB::table('team')->whereIn('id', $teamIds ?: [0])->orderBy('team_name')->get(['id', 'team_name', 'short_name', 'logo']);
        $out = [];
        foreach ($teams as $t) {
            $s = $standings[$t->id] ?? null;
            $i = $inn[$t->id] ?? null;
            $b = $bowled[$t->id] ?? null;
            $x = $boundaries[$t->id] ?? null;
            $out[] = [
                'team_id' => $t->id, 'team_name' => $t->team_name, 'short_name' => $t->short_name, 'logo' => $t->logo,
                'played' => $s['played'] ?? 0, 'won' => $s['won'] ?? 0, 'lost' => $s['lost'] ?? 0, 'tied' => $s['tied'] ?? 0,
                'no_result' => $s['no_result'] ?? 0, 'points' => $s['points'] ?? 0, 'nrr' => $s['nrr'] ?? 0,
                'win_pct' => !empty($s['played']) ? round(($s['won'] / $s['played']) * 100, 1) : null,
                'runs' => (int) ($i->runs ?? 0), 'wickets_lost' => (int) ($i->wickets_lost ?? 0),
                'run_rate' => !empty($i->balls) ? round($i->runs * 6 / $i->balls, 2) : null,
                'highest' => $i->highest ?? null, 'lowest' => $i->lowest ?? null,
                'wickets_taken' => (int) ($b->wickets_taken ?? 0), 'runs_conceded' => (int) ($b->runs_conceded ?? 0),
                'extras_bowled' => (int) ($b->extras_bowled ?? 0),
                'fours' => (int) ($x->fours ?? 0), 'sixes' => (int) ($x->sixes ?? 0),
            ];
        }
        return response()->json(['status' => true, 'tournament_id' => $tid, 'data' => $out]);
    }
}

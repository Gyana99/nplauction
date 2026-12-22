<?php

namespace App\Http\Controllers;

use App\Support\Scoring\MatchInsights;
use App\Support\Scoring\MatchStore;
use App\Support\Scoring\MatchValidator;
use App\Support\Settings;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Live scoring (ported from Run Count). The ICC engine runs in the admin app; after every
 * ball the whole match is saved here with the version the scorer last saw, so a stale or
 * repeated save is refused (409) instead of being applied twice.
 *
 * Roles: 1 organiser, 3 scorer, 5 tournament manager may score. Scorers may only score
 * fixtures assigned to them (or unassigned ones) and only change matches they started.
 */
class ScoringController extends Controller
{
    private const SCORING_ROLES = ['1', '3', '5'];

    public function __construct(private readonly MatchStore $matches) {}

    private static function fail(int $status, string $message, array $extra = [])
    {
        return response()->json(['status' => false, 'message' => $message] + $extra, $status);
    }

    private static function ok($data = null, string $message = 'OK', int $status = 200)
    {
        return response()->json(['status' => true, 'message' => $message, 'data' => $data], $status);
    }

    /** JSON body with objects kept as stdClass, so the match state is stored exactly as sent. */
    private static function body(Request $request): ?\stdClass
    {
        $raw = $request->getContent();
        if (trim($raw) === '') {
            return null;
        }
        try {
            $b = json_decode($raw, false, 512, JSON_THROW_ON_ERROR | JSON_BIGINT_AS_STRING);
        } catch (\JsonException $e) {
            return null;
        }
        return $b instanceof \stdClass ? $b : null;
    }

    private static function field(?\stdClass $o, string $key)
    {
        return $o && property_exists($o, $key) ? $o->{$key} : null;
    }

    private static function me(Request $request): object
    {
        return $request->attributes->get('auth');
    }

    // ---------------------------------------------------------------- reading

    /** GET /scoring/matches?tournament_id=&status=live|finished&mine=1 */
    public function index(Request $request)
    {
        $status = $request->query('status');
        if ($status !== null && !in_array($status, ['live', 'finished'], true)) {
            return self::fail(422, 'Invalid status filter.');
        }
        return self::ok($this->matches->list([
            'tournament_id' => $request->query('tournament_id'),
            'status' => $status,
            'scorer' => $request->query('mine') ? (int) self::me($request)->sub : null,
            'limit' => $request->query('limit', 100),
        ]));
    }

    /** GET /scoring/matches/{id} — also used for live polling. */
    public function show(string $id)
    {
        $record = $this->matches->getRecord($id);
        return $record ? self::ok($record)->header('Cache-Control', 'no-store') : self::fail(404, 'Match not found');
    }

    /**
     * GET /public/live/{id} — match without the raw ball log, plus the server-built scorecard, current over
     * and (added for the public scorecard page) live context, best performers, fall of wickets,
     * partnerships, commentary and playing XIs.
     */
    public function publicShow(string $id)
    {
        $record = $this->matches->getRecord($id);
        if (!$record) {
            return self::fail(404, 'Match not found');
        }
        $state = $record['state'];
        unset($record['state'], $record['ownerId'], $record['ownerName']); // staff names stay private
        $last = end($state->innings) ?: null;
        $names = [];
        foreach ($state->setup->teams as $t) {
            foreach ($t->players as $p) {
                $names[$p->id] = $p->name;
            }
        }
        $record['teams'] = array_map(fn ($t) => $t->name, $state->setup->teams);
        $record['toss'] = ['winner' => $state->setup->tossWinner, 'decision' => $state->setup->tossDecision];
        $record['current'] = $last && !$last->closed && $state->phase === 'live' ? [
            'striker' => $names[$last->striker] ?? null,
            'nonStriker' => $names[$last->nonStriker] ?? null,
            'bowler' => $names[$last->bowler] ?? null,
            'thisOver' => array_values(array_map(fn ($d) => ['extra' => $d->extra, 'runs' => $d->runs, 'boundary' => $d->boundary,
                'wicket' => $d->wicket && $d->wicket->type !== 'retired hurt', 'legal' => $d->legal],
                array_filter($last->deliveries, fn ($d) => $d->kind === 'ball' && $d->over === intdiv(count(array_filter($last->deliveries, fn ($x) => $x->kind === 'ball' && $x->legal)), 6)))),
        ] : null;
        $record['scorecard'] = $this->matches->scorecard($record['dbId']);
        $record['live'] = MatchInsights::live($state, $record['scorecard']);
        $record['oversPerInnings'] = isset($state->setup->oversPerInnings) ? (int) $state->setup->oversPerInnings : null;
        $record['winnerSide'] = ($state->winner ?? null) === 0 || ($state->winner ?? null) === 1 ? $state->winner : null;
        $record['margin'] = MatchInsights::margin($record['result']);
        $record['outcome'] = $record['status'] === 'finished' ? MatchInsights::outcome($record['result'], $record['winnerTeamId'], $record['winnerSide'] !== null) : 'live';
        $best = MatchInsights::bestPerformers([$record['dbId']], [$record['dbId'] => $record['teams']])[$record['dbId']];
        $record['bestBatsman'] = $best['bestBatsman'];
        $record['bestBowler'] = $best['bestBowler'];
        $detail = MatchInsights::inningsDetail($state);
        foreach ($record['scorecard'] as &$inn) {
            $inn += $detail[$inn['no']] ?? ['fallOfWickets' => [], 'partnerships' => [], 'commentary' => [], 'commentaryTruncated' => false];
        }
        unset($inn);
        $record['playingXi'] = MatchInsights::playingXi($state);
        return self::ok($record)->header('Cache-Control', 'no-store');
    }

    /** GET /scoring/fixtures/{id}/setup — everything the "start match" screen needs. */
    public function fixtureSetup(Request $request, int $id)
    {
        $f = DB::table('fixtures as f')->leftJoin('tournaments as t', 't.id', '=', 'f.tournament_id')
            ->where('f.id', $id)->first(['f.*', 't.name as tournament_name', 't.format as t_format', 't.overs_per_innings', 't.players_per_side']);
        if (!$f) {
            return self::fail(404, 'Fixture not found');
        }
        $teams = [];
        foreach ([$f->team_a_id, $f->team_b_id] as $teamId) {
            $team = DB::table('team')->where('id', $teamId)->first(['id', 'team_name', 'short_name', 'logo']);
            $squad = DB::table('player_registration')->where('team', $teamId)->where('status', 1)->where('auction_status', 'sold')
                ->orderBy('name')->get(['id', 'registration_no', 'name', 'photo', 'type_of_player', 'batting_style', 'bowling_style', 'player_roll']);
            $xi = DB::table('playing_xi')->where('team_id', $teamId)->orderBy('order_no')->pluck('player_id');
            $teams[] = ['team' => $team, 'squad' => $squad, 'saved_xi' => $xi];
        }
        return self::ok([
            'fixture' => $f,
            'teams' => $teams,
            'defaults' => [
                'format' => $f->t_format ?? 'T20',
                'overs' => (int) ($f->overs_per_innings ?? Settings::get('default_overs', 20)),
                'players_per_side' => (int) ($f->players_per_side ?? Settings::get('default_players_per_side', 11)),
            ],
            'match' => $f->runcount_match_id ? $this->matches->getRecord($f->runcount_match_id) : null,
            'can_start' => $this->startError($request, $f) === null,
            'start_error' => $this->startError($request, $f),
        ]);
    }

    private function startError(Request $request, object $f): ?string
    {
        $me = self::me($request);
        if (!in_array((string) $me->role, self::SCORING_ROLES, true)) {
            return 'Only organisers, tournament managers and scorers can start a match.';
        }
        if ((string) $me->role === '3' && $f->scorer_admin_id && (int) $f->scorer_admin_id !== (int) $me->sub) {
            return 'This fixture is assigned to another scorer.';
        }
        if (DB::table('score_matches')->where('fixture_id', $f->id)->exists()) {
            return 'Scoring for this fixture has already started.';
        }
        if (in_array($f->status, ['completed', 'abandoned'], true)) {
            return 'This fixture is already ' . $f->status . '.';
        }
        return null;
    }

    // ---------------------------------------------------------------- writing

    /**
     * POST /scoring/matches  { state, summary, fixture_id?, team_ids?: [idOfSetupTeam0, idOfSetupTeam1] }
     * With fixture_id the two teams must be the fixture's teams and every player an NPL squad
     * member (engine id "p<player id>"). Without it the match is a friendly with free-text players.
     */
    public function store(Request $request)
    {
        $body = self::body($request);
        $state = self::field($body, 'state');
        $summary = MatchValidator::cleanSummary(self::field($body, 'summary'));
        if (!MatchValidator::validState($state) || !$summary) {
            return self::fail(422, MatchValidator::$lastError ?? 'Invalid match data');
        }
        $me = self::me($request);
        $fixtureId = self::field($body, 'fixture_id');

        if ($fixtureId === null) {
            if ((string) $me->role === '3' && !filter_var(Settings::get('scorer_friendlies', '1'), FILTER_VALIDATE_BOOLEAN)) {
                return self::fail(403, 'Scorers can only score scheduled fixtures.');
            }
            $created = DB::transaction(fn () => $this->matches->create((int) $me->sub, $state, $summary, null, [null, null]));
            return self::ok($created, 'Match created', 201);
        }

        if (!is_int($fixtureId)) {
            return self::fail(422, 'Invalid fixture.');
        }
        $teamIds = self::field($body, 'team_ids');
        if (!is_array($teamIds) || count($teamIds) !== 2 || !is_int($teamIds[0]) || !is_int($teamIds[1])) {
            return self::fail(422, 'Both teams are required.');
        }

        try {
            return DB::transaction(function () use ($request, $fixtureId, $teamIds, $state, $summary, $me) {
                $f = DB::table('fixtures')->where('id', $fixtureId)->lockForUpdate()->first();
                if (!$f) {
                    return self::fail(404, 'Fixture not found');
                }
                if ($err = $this->startError($request, $f)) {
                    return self::fail(409, $err, ['code' => 'already_started']);
                }
                $expected = [(int) $f->team_a_id, (int) $f->team_b_id];
                $given = $teamIds;
                sort($expected);
                sort($given);
                if ($expected !== $given) {
                    return self::fail(422, 'The teams must be the two teams of this fixture.');
                }
                if ($err = $this->checkSquads($state, $teamIds)) {
                    return self::fail(422, $err);
                }
                return self::ok($this->matches->create((int) $me->sub, $state, $summary, $f, $teamIds), 'Match started', 201);
            });
        } catch (QueryException $e) {
            if (($e->errorInfo[1] ?? null) === 1062) {
                return self::fail(409, 'Scoring for this fixture has already started.', ['code' => 'already_started']);
            }
            throw $e;
        }
    }

    /** Every player must be a sold, approved player of that team; names are replaced by the registered names. */
    private function checkSquads(\stdClass $state, array $teamIds): ?string
    {
        foreach ($state->setup->teams as $i => $team) {
            $ids = [];
            foreach ($team->players as $p) {
                if (!preg_match('/^p([1-9][0-9]{0,9})$/', $p->id, $m)) {
                    return 'Players must be picked from the team squad.';
                }
                $ids[(int) $m[1]] = $p;
            }
            if (count($ids) !== count($team->players)) {
                return 'A player was picked twice.';
            }
            $rows = DB::table('player_registration')->whereIn('id', array_keys($ids))->where('team', $teamIds[$i])
                ->where('status', 1)->where('auction_status', 'sold')->pluck('name', 'id');
            if (count($rows) !== count($ids)) {
                return 'All players must belong to the squad of ' . $team->name . '.';
            }
            foreach ($ids as $pid => $p) {
                $p->name = mb_substr((string) $rows[$pid], 0, 100);
            }
            $teamName = DB::table('team')->where('id', $teamIds[$i])->value('team_name');
            if ($teamName) {
                $team->name = mb_substr($teamName, 0, 100);
            }
        }
        return null;
    }

    /** Player ids per team in a state, sorted (used to stop squads changing mid-match). */
    private static function playerSets(\stdClass $state): array
    {
        return array_map(function ($t) {
            $ids = array_map(fn ($p) => $p->id, $t->players);
            sort($ids);
            return $ids;
        }, $state->setup->teams);
    }

    /** PUT /scoring/matches/{id}  { state, summary, version } */
    public function update(Request $request, string $id)
    {
        $body = self::body($request);
        $state = self::field($body, 'state');
        $version = self::field($body, 'version');
        $summary = MatchValidator::cleanSummary(self::field($body, 'summary'));
        if (!is_int($version)) {
            return self::fail(422, 'Invalid request');
        }
        if (!MatchValidator::validState($state) || !$summary) {
            return self::fail(422, MatchValidator::$lastError ?? 'Invalid match data');
        }
        $me = self::me($request);

        return DB::transaction(function () use ($id, $state, $summary, $version, $me) {
            $row = $this->matches->getRow($id, true);
            if (!$row) {
                return self::fail(404, 'Match not found');
            }
            if ((int) $row->scorer_admin_id !== (int) $me->sub && (string) $me->role !== '1') {
                return self::fail(403, 'Only the scorer who started this match (or an organiser) can change it.');
            }
            if ($version !== (int) $row->version) {
                return self::fail(409, 'This match was changed somewhere else. Reload to continue.', ['code' => 'conflict', 'version' => (int) $row->version]);
            }
            if ($row->fixture_id) {
                $stored = json_decode($row->state_json);
                if (self::playerSets($stored) !== self::playerSets($state)) {
                    return self::fail(422, 'The playing XIs cannot be changed after the match has started.');
                }
                // Keep the registered names and team names.
                foreach ($state->setup->teams as $i => $team) {
                    $team->name = $stored->setup->teams[$i]->name;
                    $names = [];
                    foreach ($stored->setup->teams[$i]->players as $p) {
                        $names[$p->id] = $p->name;
                    }
                    foreach ($team->players as $p) {
                        $p->name = $names[$p->id];
                    }
                }
            }
            $new = $this->matches->update($row, $version, $state, $summary);
            if ($new === null) {
                return self::fail(409, 'This match was changed somewhere else. Reload to continue.', ['code' => 'conflict', 'version' => (int) $row->version]);
            }
            return self::ok(['version' => $new, 'updatedAt' => MatchStore::toIso(DB::table('score_matches')->where('id', $row->id)->value('updated_at'))], 'Saved');
        });
    }

    /** DELETE /scoring/matches/{id} (organiser). The fixture goes back to "scheduled". */
    public function destroy(string $id)
    {
        return DB::transaction(function () use ($id) {
            $row = $this->matches->getRow($id, true);
            if (!$row) {
                return self::fail(404, 'Match not found');
            }
            $this->matches->remove($row);
            return self::ok(null, 'Match deleted');
        });
    }

    // ---------------------------------------------------------------- public (no login)

    /**
     * GET /public/live?status=&tournament_id= — live first, then recent results.
     * Live matches also carry team names, toss and live context (batters, bowler, rates, recent balls).
     */
    public function publicList(Request $request)
    {
        $status = $request->query('status');
        $rows = $this->matches->list([
            'tournament_id' => $request->query('tournament_id'),
            'status' => in_array($status, ['live', 'finished'], true) ? $status : null,
            'limit' => 50,
        ]);
        $liveIds = array_map(fn ($m) => $m['dbId'], array_filter($rows, fn ($m) => $m['status'] === 'live'));
        $states = $this->matches->states($liveIds);
        foreach ($rows as &$m) {
            $state = $states[$m['dbId']] ?? null;
            if ($state) {
                $m['teams'] = array_map(fn ($t) => $t->name, $state->setup->teams);
                $m['toss'] = ['winner' => $state->setup->tossWinner, 'decision' => $state->setup->tossDecision];
                $m['live'] = MatchInsights::live($state, $this->matches->scorecard($m['dbId']));
            }
            unset($m['ownerId'], $m['ownerName']);
        }
        unset($m);
        return self::ok($rows)->header('Cache-Control', 'no-store');
    }

    /**
     * GET /public/results?tournament_id=&season=&team_id=&date=YYYY-MM-DD&page=1&per_page=12
     * Completed match history, newest first: finished scored matches (with best batsman / bowler)
     * plus completed or abandoned fixtures that were never scored.
     */
    public function publicResults(Request $request)
    {
        $tournamentId = (int) $request->query('tournament_id', 0);
        $season = (int) $request->query('season', 0);
        $teamId = (int) $request->query('team_id', 0);
        $date = (string) $request->query('date', '');
        if ($date !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            return self::fail(422, 'Invalid date.');
        }
        $perPage = min(48, max(1, (int) $request->query('per_page', 12)));
        $page = max(1, (int) $request->query('page', 1));

        $q = $this->matches->finishedQuery();
        if ($tournamentId) $q->where('m.tournament_id', $tournamentId);
        if ($season) $q->where('t.season_year', $season);
        if ($teamId) $q->where(fn ($w) => $w->where('m.team_a_id', $teamId)->orWhere('m.team_b_id', $teamId));
        if ($date !== '') $q->whereRaw('DATE(COALESCE(f.match_date, m.match_date)) = ?', [$date]);
        $scored = $q->orderByDesc('m.updated_at')->limit(1000)->get();

        // Completed / abandoned fixtures without a scored match (e.g. washed out).
        $fq = DB::table('fixtures as f')
            ->leftJoin('score_matches as sm', 'sm.fixture_id', '=', 'f.id')
            ->leftJoin('team as a', 'a.id', '=', 'f.team_a_id')
            ->leftJoin('team as b', 'b.id', '=', 'f.team_b_id')
            ->leftJoin('tournaments as t', 't.id', '=', 'f.tournament_id')
            ->whereIn('f.status', ['completed', 'abandoned'])->whereNull('sm.id');
        if ($tournamentId) $fq->where('f.tournament_id', $tournamentId);
        if ($season) $fq->where('t.season_year', $season);
        if ($teamId) $fq->where(fn ($w) => $w->where('f.team_a_id', $teamId)->orWhere('f.team_b_id', $teamId));
        if ($date !== '') $fq->whereDate('f.match_date', $date);
        $unscored = $fq->limit(1000)->get(['f.id', 'f.tournament_id', 'f.match_no', 'f.stage', 'f.venue', 'f.match_date', 'f.status', 'f.result_text',
            'f.winner_team_id', 'f.team_a_id', 'f.team_b_id', 'f.updated_at', 't.name as tournament_name', 't.season_year',
            'a.team_name as team_a_name', 'a.short_name as team_a_short', 'a.logo as team_a_logo',
            'b.team_name as team_b_name', 'b.short_name as team_b_short', 'b.logo as team_b_logo']);

        $items = [];
        foreach ($scored as $r) {
            $m = MatchStore::listItem($r);
            unset($m['ownerId'], $m['ownerName']);
            $winnerSide = is_numeric($r->winner_side) ? (int) $r->winner_side : null;
            $m['teams'] = [$r->team0_name, $r->team1_name];
            $m['winnerSide'] = $winnerSide === 0 || $winnerSide === 1 ? $winnerSide : null;
            $m['winnerName'] = $m['winnerSide'] !== null ? $m['teams'][$m['winnerSide']] : null;
            $m['margin'] = MatchInsights::margin($m['result']);
            $m['outcome'] = MatchInsights::outcome($m['result'], $m['winnerTeamId'], $m['winnerSide'] !== null);
            $m['hasScorecard'] = true;
            $m['sortKey'] = self::sortKey($r->fixture_date ?? $r->match_date, $r->updated_at);
            $items[] = $m;
        }
        foreach ($unscored as $f) {
            $winnerSide = $f->winner_team_id ? ((int) $f->winner_team_id === (int) $f->team_a_id ? 0 : ((int) $f->winner_team_id === (int) $f->team_b_id ? 1 : null)) : null;
            $teams = [$f->team_a_name, $f->team_b_name];
            $items[] = [
                'id' => null, 'dbId' => null, 'tournamentId' => $f->tournament_id !== null ? (int) $f->tournament_id : null,
                'tournamentName' => $f->tournament_name, 'season' => $f->season_year !== null ? (int) $f->season_year : null,
                'fixtureId' => (int) $f->id, 'fixtureDate' => $f->match_date, 'matchNo' => $f->match_no !== null ? (int) $f->match_no : null, 'stage' => $f->stage,
                'teamA' => $f->team_a_id ? ['id' => (int) $f->team_a_id, 'name' => $f->team_a_name, 'short' => $f->team_a_short, 'logo' => $f->team_a_logo] : null,
                'teamB' => $f->team_b_id ? ['id' => (int) $f->team_b_id, 'name' => $f->team_b_name, 'short' => $f->team_b_short, 'logo' => $f->team_b_logo] : null,
                'teams' => $teams, 'title' => trim(($teams[0] ?? 'TBA') . ' vs ' . ($teams[1] ?? 'TBA')), 'venue' => (string) $f->venue,
                'matchDate' => $f->match_date, 'format' => null, 'status' => $f->status === 'abandoned' ? 'abandoned' : 'finished',
                'result' => $f->result_text ?? ($f->status === 'abandoned' ? 'Match abandoned' : null),
                'winnerTeamId' => $f->winner_team_id !== null ? (int) $f->winner_team_id : null, 'winnerSide' => $winnerSide,
                'winnerName' => $winnerSide !== null ? $teams[$winnerSide] : null, 'margin' => MatchInsights::margin($f->result_text),
                'outcome' => $f->status === 'abandoned' ? 'abandoned' : MatchInsights::outcome($f->result_text, $f->winner_team_id ? (int) $f->winner_team_id : null),
                'summary' => ['scores' => []], 'hasScorecard' => false, 'updatedAt' => $f->updated_at, 'version' => 0,
                'sortKey' => self::sortKey($f->match_date, $f->updated_at),
            ];
        }
        usort($items, fn ($a, $b) => strcmp($b['sortKey'], $a['sortKey']));
        $total = count($items);
        $pageItems = array_slice($items, ($page - 1) * $perPage, $perPage);

        $ids = array_values(array_filter(array_map(fn ($m) => $m['dbId'], $pageItems)));
        $teamNames = [];
        foreach ($pageItems as $m) {
            if ($m['dbId']) $teamNames[$m['dbId']] = $m['teams'];
        }
        $best = MatchInsights::bestPerformers($ids, $teamNames);
        foreach ($pageItems as &$m) {
            $m['bestBatsman'] = $m['dbId'] ? ($best[$m['dbId']]['bestBatsman'] ?? null) : null;
            $m['bestBowler'] = $m['dbId'] ? ($best[$m['dbId']]['bestBowler'] ?? null) : null;
            unset($m['sortKey']);
        }
        unset($m);

        return response()->json(['status' => true, 'message' => 'OK', 'data' => $pageItems, 'meta' => [
            'page' => $page, 'perPage' => $perPage, 'total' => $total, 'lastPage' => max(1, (int) ceil($total / $perPage)),
        ]])->header('Cache-Control', 'no-cache');
    }

    /** "2026-12-18 15:00:00|2026-12-18 12:11:37" — sorts by match date, then last update. */
    private static function sortKey(?string $date, ?string $updated): string
    {
        $ts = $date ? strtotime($date) : false;
        return ($ts ? date('Y-m-d H:i:s', $ts) : '0000-00-00 00:00:00') . '|' . (string) $updated;
    }
}

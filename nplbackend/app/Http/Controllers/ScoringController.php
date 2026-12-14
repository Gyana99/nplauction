<?php

namespace App\Http\Controllers;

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

    /** GET /public/live/{id} — match without the raw ball log, plus the server-built scorecard and current over. */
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
            return self::fail(422, 'Invalid match data');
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
            return self::fail(422, 'Invalid match data');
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

    /** GET /public/live?status=&tournament_id= — live first, then recent results. */
    public function publicList(Request $request)
    {
        $status = $request->query('status');
        $rows = $this->matches->list([
            'tournament_id' => $request->query('tournament_id'),
            'status' => in_array($status, ['live', 'finished'], true) ? $status : null,
            'limit' => 50,
        ]);
        return self::ok(array_map(fn ($m) => array_diff_key($m, ['ownerId' => 1, 'ownerName' => 1]), $rows))->header('Cache-Control', 'no-store');
    }
}

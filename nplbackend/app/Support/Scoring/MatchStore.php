<?php

namespace App\Support\Scoring;

use Illuminate\Support\Facades\DB;

/**
 * Scored-match storage (table score_matches). Port of Run Count's MatchService:
 * the whole match state is stored as JSON with an optimistic version number;
 * list columns are always derived on the server from the state.
 * Added for NPL: tournament / fixture / team links, toss and winner columns,
 * derived scorecards and the fixture result, all written in one transaction.
 */
class MatchStore
{
    private const JSON_FLAGS = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR;

    private const LIST_COLUMNS = [
        'm.id', 'm.public_id', 'm.tournament_id', 'm.fixture_id', 'm.team_a_id', 'm.team_b_id', 'm.scorer_admin_id',
        'm.title', 'm.venue', 'm.match_date', 'm.format', 'm.status', 'm.result', 'm.winner_team_id',
        'm.toss_winner_team_id', 'm.toss_decision', 'm.summary_json', 'm.version', 'm.updated_at',
        'a.userId as scorer_name', 'ta.team_name as team_a_name', 'ta.short_name as team_a_short', 'ta.logo as team_a_logo',
        'tb.team_name as team_b_name', 'tb.short_name as team_b_short', 'tb.logo as team_b_logo',
        'f.match_no', 'f.stage', 'f.match_date as fixture_date', 't.name as tournament_name', 't.season_year',
    ];

    public static function toIso(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }
        $d = \DateTimeImmutable::createFromFormat('!Y-m-d H:i:s.v', $value)
            ?: \DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $value);
        return $d ? $d->format('Y-m-d\TH:i:s.vP') : $value;
    }

    private static function decode(?string $json): mixed
    {
        return $json === null ? null : json_decode($json, false, 512, JSON_BIGINT_AS_STRING);
    }

    private function base()
    {
        return DB::table('score_matches as m')
            ->leftJoin('admin as a', 'a.id', '=', 'm.scorer_admin_id')
            ->leftJoin('team as ta', 'ta.id', '=', 'm.team_a_id')
            ->leftJoin('team as tb', 'tb.id', '=', 'm.team_b_id')
            ->leftJoin('fixtures as f', 'f.id', '=', 'm.fixture_id')
            ->leftJoin('tournaments as t', 't.id', '=', 'm.tournament_id');
    }

    public static function listItem(object $r): array
    {
        return [
            'id' => $r->public_id,
            'dbId' => (int) $r->id,
            'tournamentId' => $r->tournament_id !== null ? (int) $r->tournament_id : null,
            'tournamentName' => $r->tournament_name,
            'season' => isset($r->season_year) ? (int) $r->season_year : null,
            'fixtureDate' => $r->fixture_date ?? null,
            'fixtureId' => $r->fixture_id !== null ? (int) $r->fixture_id : null,
            'matchNo' => $r->match_no !== null ? (int) $r->match_no : null,
            'stage' => $r->stage,
            'teamA' => $r->team_a_id ? ['id' => (int) $r->team_a_id, 'name' => $r->team_a_name, 'short' => $r->team_a_short, 'logo' => $r->team_a_logo] : null,
            'teamB' => $r->team_b_id ? ['id' => (int) $r->team_b_id, 'name' => $r->team_b_name, 'short' => $r->team_b_short, 'logo' => $r->team_b_logo] : null,
            'title' => $r->title,
            'venue' => $r->venue,
            'matchDate' => $r->match_date,
            'format' => $r->format,
            'status' => $r->status,
            'result' => $r->result,
            'winnerTeamId' => $r->winner_team_id !== null ? (int) $r->winner_team_id : null,
            'tossWinnerTeamId' => $r->toss_winner_team_id !== null ? (int) $r->toss_winner_team_id : null,
            'tossDecision' => $r->toss_decision,
            'summary' => self::decode($r->summary_json),
            'ownerId' => (int) $r->scorer_admin_id,
            'ownerName' => $r->scorer_name,
            'updatedAt' => self::toIso($r->updated_at),
            'version' => (int) $r->version,
        ];
    }

    /** Filters: tournament_id, status (live|finished), scorer (admin id), limit. */
    public function list(array $filters = []): array
    {
        $q = $this->base();
        if (!empty($filters['tournament_id'])) $q->where('m.tournament_id', (int) $filters['tournament_id']);
        if (!empty($filters['status'])) $q->where('m.status', $filters['status']);
        if (!empty($filters['scorer'])) $q->where('m.scorer_admin_id', (int) $filters['scorer']);
        $rows = $q->orderByRaw("(m.status = 'live') DESC")->orderByDesc('m.updated_at')->orderByDesc('m.id')
            ->limit(min(200, max(1, (int) ($filters['limit'] ?? 50))))
            ->get(self::LIST_COLUMNS);
        return array_map([self::class, 'listItem'], $rows->all());
    }

    /** Decoded match states by score_matches.id (used for the few live matches on the public list). */
    public function states(array $dbIds): array
    {
        if (!$dbIds) {
            return [];
        }
        return DB::table('score_matches')->whereIn('id', $dbIds)->pluck('state_json', 'id')
            ->map(fn ($j) => self::decode($j))->all();
    }

    /** Base query for the public results list (finished scored matches, with setup team names). */
    public function finishedQuery()
    {
        return $this->base()->where('m.status', 'finished')->select(array_merge(self::LIST_COLUMNS, [
            DB::raw("JSON_UNQUOTE(JSON_EXTRACT(m.state_json, '$.setup.teams[0].name')) as team0_name"),
            DB::raw("JSON_UNQUOTE(JSON_EXTRACT(m.state_json, '$.setup.teams[1].name')) as team1_name"),
            DB::raw("JSON_EXTRACT(m.state_json, '$.winner') as winner_side"),
        ]));
    }

    public function getRow(string $publicId, bool $lock = false): ?object
    {
        $q = DB::table('score_matches')->where('public_id', $publicId);
        if ($lock) $q->lockForUpdate();
        return $q->first();
    }

    /** Full record (list item + state). */
    public function getRecord(string $publicId): ?array
    {
        $r = $this->base()->where('m.public_id', $publicId)->first(array_merge(self::LIST_COLUMNS, ['m.state_json']));
        if (!$r) {
            return null;
        }
        return self::listItem($r) + ['state' => self::decode($r->state_json)];
    }

    /** Server-built scorecard (from score_innings / batting / bowling): used by the public site, which has no engine. */
    public function scorecard(int $matchId): array
    {
        $innings = DB::table('score_innings')->where('match_id', $matchId)->orderBy('innings_no')->get();
        $bat = DB::table('score_batting')->where('match_id', $matchId)->orderBy('position')
            ->get(['innings_id', 'player_id', 'name', 'runs', 'balls', 'fours', 'sixes', 'is_out', 'how_out'])->groupBy('innings_id');
        $bowl = DB::table('score_bowling')->where('match_id', $matchId)->orderBy('id')
            ->get(['innings_id', 'player_id', 'name', 'balls', 'maidens', 'runs', 'wickets', 'wides', 'noballs'])->groupBy('innings_id');
        $out = [];
        foreach ($innings as $i) {
            $b = (int) $i->legal_balls;
            $out[] = [
                'no' => (int) $i->innings_no, 'label' => $i->label, 'kind' => $i->kind, 'battingSide' => (int) $i->batting_side,
                'runs' => (int) $i->runs, 'wickets' => (int) $i->wickets, 'overs' => intdiv($b, 6) . '.' . ($b % 6),
                'runRate' => $b ? round($i->runs * 6 / $b, 2) : 0, 'target' => $i->target !== null ? (int) $i->target : null,
                'oversLimit' => $i->overs_limit !== null ? (int) $i->overs_limit : null, 'closed' => (bool) $i->closed, 'closeReason' => $i->close_reason,
                'extras' => ['wides' => (int) $i->extras_wides, 'noballs' => (int) $i->extras_noballs, 'byes' => (int) $i->extras_byes,
                    'legbyes' => (int) $i->extras_legbyes, 'penalty' => (int) $i->extras_penalty],
                'batting' => ($bat[$i->id] ?? collect())->values(),
                'bowling' => ($bowl[$i->id] ?? collect())->map(function ($r) { $r->overs = intdiv($r->balls, 6) . '.' . ($r->balls % 6); return $r; })->values(),
            ];
        }
        return $out;
    }

    private function newPublicId(): string
    {
        for ($i = 0; $i < 10; $i++) {
            $id = rtrim(strtr(base64_encode(random_bytes(6)), '+/', '-_'), '=');
            if (!DB::table('score_matches')->where('public_id', $id)->exists()) {
                return $id;
            }
        }
        throw new \RuntimeException('Could not create a match id');
    }

    /** Columns derived from the state. $teamIds = [setup.teams[0] team id, setup.teams[1] team id]. */
    private static function derive(\stdClass $state, array $summary, array $teamIds): array
    {
        $winner = $state->winner ?? null;
        $tossWinner = $state->setup->tossWinner ?? null;
        return [
            'title' => $state->setup->title,
            'venue' => $state->setup->venue,
            'match_date' => $state->setup->date,
            'format' => $state->setup->format,
            'status' => $state->phase === 'finished' ? 'finished' : 'live',
            'result' => $state->result ?? null,
            'winner_team_id' => ($winner === 0 || $winner === 1) ? ($teamIds[$winner] ?? null) : null,
            'toss_winner_team_id' => ($tossWinner === 0 || $tossWinner === 1) ? ($teamIds[$tossWinner] ?? null) : null,
            'toss_decision' => in_array($state->setup->tossDecision ?? null, ['bat', 'bowl'], true) ? $state->setup->tossDecision : null,
            'summary_json' => json_encode($summary, self::JSON_FLAGS),
            'state_json' => json_encode($state, self::JSON_FLAGS),
        ];
    }

    /** Team ids in setup order for a stored row (friendlies: [null, null]). */
    public static function teamIdsOf(object $row): array
    {
        return [$row->team_a_id !== null ? (int) $row->team_a_id : null, $row->team_b_id !== null ? (int) $row->team_b_id : null];
    }

    /**
     * Creates a match (inside a transaction). For a fixture match the fixture row must already be locked
     * by the caller; the unique key on fixture_id stops a second match for the same fixture.
     */
    public function create(int $scorerId, \stdClass $state, array $summary, ?object $fixture, array $teamIds): array
    {
        $publicId = $this->newPublicId();
        $c = self::derive($state, $summary, $teamIds);
        $id = DB::table('score_matches')->insertGetId($c + [
            'public_id' => $publicId,
            'tournament_id' => $fixture->tournament_id ?? null,
            'fixture_id' => $fixture->id ?? null,
            'team_a_id' => $teamIds[0],
            'team_b_id' => $teamIds[1],
            'scorer_admin_id' => $scorerId,
            'version' => 1,
        ]);
        ScorecardBuilder::rebuild($id, $state, $teamIds);
        if ($fixture) {
            $this->syncFixture((int) $fixture->id, $publicId, $c);
        }
        return ['id' => $publicId, 'version' => 1];
    }

    /** Optimistic update (call inside a transaction, row locked). Returns the new version or null on conflict. */
    public function update(object $row, int $version, \stdClass $state, array $summary): ?int
    {
        $teamIds = self::teamIdsOf($row);
        $c = self::derive($state, $summary, $teamIds);
        $affected = DB::table('score_matches')->where('id', $row->id)->where('version', $version)
            ->update($c + ['version' => DB::raw('version + 1'), 'updated_at' => DB::raw('CURRENT_TIMESTAMP(3)')]);
        if ($affected === 0) {
            return null;
        }
        ScorecardBuilder::rebuild((int) $row->id, $state, $teamIds);
        if ($row->fixture_id) {
            $this->syncFixture((int) $row->fixture_id, $row->public_id, $c);
        }
        return $version + 1;
    }

    /** Fixture follows the scored match: status, result and the match link. */
    private function syncFixture(int $fixtureId, string $publicId, array $c): void
    {
        $finished = $c['status'] === 'finished';
        DB::table('fixtures')->where('id', $fixtureId)->update([
            'status' => $finished ? 'completed' : 'live',
            'result_text' => $finished && $c['result'] !== null ? mb_substr($c['result'], 0, 200) : null,
            'winner_team_id' => $finished ? $c['winner_team_id'] : null,
            'runcount_match_id' => $publicId,
            'updated_at' => date('Y-m-d H:i:s'),
        ]);
    }

    /** Deletes a match; its fixture goes back to "scheduled". */
    public function remove(object $row): void
    {
        DB::table('score_matches')->where('id', $row->id)->delete();
        if ($row->fixture_id) {
            DB::table('fixtures')->where('id', $row->fixture_id)->where('runcount_match_id', $row->public_id)->update([
                'status' => 'scheduled', 'result_text' => null, 'winner_team_id' => null, 'runcount_match_id' => null,
                'updated_at' => date('Y-m-d H:i:s'),
            ]);
        }
    }
}

<?php

namespace Tests\Scoring;

use App\Support\Jwt;
use App\Support\Scoring\MatchStore;
use App\Support\Scoring\MatchValidator;
use Illuminate\Support\Facades\DB;
use Laravel\Lumen\Testing\DatabaseTransactions;
use Tests\TestCase;

/**
 * PUT /scoring/matches/{id}: auth, roles, version check (duplicate / simultaneous saves), validation and
 * the derived scorecard rows. Everything runs in a transaction that is rolled back: no data is kept.
 */
class ScoringApiTest extends TestCase
{
    use DatabaseTransactions;
    use ScoringTestHelpers;

    private const SCORER = 990001;
    private string $id;

    protected function setUp(): void
    {
        parent::setUp();
        $state = self::state([]);
        $rec = app(MatchStore::class)->create(self::SCORER, $state, MatchValidator::cleanSummary(self::summary()), null, [null, null]);
        $this->id = $rec['id'];
    }

    private static function token(int $sub, string $role): array
    {
        return ['Authorization' => 'Bearer ' . Jwt::issue($sub, $role)['token']];
    }

    private function save(array $deliveries, int $version, ?array $headers = null, array $inn = []): void
    {
        $body = ['version' => $version, 'state' => json_decode(json_encode(self::state($deliveries, $inn)), true), 'summary' => json_decode(json_encode(self::summary()), true)];
        $this->json('PUT', "/scoring/matches/{$this->id}", $body, $headers ?? self::token(self::SCORER, '3'));
    }

    /** API-08 no token: 401 */
    public function test_api08_requires_login(): void
    {
        $this->json('PUT', "/scoring/matches/{$this->id}", ['version' => 1], []);
        $this->assertResponseStatus(401);
    }

    /** API-09 another scorer (or a player / team-owner role) cannot score this match */
    public function test_api09_only_the_scorer_or_organiser(): void
    {
        $this->save([self::ball(['runs' => 1])], 1, self::token(self::SCORER + 1, '3'));
        $this->assertResponseStatus(403);
        $this->save([self::ball(['runs' => 1])], 1, self::token(self::SCORER, '2'));
        $this->assertResponseStatus(403);
        $this->assertSame(1, (int) DB::table('score_matches')->where('public_id', $this->id)->value('version'));
    }

    /** API-10 a valid save: version +1, scorecard rows rebuilt from the state */
    public function test_api10_save_rebuilds_scorecard(): void
    {
        $this->save([self::ball(['runs' => 4, 'boundary' => true]), self::ball(['extra' => 'wide', 'runs' => 2]), self::ball(['extra' => 'noball', 'runs' => 2, 'runsSource' => 'legbye'])], 1);
        $this->assertResponseOk();
        $this->assertSame(2, json_decode($this->response->getContent())->data->version);
        $m = DB::table('score_matches')->where('public_id', $this->id)->first();
        $inn = DB::table('score_innings')->where('match_id', $m->id)->first();
        $this->assertSame([10, 3, 1, 2], [(int) $inn->runs, (int) $inn->extras_wides, (int) $inn->extras_noballs, (int) $inn->extras_legbyes]);
        $bowl = DB::table('score_bowling')->where('match_id', $m->id)->first();
        $this->assertSame([1, 8], [(int) $bowl->balls, (int) $bowl->runs]); // 4 + 3 wides + 1 no-ball (leg byes not the bowler's)
        $bat = DB::table('score_batting')->where('match_id', $m->id)->where('engine_player_id', 'a0')->first();
        $this->assertSame([4, 2, 1], [(int) $bat->runs, (int) $bat->balls, (int) $bat->fours]);
    }

    /** API-11 the same save sent twice (double click / two tabs): the second gets 409 and changes nothing */
    public function test_api11_duplicate_and_simultaneous_saves(): void
    {
        $this->save([self::ball(['runs' => 1])], 1);
        $this->assertResponseOk();
        $this->save([self::ball(['runs' => 1])], 1);
        $this->assertResponseStatus(409);
        $this->assertSame('conflict', json_decode($this->response->getContent())->code);
        $this->assertSame(2, (int) DB::table('score_matches')->where('public_id', $this->id)->value('version'));
    }

    /** API-12 invalid payloads are refused with the reason, nothing stored */
    public function test_api12_invalid_payloads(): void
    {
        $cases = [
            [[self::ball(['extra' => 'wide', 'runs' => 1, 'runsSource' => 'bye'])], 'Runs off a wide are wides, not byes or leg byes.'],
            [[self::ball(['extra' => 'noball', 'wicket' => ['type' => 'bowled', 'playerOutId' => 'a0']])], 'bowled is not possible on this ball.'],
            [[self::ball(['runs' => -2, 'totalRuns' => -2])], 'Invalid total runs.'],
            [[self::ball(['bowler' => 'zz'])], 'A batter or the bowler is not in this match.'],
        ];
        foreach ($cases as [$ds, $msg]) {
            $this->save($ds, 1);
            $this->assertResponseStatus(422);
            $this->assertSame($msg, json_decode($this->response->getContent())->message);
        }
        $this->json('PUT', "/scoring/matches/{$this->id}", ['version' => 'x'], self::token(self::SCORER, '3'));
        $this->assertResponseStatus(422);
        $this->assertSame(1, (int) DB::table('score_matches')->where('public_id', $this->id)->value('version'));
    }

    /** API-13 unknown match id: 404 */
    public function test_api13_unknown_match(): void
    {
        $this->json('PUT', '/scoring/matches/NOPE0000', ['version' => 1, 'state' => json_decode(json_encode(self::state([])), true), 'summary' => json_decode(json_encode(self::summary()), true)], self::token(self::SCORER, '3'));
        $this->assertResponseStatus(404);
    }

    /** API-14 an organiser (role 1) may correct any match; undo = saving the earlier state again */
    public function test_api14_organiser_correction_and_undo(): void
    {
        $this->save([self::ball(['runs' => 6, 'boundary' => true])], 1);
        $this->assertResponseOk();
        $this->save([], 2, self::token(1, '1'));
        $this->assertResponseOk();
        $m = DB::table('score_matches')->where('public_id', $this->id)->first();
        $this->assertSame(0, (int) DB::table('score_innings')->where('match_id', $m->id)->value('runs'));
        $this->assertSame(0, (int) DB::table('score_batting')->where('match_id', $m->id)->sum('runs'));
    }

    /** API-15 public endpoints never show stale data after an undo */
    public function test_api15_public_view_follows_undo(): void
    {
        $this->save([self::ball(['runs' => 4, 'boundary' => true])], 1);
        $this->get("/public/live/{$this->id}");
        $this->assertResponseOk();
        $this->assertSame(4, json_decode($this->response->getContent())->data->live->runs);
        $this->save([], 2);
        $this->get("/public/live/{$this->id}");
        $this->assertSame(0, json_decode($this->response->getContent())->data->live->runs);
    }
}

<?php

namespace Tests\Auction;

use App\Support\Jwt;
use Illuminate\Support\Facades\DB;
use Laravel\Lumen\Testing\DatabaseTransactions;
use Tests\TestCase;

/**
 * Auction audience display: POST /auction/live, GET /public/auction/live and the SOLD / UNSOLD / undo hooks.
 * A test team and test player are created inside a transaction that is rolled back: nothing is kept,
 * and the live display row goes back to what it was.
 */
class AuctionLiveTest extends TestCase
{
    use DatabaseTransactions;

    private const ADMIN = 990077;
    private int $player;
    private int $team;
    private int $team2;

    protected function setUp(): void
    {
        parent::setUp();
        $now = date('Y-m-d H:i:s');
        // A season without player categories and nobody on the block (the pool rules have their own tests).
        DB::table('auction_categories')->update(['deleted_at' => $now]);
        DB::table('auction_live')->where('id', 1)->update(['phase' => 'idle', 'player_id' => null, 'bid' => null, 'team_id' => null]);
        $this->team = DB::table('team')->insertGetId(['team_name' => 'QA Lions', 'short_name' => 'QAL', 'amount' => 1000, 'logo' => 'qa-lions.png', 'status' => 1, 'created_at' => $now]);
        $this->team2 = DB::table('team')->insertGetId(['team_name' => 'QA Tigers', 'short_name' => 'QAT', 'amount' => 1000, 'logo' => null, 'status' => 1, 'created_at' => $now]);
        $this->player = DB::table('player_registration')->insertGetId([
            'registration_no' => 'QA-0001', 'season_year' => (int) DB::table('settings')->where('key', 'season_year')->value('value'), 'name' => 'QA Test Player', 'mobile_no' => '9999900000', 'email' => 'qa.private@example.com',
            'address' => 'Secret street 1', 'age' => 24, 'dob' => '2002-01-01', 'photo' => 'qa.jpg', 'base_price' => 50, 'occupied_price' => 0, 'status' => 1,
            'team' => 0, 'type_of_player' => 'All-rounder', 'category' => 'A', 'batting_style' => 'Right-hand bat', 'bowling_style' => 'Right-arm medium',
            'previous_team' => 'Old Club XI', 'previous_tournament' => 'NPL 2025', 'prev_matches' => 9, 'prev_runs' => 312, 'prev_wickets' => 11,
            'password_hash' => 'x', 'created_at' => $now,
        ]);
    }

    private static function as(string $role, int $sub = self::ADMIN): array
    {
        return ['Authorization' => 'Bearer ' . Jwt::issue($sub, $role)['token']];
    }

    private function live(): array
    {
        $this->json('GET', '/public/auction/live');
        $this->assertResponseOk();
        return json_decode($this->response->getContent(), true)['data'];
    }

    private function setLive(array $body, string $role = '1'): array
    {
        $this->json('POST', '/auction/live', $body, self::as($role));
        return json_decode($this->response->getContent(), true) ?? [];
    }

    /** AU-01 the update needs an organiser / auction manager; viewers, team owners and scorers are refused */
    public function test_au01_roles(): void
    {
        $this->json('POST', '/auction/live', ['phase' => 'idle']);
        $this->assertResponseStatus(401);
        foreach (['0', '2', '3', '5'] as $role) {
            $this->setLive(['phase' => 'idle'], $role);
            $this->assertResponseStatus(403);
        }
        $this->setLive(['phase' => 'idle'], '4');
        $this->assertResponseOk();
    }

    /** AU-02 player on the block, first bid, raise, team change: each change bumps the version */
    public function test_au02_bidding_states(): void
    {
        $v0 = $this->live()['version'];
        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player, 'bid' => null, 'team_id' => null]);
        $s = $this->live();
        $this->assertSame([$v0 + 1, 'bidding', 50, null], [$s['version'], $s['phase'], $s['bid'], $s['team']]);
        $this->assertSame(['QA-0001', 'QA Test Player', 24, 'All-rounder', 'Old Club XI', 312, 11, 50, false],
            [$s['player']['registrationNo'], $s['player']['name'], $s['player']['age'], $s['player']['role'], $s['player']['previousTeam'],
             $s['player']['prevRuns'], $s['player']['prevWickets'], $s['player']['basePrice'], $s['player']['reauction']]);

        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player, 'bid' => 150, 'team_id' => $this->team]);
        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player, 'bid' => 250, 'team_id' => $this->team2]);
        $s = $this->live();
        $this->assertSame([$v0 + 3, 250, 'QA Tigers'], [$s['version'], $s['bid'], $s['team']['name']]);
        // correction down
        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player, 'bid' => 200, 'team_id' => $this->team]);
        $s = $this->live();
        $this->assertSame([200, 'QA Lions', 'qa-lions.png'], [$s['bid'], $s['team']['name'], $s['team']['logo']]);
    }

    /** AU-03 the public payload never contains private player data */
    public function test_au03_no_private_data(): void
    {
        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player, 'bid' => 100, 'team_id' => $this->team]);
        $this->live();
        $raw = $this->response->getContent();
        foreach (['9999900000', 'qa.private@example.com', 'Secret street', '2002-01-01', 'password', 'mobile', 'email', 'address', 'dob'] as $secret) {
            $this->assertStringNotContainsString($secret, $raw);
        }
    }

    /** AU-04 bad updates are refused: SOLD / UNSOLD from the client, unknown player / team, bad bid */
    public function test_au04_validation(): void
    {
        $this->setLive(['phase' => 'sold', 'player_id' => $this->player]);
        $this->assertResponseStatus(422);
        $this->setLive(['phase' => 'bidding', 'player_id' => 99999999]);
        $this->assertResponseStatus(404);
        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player, 'team_id' => 99999999]);
        $this->assertResponseStatus(404);
        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player, 'bid' => -5]);
        $this->assertResponseStatus(422);
        DB::table('player_registration')->where('id', $this->player)->update(['status' => 0]);
        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player]);
        $this->assertResponseStatus(404);
    }

    /** AU-05 a recorded sale switches the display to SOLD (buyer, final price); a late bid update cannot undo it */
    public function test_au05_sold(): void
    {
        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player, 'bid' => 300, 'team_id' => $this->team]);
        $this->json('POST', '/updateBiding', ['player_id' => $this->player, 'team_id' => $this->team, 'bid_amount' => 300], self::as('1'));
        $this->assertResponseOk();
        $s = $this->live();
        $this->assertSame(['sold', 300, 'QA Lions', 'QA Test Player'], [$s['phase'], $s['bid'], $s['team']['name'], $s['player']['name']]);
        // purse and player row as before this feature
        $this->assertSame(700, (int) DB::table('team')->where('id', $this->team)->value('amount'));

        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player, 'bid' => 350, 'team_id' => $this->team]);
        $this->assertResponseStatus(409);
        $this->assertSame('sold', $this->live()['phase']);
    }

    /** AU-06 unsold shows UNSOLD; putting the same player up again is shown as a re-auction */
    public function test_au06_unsold_and_reauction(): void
    {
        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player]);
        $this->json('POST', '/markUnsold', ['player_id' => $this->player], self::as('4'));
        $this->assertResponseOk();
        $s = $this->live();
        $this->assertSame(['unsold', null, null, 50], [$s['phase'], $s['bid'], $s['team'], $s['player']['basePrice']]);

        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player]);
        $s = $this->live();
        $this->assertSame(['bidding', true], [$s['phase'], $s['player']['reauction']]);
    }

    /** AU-07 undoing the sale on screen returns to the waiting screen; undoing another sale changes nothing */
    public function test_au07_undo(): void
    {
        $this->json('POST', '/updateBiding', ['player_id' => $this->player, 'team_id' => $this->team, 'bid_amount' => 200], self::as('1'));
        $this->assertSame('sold', $this->live()['phase']);
        $this->json('POST', '/undoSale', ['player_id' => $this->player], self::as('1'));
        $this->assertResponseOk();
        $s = $this->live();
        $this->assertSame(['idle', null, null], [$s['phase'], $s['player'], $s['team']]);
        $this->assertSame(1000, (int) DB::table('team')->where('id', $this->team)->value('amount'));

        // Another sale undone while a different player is on the block: the block stays.
        $this->json('POST', '/updateBiding', ['player_id' => $this->player, 'team_id' => $this->team, 'bid_amount' => 200], self::as('1'));
        $other = DB::table('player_registration')->insertGetId(['registration_no' => 'QA-0002', 'season_year' => (int) DB::table('settings')->where('key', 'season_year')->value('value'), 'name' => 'QA Two', 'base_price' => 50,
            'occupied_price' => 0, 'status' => 1, 'team' => 0, 'password_hash' => 'x', 'created_at' => date('Y-m-d H:i:s')]);
        $this->setLive(['phase' => 'bidding', 'player_id' => $other]);
        $this->json('POST', '/undoSale', ['player_id' => $this->player], self::as('1'));
        $s = $this->live();
        $this->assertSame(['bidding', 'QA Two'], [$s['phase'], $s['player']['name']]);
    }

    /** AU-08 pause / resume keeps what is on screen (also a SOLD result) */
    public function test_au08_pause_keeps_result(): void
    {
        $this->json('POST', '/updateBiding', ['player_id' => $this->player, 'team_id' => $this->team, 'bid_amount' => 200], self::as('1'));
        $this->setLive(['pause_only' => true, 'paused' => true]);
        $s = $this->live();
        $this->assertSame(['sold', true, 200], [$s['phase'], $s['paused'], $s['bid']]);
        $this->setLive(['pause_only' => true, 'paused' => false]);
        $this->assertFalse($this->live()['paused']);
    }

    /** AU-09 waiting screen totals match the player table; skip returns to the waiting screen */
    public function test_au09_totals_and_idle(): void
    {
        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player]);
        $this->setLive(['phase' => 'idle']);
        $s = $this->live();
        $q = fn () => DB::table('player_registration')->where('status', 1);
        $this->assertSame('idle', $s['phase']);
        $this->assertNull($s['player']);
        $this->assertSame([
            'registered' => $q()->count(),
            'sold' => $q()->where('auction_status', 'sold')->count(),
            'unsold' => $q()->where('auction_status', 'unsold')->count(),
            'remaining' => $q()->where(fn ($w) => $w->whereNull('auction_status')->orWhereNotIn('auction_status', ['sold', 'unsold']))->count(),
        ], $s['totals']);
    }

    /** AU-10 auction session: start, finish (clears the block and pause), reopen; putting a player up reopens it; validation and roles */
    public function test_au10_session(): void
    {
        $this->setLive(['session' => 'not_started']);
        $this->assertSame('not_started', $this->live()['session']);
        $this->setLive(['session' => 'live']);
        $this->assertSame(['live', 'idle'], [$this->live()['session'], $this->live()['phase']]);

        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player, 'bid' => 100, 'team_id' => $this->team, 'paused' => true]);
        $v = $this->live()['version'];
        $this->setLive(['session' => 'completed']);
        $s = $this->live();
        $this->assertSame(['completed', 'idle', false, null, null], [$s['session'], $s['phase'], $s['paused'], $s['player'], $s['team']]);
        $this->assertGreaterThan($v, $s['version']);

        $this->setLive(['phase' => 'bidding', 'player_id' => $this->player]);
        $this->assertSame('live', $this->live()['session']);

        $this->setLive(['session' => 'finished']);
        $this->assertResponseStatus(422);
        $this->setLive(['session' => 'completed'], '2');
        $this->assertResponseStatus(403);
        $this->assertSame('live', $this->live()['session']);
    }
}

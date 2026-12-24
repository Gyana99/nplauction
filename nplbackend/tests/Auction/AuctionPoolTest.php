<?php

namespace Tests\Auction;

use App\Support\Jwt;
use App\Support\Settings;
use Illuminate\Support\Facades\DB;
use Laravel\Lumen\Testing\DatabaseTransactions;
use Tests\TestCase;

/**
 * Player categories, categorisation, the auction pool and putting players up from it.
 * Runs in a transaction that is rolled back: nothing is kept.
 */
class AuctionPoolTest extends TestCase
{
    use DatabaseTransactions;

    private const BIG = 2099; // a season of its own, so real players never mix in
    private int $team;
    private int $n = 0;

    protected function setUp(): void
    {
        parent::setUp();
        Settings::set('season_year', (string) self::BIG);
        Settings::set('squad_max', '2');
        DB::table('auction_live')->where('id', 1)->update(['phase' => 'idle', 'player_id' => null, 'bid' => null, 'team_id' => null, 'paused' => 0, 'session' => 'live']);
        $this->team = DB::table('team')->insertGetId(['team_name' => 'QA Lions', 'short_name' => 'QAL', 'amount' => 1000, 'status' => 1]);
    }

    protected function tearDown(): void
    {
        parent::tearDown();
        // The settings cache is static: do not leave the test season in it.
        (new \ReflectionProperty(Settings::class, 'cache'))->setValue(null, null);
    }

    private function player(array $extra = []): int
    {
        $i = ++$this->n;
        return DB::table('player_registration')->insertGetId($extra + ['registration_no' => "QP-$i", 'season_year' => self::BIG, 'name' => "QA Player $i", 'mobile_no' => '9999900000',
            'age' => 22, 'base_price' => 50, 'occupied_price' => 0, 'status' => 1, 'team' => 0, 'type_of_player' => 'Batsman', 'previous_team' => 'Old XI', 'prev_runs' => 100,
            'prev_wickets' => 3, 'password_hash' => 'x', 'created_at' => date('Y-m-d H:i:s')]);
    }

    private function req(string $method, string $url, array $body = [], int $expect = 200, string $role = '1'): array
    {
        $this->json($method, $url, $body, ['Authorization' => 'Bearer ' . Jwt::issue(990077, $role)['token']]);
        $this->assertSame($expect, $this->response->getStatusCode(), $url . ' → ' . substr($this->response->getContent(), 0, 300));
        return json_decode($this->response->getContent(), true) ?? [];
    }

    private function category(string $name, int $price = 200, array $extra = []): int
    {
        $d = $this->req('POST', '/auction-categories/save', $extra + ['name' => $name, 'color' => '#ff8800', 'default_base_price' => $price]);
        return array_values(array_filter($d['data'], fn ($c) => $c['name'] === $name))[0]['id'];
    }

    private function assign(array $ids, int $cat, int $expect = 200, array $extra = []): array
    {
        return $this->req('POST', '/auction-pool/assign', ['player_ids' => $ids, 'category_id' => $cat] + $extra, $expect);
    }

    private function selector(?int $cat = null, string $list = 'available'): array
    {
        return $this->req('GET', "/auction-pool/selector?list=$list" . ($cat ? "&category_id=$cat" : ''))['data'];
    }

    private function counts(int $cat): array
    {
        return array_column($this->selector()['categories'], 'counts', 'id')[$cat];
    }

    private function start(int $id, int $expect = 200, array $extra = []): array
    {
        return $this->req('POST', '/auction-pool/start', ['player_id' => $id] + $extra, $expect);
    }

    private function sell(int $id, int $bid, int $expect = 200): void
    {
        $this->req('POST', '/updateBiding', ['player_id' => $id, 'team_id' => $this->team, 'bid_amount' => $bid], $expect);
    }

    private function live(): array
    {
        $this->json('GET', '/public/auction/live');
        return json_decode($this->response->getContent(), true)['data'];
    }

    private function price(int $id): int
    {
        return (int) DB::table('player_registration')->where('id', $id)->value('base_price');
    }

    /** POOL-01 only organisers and auction managers; public visitors get nothing */
    public function test_pool01_roles(): void
    {
        $get = ['/auction-categories', '/auction-pool/players', '/auction-pool/selector', '/auction-pool/players/1/history'];
        $post = ['/auction-categories/save', '/auction-categories/status', '/auction-categories/reorder', '/auction-categories/delete', '/auction-pool/assign',
            '/auction-pool/unassign', '/auction-pool/base-price', '/auction-pool/eligibility', '/auction-pool/include', '/auction-pool/start'];
        foreach ([['GET', $get], ['POST', $post]] as [$m, $urls]) foreach ($urls as $u) {
            $this->json($m, $u);
            $this->assertResponseStatus(401);
            foreach (['0', '2', '3', '5', 'player'] as $role) $this->req($m, $u, [], 403, $role);
        }
        $this->req('GET', '/auction-pool/selector', [], 200, '4');
    }

    /** POOL-02 create, validate, edit, reorder, deactivate and delete categories */
    public function test_pool02_categories(): void
    {
        $a = $this->category('Icon Players', 500, ['description' => 'Stars']);
        $b = $this->category('Category A');
        $c = $this->category('Category B');
        $this->req('POST', '/auction-categories/save', ['name' => 'icon players', 'color' => '#ffffff', 'default_base_price' => 1], 422);
        $this->req('POST', '/auction-categories/save', ['name' => '', 'color' => '#ffffff', 'default_base_price' => 1], 422);
        $this->req('POST', '/auction-categories/save', ['name' => 'X', 'color' => 'red', 'default_base_price' => 1], 422);
        $this->req('POST', '/auction-categories/save', ['name' => 'X', 'color' => '#ffffff', 'default_base_price' => 0], 422);

        $list = $this->req('POST', '/auction-categories/reorder', ['ids' => [$c, $a, $b]])['data'];
        $this->assertSame(['Category B', 'Icon Players', 'Category A'], array_column($list, 'name'));
        $this->req('POST', '/auction-categories/reorder', ['ids' => [$c, $a]], 409);

        $this->req('POST', '/auction-categories/save', ['id' => $a, 'name' => 'Icons', 'color' => '#00FF00', 'default_base_price' => 600, 'is_active' => true]);
        $row = DB::table('auction_categories')->find($a);
        $this->assertSame(['Icons', '#00ff00', 600, 2], [$row->name, $row->color, (int) $row->default_base_price, (int) $row->display_order]);

        $p = $this->player();
        $this->assign([$p], $b);
        $this->req('POST', '/auction-categories/status', ['id' => $b, 'is_active' => false]);
        $this->assertNotContains('Category A', array_column($this->selector()['categories'], 'name'));
        $this->start($p, 409);

        $list = $this->req('POST', '/auction-categories/delete', ['id' => $b])['data'];
        $this->assertCount(2, $list);
        $this->assertSame(0, DB::table('player_auction_categories')->where('player_id', $p)->count());
        $this->assertNotNull(DB::table('auction_categories')->find($b)->deleted_at);
        $this->category('Category A'); // the name is free again
    }

    /** POOL-03 single and bulk assignment, default and overridden price, change, remove; one category per player */
    public function test_pool03_assignment(): void
    {
        $a = $this->category('A', 300);
        $b = $this->category('B', 100);
        [$p1, $p2, $p3] = [$this->player(), $this->player(), $this->player()];
        $this->assign([$p1], $a);
        $this->assign([$p2, $p3], $a, 200, ['base_price' => 350]);
        $this->assertSame([300, 350, 350], [$this->price($p1), $this->price($p2), $this->price($p3)]);
        $this->assign([$p1], $b);
        $this->assertSame(1, DB::table('player_auction_categories')->where('player_id', $p1)->count());
        $this->assertSame(100, $this->price($p1));

        $this->req('POST', '/auction-pool/base-price', ['player_ids' => [$p1, $p2], 'base_price' => 120]);
        $this->assertSame([120, 120, 350], [$this->price($p1), $this->price($p2), $this->price($p3)]);
        $this->req('POST', '/auction-pool/base-price', ['player_ids' => [$p1], 'base_price' => -1], 422);

        $rows = array_column($this->req('POST', '/auction-pool/unassign', ['player_ids' => [$p1]])['data'], null, 'id');
        $this->assertSame([null, 'No category'], [$rows[$p1]['category_id'], $rows[$p1]['blocked']]);
        $this->assertSame(['A', 'available', null, 'Old XI', 100, 3], [$rows[$p2]['category_name'], $rows[$p2]['state'], $rows[$p2]['blocked'], $rows[$p2]['previous_team'], $rows[$p2]['prev_runs'], $rows[$p2]['prev_wickets']]);
        $this->assertStringNotContainsString('9999900000', $this->response->getContent());
        $this->assertTrue(DB::table('auction_audit_log')->where('player_id', $p1)->where('action', 'player_assigned')->count() === 2);
    }

    /** POOL-04 pending, sold, ineligible and other-season players cannot be categorised; a bulk change is all or nothing */
    public function test_pool04_who_can_be_assigned(): void
    {
        $a = $this->category('A');
        $ok = $this->player();
        foreach ([['status' => 0], ['status' => 2], ['season_year' => 2098]] as $extra) $this->assign([$ok, $this->player($extra)], $a, 422);
        $this->assign([$ok, $this->player(['auction_status' => 'sold', 'occupied_price' => 90])], $a, 409);
        $bad = $this->player();
        $this->req('POST', '/auction-pool/eligibility', ['player_ids' => [$bad], 'is_eligible' => false]);
        $this->assign([$ok, $bad], $a, 409);
        $this->assertSame(0, DB::table('player_auction_categories')->where('category_id', $a)->count());
        $this->assign([], $a, 422);
        $this->assign([$ok], 99999999, 422);
    }

    /** POOL-05 pool: only categorised, eligible, included players; counts per category */
    public function test_pool05_pool_and_counts(): void
    {
        $a = $this->category('A');
        $b = $this->category('B');
        $p = array_map(fn () => $this->player(), range(1, 5));
        $this->assign([$p[0], $p[1], $p[2]], $a);
        $this->assign([$p[3]], $b); // $p[4] stays uncategorised
        $this->req('POST', '/auction-pool/include', ['player_ids' => [$p[1]], 'is_enabled' => false]);
        $this->req('POST', '/auction-pool/eligibility', ['player_ids' => [$p[2]], 'is_eligible' => false]);

        $this->assertSame([$p[0]], array_column($this->selector($a)['players'], 'id'));
        $this->assertSame([$p[3]], array_column($this->selector($b)['players'], 'id'));
        $this->assertSame(['assigned' => 3, 'total' => 1, 'available' => 1, 'live' => 0, 'sold' => 0, 'unsold' => 0, 'remaining' => 1, 'excluded' => 2], $this->counts($a));
        foreach ([$p[1], $p[2], $p[4]] as $id) $this->start($id, 409);

        $this->req('POST', '/auction-pool/include', ['player_ids' => [$p[1]], 'is_enabled' => true]);
        $this->assertSame(2, $this->counts($a)['available']);
    }

    /** POOL-06 starting a player: base price, category on the public feed, one player at a time, no other way in */
    public function test_pool06_start(): void
    {
        $a = $this->category('Gold', 250);
        [$p1, $p2, $loose] = [$this->player(), $this->player(), $this->player()];
        $this->assign([$p1, $p2], $a);
        // Not through the old endpoint once categories exist
        $this->req('POST', '/auction/live', ['phase' => 'bidding', 'player_id' => $loose], 409);

        $this->start($p1);
        $s = $this->live();
        $this->assertSame(['bidding', 'live', 250, null, $p1, ['name' => 'Gold', 'color' => '#ff8800']],
            [$s['phase'], $s['session'], $s['bid'], $s['team'], $s['player']['id'], $s['player']['auctionCategory']]);
        $this->assertSame([1, 1, 2], [$this->counts($a)['live'], $this->counts($a)['available'], $this->counts($a)['remaining']]);
        $this->assertNotContains($p1, array_column($this->selector($a)['players'], 'id'));

        $this->start($p1, 409); // duplicate
        $this->start($p2, 409); // another player (another admin)
        $this->req('POST', '/auction/live', ['phase' => 'bidding', 'player_id' => $p2], 409);
        $this->sell($p2, 300, 409);
        $this->req('POST', '/markUnsold', ['player_id' => $p2], 409);
        foreach (['unassign' => [], 'base-price' => ['base_price' => 9], 'include' => ['is_enabled' => false], 'eligibility' => ['is_eligible' => false]] as $u => $b) {
            $this->req('POST', "/auction-pool/$u", ['player_ids' => [$p1]] + $b, 409);
        }
        $this->req('POST', '/auction-categories/status', ['id' => $a, 'is_active' => false], 409);
        $this->req('POST', '/auction-categories/delete', ['id' => $a], 409);
        $this->assertSame($p1, $this->live()['player']['id']);

        // Bids go through the existing endpoint
        $this->req('POST', '/auction/live', ['phase' => 'bidding', 'player_id' => $p1, 'bid' => 350, 'team_id' => $this->team]);
        $this->assertSame([350, 'QA Lions'], [$this->live()['bid'], $this->live()['team']['name']]);

        // Cancel: back in the pool, kept in the log; a late bid cannot bring the player back
        $this->req('POST', '/auction/live', ['phase' => 'idle']);
        $this->assertSame(2, $this->counts($a)['available']);
        $log = DB::table('auction_audit_log')->where('action', 'auction_cancelled')->where('player_id', $p1)->first();
        $this->assertSame(['bid' => 350, 'team_id' => $this->team], json_decode($log->details, true));
        $this->req('POST', '/auction/live', ['phase' => 'bidding', 'player_id' => $p1, 'bid' => 450], 409);
        $this->sell($p1, 450, 409);
    }

    /** POOL-07 SOLD: purse, squad limit, counts; a sold player can never be put up again; undo brings them back */
    public function test_pool07_sold(): void
    {
        $a = $this->category('A', 100);
        $p = array_map(fn () => $this->player(), range(1, 3));
        $this->assign($p, $a);
        $this->start($p[0]);
        $this->sell($p[0], 50, 422);   // below the base price
        $this->sell($p[0], 5000, 422); // more than the purse
        $this->sell($p[0], 400);
        $this->sell($p[0], 400, 409);
        $this->assertSame(600, (int) DB::table('team')->where('id', $this->team)->value('amount'));
        $c = $this->counts($a);
        $this->assertSame([3, 1, 2, 2], [$c['total'], $c['sold'], $c['available'], $c['remaining']]);
        $this->assertSame('sold', $this->live()['phase']);
        $this->start($p[0], 409);
        $h = DB::table('bid_history')->where('player_id', $p[0])->first();
        $this->assertSame(['sold', 400, 100, $a], [$h->action, (int) $h->amount, (int) $h->base_price, (int) $h->category_id]);
        $this->req('POST', '/auction-categories/delete', ['id' => $a], 409); // part of the history now

        $this->start($p[1]); $this->sell($p[1], 100);
        $this->start($p[2]); $this->sell($p[2], 100, 422); // squad full (2)
        $this->req('POST', '/markUnsold', ['player_id' => $p[2]]);
        $this->assertSame(0, $this->counts($a)['remaining']);

        $this->req('POST', '/undoSale', ['player_id' => $p[0]]);
        $this->assertSame([1, 1], [$this->counts($a)['available'], $this->counts($a)['sold']]);
        $this->start($p[0]);
    }

    /** POOL-08 UNSOLD list by original category, re-auction with a new base price, history kept */
    public function test_pool08_reauction(): void
    {
        $a = $this->category('A', 100);
        $b = $this->category('B', 100);
        [$p1, $p2, $p3] = [$this->player(), $this->player(), $this->player()];
        $this->assign([$p1, $p3], $a);
        $this->assign([$p2], $b);
        foreach ([$p1, $p2] as $id) { $this->start($id); $this->req('POST', '/markUnsold', ['player_id' => $id]); }

        $this->assertSame([$p1, $p2], array_column($this->selector(null, 'unsold')['players'], 'id'));
        $this->assertSame([$p1], array_column($this->selector($a, 'unsold')['players'], 'id'));
        $this->assertSame([$p3], array_column($this->selector($a)['players'], 'id'));
        $this->start($p3, 422, ['base_price' => 10]); // price change is for re-auction only

        $this->start($p1, 200, ['base_price' => 60]);
        $s = $this->live();
        $this->assertSame([60, 60, true, 'A'], [$s['bid'], $s['player']['basePrice'], $s['player']['reauction'], $s['player']['auctionCategory']['name']]);
        $this->sell($p1, 60);
        $this->start($p1, 409);
        $h = $this->req('GET', "/auction-pool/players/$p1/history")['data'];
        $this->assertSame([['sold', 60], ['unsold', 100]], array_map(fn ($r) => [$r['action'], $r['base_price']], $h['attempts']));
        $this->assertSame(['reauction_started', ['attempt' => 2, 'base_price' => 60, 'previous_base_price' => 100]], [$h['changes'][0]['action'], $h['changes'][0]['details']]);
    }

    /** POOL-09 seasons are separate: last season's categories and players are not in this season's pool */
    public function test_pool09_seasons(): void
    {
        $a = $this->category('A');
        $p = $this->player();
        $this->assign([$p], $a);
        Settings::set('season_year', '2100');
        $d = $this->selector($a);
        $this->assertSame([false, [], []], [$d['in_use'], $d['categories'], $d['players']]);
        $this->assertSame([], $this->req('GET', '/auction-pool/players')['data']);
        $this->start($p, 404);
        $this->category('A'); // same name in the new season
        Settings::set('season_year', (string) self::BIG);
        $this->assertSame([$p], array_column($this->selector($a)['players'], 'id'));
    }

    /** POOL-10 without categories the auction works from the full list, still one player at a time */
    public function test_pool10_without_categories(): void
    {
        [$p1, $p2] = [$this->player(), $this->player()];
        $this->assertFalse($this->selector()['in_use']);
        $this->req('POST', '/auction/live', ['phase' => 'bidding', 'player_id' => $p1]);
        $this->req('POST', '/auction/live', ['phase' => 'bidding', 'player_id' => $p2], 409);
        $this->req('POST', '/markUnsold', ['player_id' => $p1]);
        $this->req('POST', '/auction/live', ['phase' => 'bidding', 'player_id' => $p2]);
        $this->sell($p2, 80);
        $this->assertNull($this->live()['player']['auctionCategory']);
    }

    /** POOL-12 by hand: a player without a category or left out can be put up and sold; sold, not eligible, pending or a second player cannot */
    public function test_pool12_manual(): void
    {
        $a = $this->category('A');
        [$loose, $out, $bad, $pending] = [$this->player(), $this->player(), $this->player(), $this->player(['status' => 0])];
        $this->assign([$out], $a);
        $this->req('POST', '/auction-pool/include', ['player_ids' => [$out], 'is_enabled' => false]);
        $this->req('POST', '/auction-pool/eligibility', ['player_ids' => [$bad], 'is_eligible' => false]);
        $this->start($loose, 409);
        $this->start($bad, 409, ['manual' => true]);
        $this->start($pending, 404, ['manual' => true]);

        $this->start($loose, 200, ['manual' => true]);
        $s = $this->live();
        $this->assertSame([$loose, 50, null], [$s['player']['id'], $s['bid'], $s['player']['auctionCategory']]);
        $this->start($out, 409, ['manual' => true]);
        $this->req('POST', '/auction/live', ['phase' => 'bidding', 'player_id' => $loose, 'bid' => 150, 'team_id' => $this->team]);
        $this->sell($loose, 150);
        $this->start($loose, 409, ['manual' => true]);
        $this->start($out, 200, ['manual' => true]);
        $this->assertStringContainsString('"manual":true', DB::table('auction_audit_log')->where('player_id', $loose)->where('action', 'auction_started')->value('details'));
    }

    /** POOL-11 deleting a player removes them from the pool; rejecting them too */
    public function test_pool11_player_removed(): void
    {
        $a = $this->category('A');
        [$p1, $p2] = [$this->player(), $this->player()];
        $this->assign([$p1, $p2], $a);
        $this->req('POST', '/deletePlyer', ['id' => $p1]);
        $this->req('POST', '/reject', ['id' => $p2]);
        $this->assertSame([0, []], [$this->counts($a)['total'], $this->selector($a)['players']]);
    }
}

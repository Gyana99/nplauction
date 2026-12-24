<?php

namespace Tests\Presentation;

use App\Support\ImageStore;
use App\Support\Jwt;
use App\Support\SvgSanitizer;
use Illuminate\Support\Facades\DB;
use Laravel\Lumen\Testing\DatabaseTransactions;
use Tests\TestCase;

/**
 * Branding, organisers, team owner details and the auction presentation.
 * Every test runs in a transaction that is rolled back, and uploaded files are removed again.
 */
class PresentationTest extends TestCase
{
    use DatabaseTransactions;

    private const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    private array $before = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->before = $this->files();
        // Start from a known state: 9 organisers, 6 teams, default settings, first slide.
        DB::table('organisers')->delete();
        DB::table('team')->update(['show_in_presentation' => 0]);
        DB::table('auction_presentation_settings')->delete();
        DB::table('branding_settings')->where('id', 1)->update(['brand_name' => null, 'tagline' => null, 'logo' => null, 'favicon' => null]);
        for ($i = 1; $i <= 9; $i++) DB::table('organisers')->insert(['name' => "QA Org $i", 'designation' => 'Secretary', 'phone' => '9999900000', 'display_order' => $i]);
        for ($i = 1; $i <= 6; $i++) $this->team("QA Team $i", $i);
        DB::table('auction_presentation_state')->where('id', 1)->update(['slide_key' => 'welcome', 'paused' => 0]);
    }

    protected function tearDown(): void
    {
        foreach (array_diff($this->files(), $this->before) as $f) unlink($f);
        parent::tearDown();
    }

    private function files(): array
    {
        return glob(storage_path('uploads') . '/*/*') ?: [];
    }

    private function team(string $name, int $order, array $extra = []): int
    {
        return DB::table('team')->insertGetId($extra + ['team_name' => $name, 'short_name' => "q$order", 'woner_name' => "Owner $order", 'amount' => 4321, 'status' => 1, 'display_order' => $order]);
    }

    private function call_(string $method, string $url, array $body = [], ?string $role = '1'): array
    {
        $this->json($method, $url, $body, $role === null ? [] : ['Authorization' => 'Bearer ' . Jwt::issue(990077, $role)['token']]);
        return json_decode($this->response->getContent(), true) ?? [];
    }

    private function state(): array
    {
        $d = $this->call_('GET', '/public/presentation', [], null);
        $this->assertResponseOk();
        return $d['data'];
    }

    private function control(string $action, ?string $slide = null): string
    {
        $d = $this->call_('POST', '/presentation/control', ['action' => $action, 'slide' => $slide]);
        $this->assertResponseOk();
        return $d['data']['slide'];
    }

    private function set(array $settings): array
    {
        $d = $this->call_('POST', '/presentation/settings', $settings);
        $this->assertResponseOk();
        return $d['data'];
    }

    private static function keys(array $s): array
    {
        return array_column($s['slides'], 'key');
    }

    /** PR-01 slide list: four teams per slide, organisers split evenly, live last */
    public function test_pr01_slides(): void
    {
        $s = $this->state();
        $this->assertSame(['welcome', 'organisers-1', 'organisers-2', 'teams-1', 'teams-2', 'announcement', 'live'], self::keys($s));
        $this->assertSame([5, 4], [count($s['slides'][1]['ids']), count($s['slides'][2]['ids'])]);
        $this->assertSame([4, 2], [count($s['slides'][3]['ids']), count($s['slides'][4]['ids'])]);
        $this->assertSame('QA Team 1', $s['teams'][0]['name']);
    }

    /** PR-02 next / previous / first / live / goto, with the ends respected */
    public function test_pr02_navigation(): void
    {
        $this->assertSame('welcome', $this->control('prev'));
        foreach (['organisers-1', 'organisers-2', 'teams-1', 'teams-2', 'announcement', 'live', 'live'] as $k) $this->assertSame($k, $this->control('next'));
        $this->assertSame('announcement', $this->control('prev'));
        $this->assertSame('welcome', $this->control('first'));
        $this->assertSame('teams-2', $this->control('goto', 'teams-2'));
        $this->assertSame('teams-2', $this->state()['slide'], 'kept after a refresh');
        $this->assertSame('live', $this->control('live'));
        $this->call_('POST', '/presentation/control', ['action' => 'goto', 'slide' => 'teams-9']);
        $this->assertResponseStatus(422);
        $this->call_('POST', '/presentation/control', ['action' => 'explode']);
        $this->assertResponseStatus(422);
    }

    /** PR-03 hidden sections are skipped and a hidden current slide is left at once, never into the live auction */
    public function test_pr03_visibility(): void
    {
        $this->control('goto', 'organisers-2');
        $v = $this->state()['version'];
        $s = $this->set(['show_organisers' => false]);
        $this->assertSame(['welcome', 'teams-1', 'teams-2', 'announcement', 'live'], self::keys($s));
        $this->assertSame('teams-1', $s['slide']);
        $this->assertGreaterThan($v, $s['version']);
        $this->control('goto', 'announcement');
        $this->assertSame('teams-2', $this->set(['show_announcement' => false])['slide']);
        $s = $this->set(['show_welcome' => false, 'show_teams' => false]);
        $this->assertSame([['live'], 'live'], [self::keys($s), $s['slide']]);
    }

    /** PR-04 a disabled, inactive or deleted record is left out; an empty section has no slide */
    public function test_pr04_records(): void
    {
        $rows = $this->call_('GET', '/organisers')['data'];
        $this->call_('POST', '/organisers/status', ['id' => $rows[0]['id'], 'is_active' => false]);
        $this->call_('POST', '/organisers/status', ['id' => $rows[1]['id'], 'show_in_presentation' => false]);
        $this->call_('POST', '/organisers/delete', ['id' => $rows[2]['id']]);
        $this->assertResponseOk();
        $s = $this->state();
        $this->assertSame(['QA Org 4', 'QA Org 5', 'QA Org 6', 'QA Org 7', 'QA Org 8', 'QA Org 9'], array_column($s['organisers'], 'name'));
        $this->assertNotContains('organisers-2', self::keys($s));
        $this->assertCount(8, $this->call_('GET', '/organisers')['data'], 'only the deleted one leaves the admin list');

        DB::table('team')->update(['show_in_presentation' => 0]);
        DB::table('organisers')->update(['season_year' => 2001]);
        $this->assertSame(['welcome', 'announcement', 'live'], self::keys($this->state()));
    }

    /** PR-05 auto play moves on when the time is up, repeats the introduction, and stops for pause and live */
    public function test_pr05_auto_play(): void
    {
        $late = fn () => DB::table('auction_presentation_state')->where('id', 1)->update(['slide_started_ms' => (int) (microtime(true) * 1000) - 6000]);
        $s = $this->set(['auto_play' => true, 'slide_seconds' => 5]);
        $this->assertSame('welcome', $s['slide'], 'switching it on gives the slide its full time');
        $late();
        $a = $this->state();
        $this->assertSame(['organisers-1', $s['version'] + 1], [$a['slide'], $a['version']]);
        $this->assertSame('organisers-1', $this->state()['slide'], 'one step only');

        $this->control('pause'); $late();
        $this->assertSame('organisers-1', $this->state()['slide']);
        $this->control('resume');
        $this->assertSame('organisers-1', $this->state()['slide'], 'resume gives the slide its full time');
        $this->control('goto', 'announcement'); $late();
        $this->assertSame('welcome', $this->state()['slide']);
        $this->control('live'); $late();
        $this->assertSame('live', $this->state()['slide']);
    }

    /** PR-06 announcement texts, options and background; validation; reset keeps the texts */
    public function test_pr06_announcement(): void
    {
        $s = $this->set(['announcement_heading' => 'Here we go', 'announcement_message' => "Line 1\nLine 2", 'announce_teams' => false, 'background_image' => self::PNG]);
        $this->assertSame(['Here we go', "Line 1\nLine 2", false, true], [$s['announcement']['heading'], $s['announcement']['message'], $s['announcement']['teams'], $s['announcement']['organisers']]);
        $this->assertFileExists(ImageStore::dir('presentation') . '/' . $s['announcement']['background']);
        foreach ([['announcement_heading' => ''], ['slide_seconds' => 1], ['slide_seconds' => 'x'], ['show_teams' => 'maybe'], ['background_image' => 'data:image/svg+xml;base64,PHN2Zy8+']] as $bad) {
            $this->call_('POST', '/presentation/settings', $bad);
            $this->assertResponseStatus(422);
        }
        $this->set(['show_teams' => false, 'auto_play' => true]);
        $this->control('next'); $this->control('pause');
        $this->assertSame('welcome', $this->control('reset'));
        $s = $this->state();
        $this->assertSame([false, false, true, 'Here we go'], [$s['paused'], $s['autoPlay'], $s['announcement']['teams'], $s['announcement']['heading']]);
        $this->assertContains('teams-1', self::keys($s));
        $this->assertNull($this->set(['remove_background' => true])['announcement']['background']);
    }

    /** PR-07 the public payload has no phone numbers, purses or accounts */
    public function test_pr07_no_private_data(): void
    {
        $this->state();
        foreach (['9999900000', 'phone', 'amount', '4321', 'updated_by', 'admin', 'password'] as $secret) $this->assertStringNotContainsString($secret, $this->response->getContent());
    }

    /** PR-08 roles: presentation for organiser and auction manager, branding and organisers for the organiser only */
    public function test_pr08_roles(): void
    {
        foreach (['/presentation/control' => ['1', '4'], '/presentation/settings' => ['1', '4'], '/branding' => ['1'], '/organisers/save' => ['1'], '/organisers/status' => ['1'], '/organisers/reorder' => ['1'], '/organisers/delete' => ['1']] as $url => $allowed) {
            $this->call_('POST', $url, [], null);
            $this->assertResponseStatus(401);
            foreach (['0', '1', '2', '3', '4', '5', 'player'] as $role) {
                if (in_array($role, $allowed, true)) continue;
                $this->call_('POST', $url, [], $role);
                $this->assertResponseStatus(403);
            }
        }
        $this->call_('POST', '/presentation/control', ['action' => 'next'], '4');
        $this->assertResponseOk();
    }

    /** PR-09 branding: save, replace (old file removed), remove, fall back to null; screens are refreshed */
    public function test_pr09_branding(): void
    {
        $v = $this->state()['version'];
        $a = $this->call_('POST', '/branding', ['name' => ' QA Cup ', 'tagline' => 'Play', 'logo' => self::PNG])['data'];
        $this->assertSame(['QA Cup', 'Play'], [$a['name'], $a['tagline']]);
        $this->assertStringEndsWith('.png', $a['logo']);
        $this->assertSame('QA Cup', $this->state()['branding']['name']);
        $this->assertGreaterThan($v, $this->state()['version']);

        $svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 2"><script>alert(1)</script><rect width="4" height="2" fill="red" onclick="x()"/></svg>';
        $b = $this->call_('POST', '/branding', ['logo' => 'data:image/svg+xml;base64,' . base64_encode($svg)])['data'];
        $this->assertStringEndsWith('.svg', $b['logo']);
        $this->assertSame('QA Cup', $b['name'], 'a field that is not sent is kept');
        $this->assertFileDoesNotExist(ImageStore::dir('branding') . '/' . $a['logo']);
        $this->get('/storage/uploads/branding/' . $b['logo']);
        $this->assertResponseOk();
        $this->assertSame('image/svg+xml', $this->response->headers->get('Content-Type'));
        $this->assertStringContainsString("default-src 'none'", $this->response->headers->get('Content-Security-Policy'));
        $this->assertStringNotContainsString('alert', $this->response->getContent());

        $c = $this->call_('POST', '/branding', ['name' => '', 'tagline' => '', 'remove_logo' => true])['data'];
        $this->assertSame(['name' => null, 'tagline' => null, 'logo' => null, 'favicon' => null], $c);
        $this->assertSame($c, $this->call_('GET', '/public/branding', [], null)['data']);
    }

    /** PR-10 uploads: a script, a wrong type and an oversized file are refused, whatever type they claim */
    public function test_pr10_upload_validation(): void
    {
        $php = base64_encode('<?php echo 1;');
        foreach (["data:image/png;base64,$php", "data:image/php;base64,$php", "data:image/svg+xml;base64,$php", 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', 'nonsense'] as $bad) {
            $this->call_('POST', '/branding', ['logo' => $bad]);
            $this->assertResponseStatus(422);
        }
        $this->assertFalse(ImageStore::saveDataUrl('data:image/png;base64,' . base64_encode(str_repeat('x', 1100000)), 'branding', 1)['ok']);
        $this->call_('POST', '/addteam', ['team_name' => 'QA', 'short_name' => 'qa', 'woner_name' => 'O', 'logo' => "data:image/php;base64,$php", 'woner_image' => self::PNG]);
        $this->assertResponseStatus(422);
        $this->assertSame($this->before, $this->files(), 'nothing was written');
    }

    /** PR-11 SVG cleaning */
    public function test_pr11_svg(): void
    {
        $ns = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"';
        $out = SvgSanitizer::clean("<?xml version=\"1.0\"?><!-- c --><svg $ns onload=\"a()\"><style>@import url(http://evil)</style><foreignObject><p/></foreignObject><a href=\"javascript:a()\"><rect/></a>"
            . '<image href="http://evil/x.png"/><use xlink:href="#ok"/><rect id="ok" fill="url(#g)" style="fill:url(http://evil)"/><linearGradient id="g"/></svg>');
        foreach (['onload', 'evil', 'foreignObject', 'javascript', '<!--'] as $bad) $this->assertStringNotContainsString($bad, $out);
        foreach (['xlink:href="#ok"', 'fill="url(#g)"', '<linearGradient'] as $good) $this->assertStringContainsString($good, $out);
        $this->assertNull(SvgSanitizer::clean('<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg">&x;</svg>'));
        $this->assertNull(SvgSanitizer::clean('<html/>'));
    }

    /** PR-12 organisers: add with photo, edit, reorder, validation */
    public function test_pr12_organisers(): void
    {
        $body = ['name' => 'Asha', 'designation' => 'President', 'photo' => self::PNG, 'is_active' => true, 'show_in_presentation' => true];
        $rows = $this->call_('POST', '/organisers/save', $body)['data'];
        $new = end($rows);
        $this->assertSame(['Asha', 'President', 10], [$new['name'], $new['designation'], $new['display_order']]);
        $ids = array_column($rows, 'id');
        $rows = $this->call_('POST', '/organisers/reorder', ['ids' => array_reverse($ids)])['data'];
        $this->assertSame('Asha', $rows[0]['name']);
        $rows = $this->call_('POST', '/organisers/save', ['id' => $new['id'], 'name' => 'Asha D', 'designation' => 'Chief Guest', 'remove_photo' => true])['data'];
        $this->assertSame(['Asha D', 'Chief Guest', null, 1], [$rows[0]['name'], $rows[0]['designation'], $rows[0]['photo'], $rows[0]['display_order']]);
        $this->assertFileDoesNotExist(ImageStore::dir('organiser') . '/' . $new['photo']);
        $this->call_('POST', '/organisers/save', ['name' => '', 'designation' => 'x']);
        $this->assertResponseStatus(422);
        foreach (['/organisers/save' => $body, '/organisers/delete' => [], '/organisers/status' => ['is_active' => true]] as $url => $b) {
            $this->call_('POST', $url, ['id' => 99999999] + $b);
            $this->assertResponseStatus(404);
        }
    }

    /** PR-13 teams: owner details are saved, an older client's request keeps them, purse is untouched */
    public function test_pr13_team_owner_details(): void
    {
        $base = ['team_name' => 'QA New', 'short_name' => 'qn', 'woner_name' => 'Owner'];
        $this->call_('POST', '/addteam', $base + ['logo' => self::PNG, 'woner_image' => self::PNG, 'owner_designation' => 'Chairman', 'tagline' => 'Roar', 'theme_color' => '#ff0000']);
        $this->assertResponseOk();
        $t = DB::table('team')->where('team_name', 'QA New')->first();
        $this->assertSame(['Chairman', 'Roar', '#ff0000', 1], [$t->owner_designation, $t->tagline, $t->theme_color, $t->show_in_presentation]);
        DB::table('team')->where('id', $t->id)->update(['amount' => 777]);

        $this->call_('POST', '/updateTeam', ['id' => $t->id] + $base);
        $this->assertResponseOk();
        $t2 = DB::table('team')->find($t->id);
        $this->assertSame(['Roar', $t->logo, 777], [$t2->tagline, $t2->logo, $t2->amount]);

        $this->call_('POST', '/updateTeam', ['id' => $t->id, 'tagline' => '', 'show_in_presentation' => false, 'display_order' => 3] + $base);
        $t3 = DB::table('team')->find($t->id);
        $this->assertSame([null, 0, 3], [$t3->tagline, $t3->show_in_presentation, $t3->display_order]);
        $this->call_('POST', '/updateTeam', ['id' => $t->id, 'theme_color' => 'red;}'] + $base);
        $this->assertResponseStatus(422);
        $pub = $this->call_('GET', '/public/teams', [], null)['data'];
        $this->assertContains('QA New', array_column($pub, 'team_name'));
    }
}

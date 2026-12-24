<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

/**
 * The introduction shown before the auction: welcome, organisers, team owners, announcement, then the live auction.
 *
 * The server owns the slide list and the current slide, so every screen and the admin controller always agree and a
 * refresh or reconnect continues where the presentation was. One row in `auction_presentation_state`; `version` goes up
 * on every change (same idea as AuctionLive). Auto play has no timer process: whoever reads the state after a slide's
 * time is up moves it on, and open screens read it several times a second through the stream.
 */
class AuctionPresentation
{
    public const TEAMS_PER_SLIDE = 4;
    public const ORGANISERS_PER_SLIDE = 8;
    public const FLAGS = ['show_welcome', 'show_organisers', 'show_teams', 'show_announcement', 'announce_organisers', 'announce_teams', 'auto_play'];
    public const TEXTS = ['auction_title' => 80, 'welcome_message' => 250, 'announcement_heading' => 100, 'announcement_message' => 500];
    public const MIN_SECONDS = 3;
    public const MAX_SECONDS = 300;

    private const ORDER = ['welcome' => 0, 'organisers' => 1, 'teams' => 2, 'announcement' => 3, 'live' => 4];
    private const DEFAULTS = [
        'auction_title' => 'Player Auction',
        'welcome_message' => 'Welcome to the auction',
        'announcement_heading' => 'Let the auction begin!',
        'announcement_message' => "Welcome to the Player Auction.\nGet ready to build your dream team.",
        'background_image' => null,
        'show_welcome' => 1, 'show_organisers' => 1, 'show_teams' => 1, 'show_announcement' => 1,
        'announce_organisers' => 1, 'announce_teams' => 1,
        'auto_play' => 0, 'slide_seconds' => 10,
    ];

    // ---------------- Settings (one row per season) ----------------

    private static function season(): int
    {
        return Settings::int('season_year');
    }

    /** This season's settings; a new season starts from the latest earlier one. */
    public static function settings(): array
    {
        $r = DB::table('auction_presentation_settings')->where('season_year', '<=', self::season())->orderByDesc('season_year')->first();
        $out = array_intersect_key((array) $r, self::DEFAULTS) + self::DEFAULTS;
        foreach (self::FLAGS as $f) $out[$f] = (bool) $out[$f];
        $out['slide_seconds'] = (int) $out['slide_seconds'];
        return $out;
    }

    public static function saveSettings(array $changes, ?int $by): void
    {
        $changes = array_intersect_key($changes, self::DEFAULTS);
        DB::table('auction_presentation_settings')->updateOrInsert(
            ['season_year' => self::season()],
            array_map(fn ($v) => is_bool($v) ? (int) $v : $v, $changes + self::settings()) + ['updated_by' => $by],
        );
    }

    // ---------------- Content ----------------

    /** Organisers of this season (or of every season) that are active and enabled for the presentation. */
    private static function organisers(): array
    {
        return DB::table('organisers')->whereNull('deleted_at')->where('is_active', 1)->where('show_in_presentation', 1)
            ->where(fn ($q) => $q->whereNull('season_year')->orWhere('season_year', self::season()))
            ->orderBy('display_order')->orderBy('id')->get(['id', 'name', 'designation', 'photo'])
            ->map(fn ($o) => ['id' => (int) $o->id, 'name' => $o->name, 'designation' => $o->designation, 'photo' => $o->photo ?: null])->all();
    }

    private static function teams(): array
    {
        return DB::table('team')->where('status', 1)->where('show_in_presentation', 1)->orderBy('display_order')->orderBy('id')
            ->get(['id', 'team_name', 'short_name', 'logo', 'woner_name', 'woner_image', 'owner_designation', 'tagline', 'theme_color'])
            ->map(fn ($t) => [
                'id' => (int) $t->id, 'name' => $t->team_name, 'short' => $t->short_name, 'logo' => $t->logo ?: null,
                'owner' => $t->woner_name ?: null, 'ownerPhoto' => $t->woner_image ?: null, 'ownerDesignation' => $t->owner_designation ?: null,
                'tagline' => $t->tagline ?: null, 'color' => $t->theme_color ?: null,
            ])->all();
    }

    /** Enabled slides in order; sections without content are left out. "live" is always last. */
    private static function slides(array $s, array $organisers, array $teams): array
    {
        $slides = [];
        $add = function (string $type, array $pages) use (&$slides) {
            foreach ($pages as $i => $ids) {
                $slides[] = ['key' => $type . '-' . ($i + 1), 'type' => $type, 'page' => $i + 1, 'pages' => count($pages), 'ids' => $ids];
            }
        };
        if ($s['show_welcome']) $slides[] = ['key' => 'welcome', 'type' => 'welcome', 'page' => 1, 'pages' => 1, 'ids' => []];
        if ($s['show_organisers'] && $organisers) $add('organisers', self::evenPages(array_column($organisers, 'id'), self::ORGANISERS_PER_SLIDE));
        if ($s['show_teams'] && $teams) $add('teams', array_chunk(array_column($teams, 'id'), self::TEAMS_PER_SLIDE));
        if ($s['show_announcement']) $slides[] = ['key' => 'announcement', 'type' => 'announcement', 'page' => 1, 'pages' => 1, 'ids' => []];
        $slides[] = ['key' => 'live', 'type' => 'live', 'page' => 1, 'pages' => 1, 'ids' => []];
        return $slides;
    }

    /** 9 people become 5 + 4, not 8 + 1. */
    private static function evenPages(array $ids, int $max): array
    {
        $pages = (int) ceil(count($ids) / $max);
        $base = intdiv(count($ids), $pages);
        $extra = count($ids) % $pages;
        $out = [];
        for ($i = 0, $at = 0; $i < $pages; $i++) {
            $n = $base + ($i < $extra ? 1 : 0);
            $out[] = array_slice($ids, $at, $n);
            $at += $n;
        }
        return $out;
    }

    /**
     * Position of a slide in the list. When it no longer exists (hidden, or fewer pages): the last page of the same
     * section, else the next section, else the last introduction slide. It never falls through to the live auction
     * while there is an introduction slide to show.
     */
    private static function indexOf(string $key, array $slides): int
    {
        $keys = array_column($slides, 'key');
        $i = array_search($key, $keys, true);
        if ($i !== false) return $i;
        [$type] = explode('-', $key);
        $rank = self::ORDER[$type] ?? 0;
        $lastIntro = count($slides) - 2;
        for ($j = $lastIntro; $j >= 0; $j--) if ($slides[$j]['type'] === $type) return $j;
        for ($j = 0; $j <= $lastIntro; $j++) if (self::ORDER[$slides[$j]['type']] > $rank) return $j;
        return max(0, $lastIntro);
    }

    // ---------------- State ----------------

    private static function nowMs(): int
    {
        return (int) floor(microtime(true) * 1000);
    }

    private static function row(): object
    {
        $r = DB::table('auction_presentation_state')->where('id', 1)->first();
        if (!$r) {
            DB::table('auction_presentation_state')->insertOrIgnore(['id' => 1]);
            $r = DB::table('auction_presentation_state')->where('id', 1)->first();
        }
        return $r;
    }

    private static function write(array $changes, ?int $by): void
    {
        self::row();
        DB::table('auction_presentation_state')->where('id', 1)->update($changes + ['version' => DB::raw('version + 1'), 'updated_by' => $by]);
    }

    /** Version for the stream; also moves auto play on when the current slide's time is up. */
    public static function tick(): int
    {
        $r = self::row();
        $s = self::settings();
        if (!$s['auto_play'] || $r->paused || $r->slide_key === 'live') return (int) $r->version;
        $late = self::nowMs() - (int) $r->slide_started_ms;
        if ($late < $s['slide_seconds'] * 1000) return (int) $r->version;

        $slides = self::slides($s, self::organisers(), self::teams());
        $intro = count($slides) - 1;
        if ($intro < 2) return (int) $r->version;
        // The introduction repeats until the admin goes to the live auction.
        $next = $slides[(self::indexOf($r->slide_key, $slides) + 1) % $intro]['key'];
        // "where version" lets only one of several readers move the slide.
        DB::table('auction_presentation_state')->where('id', 1)->where('version', $r->version)
            ->update(['slide_key' => $next, 'slide_started_ms' => self::nowMs(), 'version' => (int) $r->version + 1]);
        return (int) self::row()->version;
    }

    /** Next / previous / first / live / goto / pause / resume / reset. Returns an error message or null. */
    public static function control(string $action, ?string $slide, ?int $by): ?string
    {
        if ($action === 'pause' || $action === 'resume') {
            self::write(['paused' => $action === 'pause' ? 1 : 0] + ($action === 'resume' ? ['slide_started_ms' => self::nowMs()] : []), $by);
            return null;
        }
        if ($action === 'reset') {
            // Back to the start with every section on. Texts and the background are content and stay.
            $flags = array_intersect_key(self::DEFAULTS, array_flip([...self::FLAGS, 'slide_seconds']));
            self::saveSettings($flags, $by);
        }
        $slides = self::slides(self::settings(), self::organisers(), self::teams());
        $last = count($slides) - 1;
        $at = self::indexOf(self::row()->slide_key, $slides);
        switch ($action) {
            case 'next': $to = min($last, $at + 1); break;
            case 'prev': $to = max(0, $at - 1); break;
            case 'first': case 'reset': $to = 0; break;
            case 'live': $to = $last; break;
            case 'goto':
                $to = array_search($slide, array_column($slides, 'key'), true);
                if ($to === false) return 'This slide is not available.';
                break;
            default: return 'Unknown action.';
        }
        self::write(['slide_key' => $slides[$to]['key'], 'slide_started_ms' => self::nowMs()] + ($action === 'reset' ? ['paused' => 0] : []), $by);
        return null;
    }

    /** Something shown in the presentation changed: refresh every screen, and leave a slide that no longer exists. */
    public static function refresh(?int $by = null): void
    {
        $key = self::row()->slide_key;
        $slides = self::slides(self::settings(), self::organisers(), self::teams());
        $now = $slides[self::indexOf($key, $slides)]['key'];
        self::write(['slide_key' => $now, 'slide_started_ms' => self::nowMs()], $by);
    }

    /** refresh() for other modules (teams, tournaments, settings): the presentation must never make them fail. */
    public static function contentChanged(?int $by = null): void
    {
        try {
            self::refresh($by);
        } catch (\Throwable $e) {
            app('log')->warning('presentation refresh failed: ' . $e->getMessage());
        }
    }

    /** Id for the created_by / updated_by foreign keys; null when that account no longer exists. */
    public static function adminId($id): ?int
    {
        $id = (int) $id;
        return $id && DB::table('admin')->where('id', $id)->exists() ? $id : null;
    }

    // ---------------- Payloads ----------------

    /** Everything the screens need. Public: no phone numbers, purses, account ids or other admin data. */
    public static function payload(): array
    {
        self::tick();
        $r = self::row();
        $s = self::settings();
        $organisers = self::organisers();
        $teams = self::teams();
        $slides = self::slides($s, $organisers, $teams);
        $tournament = DB::table('tournaments')->orderByRaw("status = 'active' DESC")->orderByDesc('season_year')->orderByDesc('id')
            ->first(['name', 'season_year']);

        return [
            'version' => (int) $r->version,
            'slide' => $slides[self::indexOf($r->slide_key, $slides)]['key'],
            'slides' => $slides,
            'paused' => (bool) $r->paused,
            'autoPlay' => $s['auto_play'],
            'slideSeconds' => $s['slide_seconds'],
            'branding' => Branding::get(),
            'season' => ['name' => $tournament->name ?? null, 'year' => $tournament ? (int) $tournament->season_year : (self::season() ?: null)],
            'welcome' => ['title' => $s['auction_title'], 'message' => $s['welcome_message']],
            'announcement' => [
                'heading' => $s['announcement_heading'], 'message' => $s['announcement_message'], 'background' => $s['background_image'],
                'organisers' => $s['announce_organisers'], 'teams' => $s['announce_teams'],
            ],
            'organisers' => $s['show_organisers'] || $s['announce_organisers'] ? $organisers : [],
            'teams' => $s['show_teams'] || $s['announce_teams'] ? $teams : [],
        ];
    }
}

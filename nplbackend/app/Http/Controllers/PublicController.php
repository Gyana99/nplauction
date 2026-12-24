<?php

namespace App\Http\Controllers;

use App\Support\Settings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Read-only endpoints for the public website. They return approved players only and
 * never include contact details, address, date of birth or password data.
 */
class PublicController extends Controller
{
    /** Columns that are safe to show publicly. */
    private const PLAYER_COLUMNS = [
        'id', 'registration_no', 'name', 'age', 'photo', 'type_of_player', 'batting_style', 'bowling_style',
        'previous_team', 'previous_tournament', 'prev_matches', 'prev_runs', 'highest_score', 'batting_avg',
        'prev_wickets', 'best_bowling', 'bowling_avg', 'category', 'preferred_position', 'district', 'state',
        'base_price', 'occupied_price', 'auction_status', 'team', 'player_roll', 'status', 'created_at',
    ];

    /**
     * GET /public/players?search=&type=&age_min=&age_max=&team=&page=1&per_page=12
     */
    public function players(Request $request)
    {
        $q = DB::table('player_registration')->where('status', 1);

        if ($s = trim((string) $request->query('search', ''))) {
            $q->where('name', 'like', '%' . addcslashes($s, '%_\\') . '%');
        }
        if ($t = $request->query('type')) {
            // Older records may still use the previous label for wicketkeepers.
            $q->whereIn('type_of_player', $t === 'Wicketkeeper-Batsman' ? ['Wicketkeeper-Batsman', 'Wicket Keeper'] : [$t]);
        }
        if (is_numeric($request->query('age_min'))) {
            $q->where('age', '>=', (int) $request->query('age_min'));
        }
        if (is_numeric($request->query('age_max'))) {
            $q->where('age', '<=', (int) $request->query('age_max'));
        }
        if (is_numeric($request->query('team'))) {
            $q->where('team', (int) $request->query('team'))->where('auction_status', 'sold');
        }

        $perPage = min(500, max(1, (int) $request->query('per_page', 12)));
        $page = max(1, (int) $request->query('page', 1));
        $total = (clone $q)->count();
        $rows = $q->orderByDesc('created_at')->orderByDesc('id')
            ->forPage($page, $perPage)->get(self::PLAYER_COLUMNS);

        return response()->json([
            'status' => true,
            'data' => $rows,
            'meta' => ['total' => $total, 'page' => $page, 'per_page' => $perPage, 'pages' => (int) ceil($total / $perPage)],
        ]);
    }

    /** GET /public/players/{key} — key is the numeric id or the Player ID (NPL26-0001). */
    public function player(string $key)
    {
        $q = DB::table('player_registration')->where('status', 1);
        ctype_digit($key) ? $q->where('id', (int) $key) : $q->where('registration_no', $key);
        $player = $q->first(self::PLAYER_COLUMNS);

        if (!$player) {
            return response()->json(['status' => false, 'message' => 'Player not found'], 404);
        }
        return response()->json(['status' => true, 'data' => $player]);
    }

    /** GET /public/teams — active teams with squad size and points spent. */
    public function teams()
    {
        $teams = DB::table('team')->where('status', 1)->orderBy('display_order')->orderBy('id')
            ->get(['id', 'team_name', 'short_name', 'logo', 'woner_name', 'woner_image', 'owner_designation', 'tagline', 'theme_color', 'amount', 'status']);
        $stats = DB::table('player_registration')->where('auction_status', 'sold')
            ->groupBy('team')->select('team', DB::raw('COUNT(*) as players'), DB::raw('SUM(occupied_price) as spent'))
            ->get()->keyBy('team');

        foreach ($teams as $t) {
            $t->players = (int) ($stats[$t->id]->players ?? 0);
            $t->spent = (int) ($stats[$t->id]->spent ?? 0);
        }
        return response()->json(['status' => true, 'data' => $teams]);
    }

    /** GET /public/teams/{id}/playing-xi — saved Playing XI in batting order. */
    public function playingXi(int $id)
    {
        $rows = DB::table('playing_xi as x')
            ->join('player_registration as p', 'p.id', '=', 'x.player_id')
            ->where('x.team_id', $id)->orderBy('x.order_no')
            ->get(['x.order_no', 'p.id', 'p.registration_no', 'p.name', 'p.photo', 'p.type_of_player', 'p.player_roll']);

        return response()->json(['status' => true, 'data' => $rows]);
    }

    /** GET /public/settings — rules the public site needs (no secrets here). */
    public function settings()
    {
        $s = Settings::all();
        return response()->json(['status' => true, 'data' => [
            'season_year' => (int) $s['season_year'],
            'registration_open' => Settings::registrationOpen(),
            'registration_closes_at' => Settings::registrationClosesAt()?->format(DATE_ATOM),
            'registration_closes_in' => Settings::registrationClosesIn(),
            'min_age' => (int) $s['min_age'],
            'max_age' => (int) $s['max_age'],
            'max_photo_mb' => (int) $s['max_photo_mb'],
            'team_purse' => (int) $s['team_purse'],
            'bid_increment' => (int) $s['bid_increment'],
            'squad_min' => (int) $s['squad_min'],
            'squad_max' => (int) $s['squad_max'],
        ]]);
    }

    /** GET /public/fixtures?status= — schedule with team names. */
    public function fixtures(Request $request)
    {
        $q = DB::table('fixtures as f')
            ->leftJoin('team as a', 'a.id', '=', 'f.team_a_id')
            ->leftJoin('team as b', 'b.id', '=', 'f.team_b_id')
            ->leftJoin('team as w', 'w.id', '=', 'f.winner_team_id');
        if ($st = $request->query('status')) {
            $q->whereIn('f.status', explode(',', $st));
        }
        $rows = $q->orderBy('f.match_date')->orderBy('f.match_no')->get([
            'f.*',
            'a.team_name as team_a_name', 'a.short_name as team_a_short', 'a.logo as team_a_logo',
            'b.team_name as team_b_name', 'b.short_name as team_b_short', 'b.logo as team_b_logo',
            'w.team_name as winner_name',
        ]);
        return response()->json(['status' => true, 'data' => $rows]);
    }
}

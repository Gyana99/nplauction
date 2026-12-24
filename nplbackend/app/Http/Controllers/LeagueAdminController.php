<?php

namespace App\Http\Controllers;

use App\Support\AuctionPresentation;
use App\Support\Settings;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

/**
 * Organiser / team-owner endpoints added in Phase 3: fixtures, Playing XI and settings.
 * Fixtures also carry the tournament and the assigned scorer (Run Count integration).
 */
class LeagueAdminController extends Controller
{
    // ---------------- Fixtures (organiser) ----------------

    public function saveFixture(Request $request)
    {
        $id = (int) $request->input('id', 0);
        $v = Validator::make($request->all(), [
            'match_no'          => ['required', 'integer', 'min:1'],
            'stage'             => ['nullable', 'string', 'max:30'],
            'team_a_id'         => ['required', 'integer'],
            'team_b_id'         => ['required', 'integer', 'different:team_a_id'],
            'venue'             => ['nullable', 'string', 'max:150'],
            'match_date'        => ['required', 'date'],
            'status'            => ['nullable', Rule::in(['scheduled', 'live', 'completed', 'abandoned'])],
            'result_text'       => ['nullable', 'string', 'max:200'],
            'winner_team_id'    => ['nullable', 'integer'],
            'runcount_match_id' => ['nullable', 'string', 'max:16', 'regex:/^[A-Za-z0-9_-]+$/'],
            'tournament_id'     => ['nullable', 'integer'],
            'scorer_admin_id'   => ['nullable', 'integer'],
        ], ['team_b_id.different' => 'A team cannot play itself.']);
        if ($v->fails()) {
            return response()->json(['status' => false, 'message' => $v->errors()->first(), 'errors' => $v->errors()], 422);
        }
        // Lumen's validator has no DB presence verifier, so check references here.
        $teamIds = array_filter([(int) $request->team_a_id, (int) $request->team_b_id, (int) $request->input('winner_team_id')]);
        if (DB::table('team')->whereIn('id', $teamIds)->count() !== count(array_unique($teamIds))) {
            return response()->json(['status' => false, 'message' => 'Unknown team selected.'], 422);
        }
        if (DB::table('fixtures')->where('match_no', (int) $request->match_no)->where('id', '!=', $id)->exists()) {
            return response()->json(['status' => false, 'message' => 'Match number ' . (int) $request->match_no . ' already exists.', 'errors' => ['match_no' => ['Match number already exists.']]], 422);
        }

        $tournamentId = (int) $request->input('tournament_id') ?: (int) DB::table('tournaments')->orderByRaw("status = 'active' DESC")->orderByDesc('season_year')->value('id');
        if ($tournamentId && !DB::table('tournaments')->where('id', $tournamentId)->exists()) {
            return response()->json(['status' => false, 'message' => 'Unknown tournament selected.'], 422);
        }
        $scorerId = (int) $request->input('scorer_admin_id') ?: null;
        if ($scorerId && !DB::table('admin')->where('id', $scorerId)->whereIn('rollid', [1, 3, 5])->exists()) {
            return response()->json(['status' => false, 'message' => 'The selected scorer cannot score matches.'], 422);
        }

        $data = [
            'tournament_id' => $tournamentId ?: null,
            'scorer_admin_id' => $scorerId,
            'match_no' => (int) $request->match_no,
            'stage' => $request->input('stage') ?: 'League',
            'team_a_id' => (int) $request->team_a_id,
            'team_b_id' => (int) $request->team_b_id,
            'venue' => $request->input('venue'),
            'match_date' => Carbon::parse($request->match_date)->toDateTimeString(),
            'status' => $request->input('status') ?: 'scheduled',
            'result_text' => $request->input('result_text'),
            'winner_team_id' => $request->input('winner_team_id') ?: null,
            'runcount_match_id' => $request->input('runcount_match_id') ?: null,
            'updated_at' => Carbon::now()->toDateTimeString(),
        ];

        if ($id) {
            $existing = DB::table('fixtures')->where('id', $id)->first();
            if (!$existing) {
                return response()->json(['status' => false, 'message' => 'Fixture not found'], 404);
            }
            // Once live scoring has started, the scored match owns the teams, status and result.
            if (DB::table('score_matches')->where('fixture_id', $id)->exists()) {
                if ((int) $existing->team_a_id !== $data['team_a_id'] || (int) $existing->team_b_id !== $data['team_b_id']) {
                    return response()->json(['status' => false, 'message' => 'Teams cannot change after scoring has started.'], 422);
                }
                foreach (['status', 'result_text', 'winner_team_id', 'runcount_match_id'] as $k) {
                    $data[$k] = $existing->{$k};
                }
            }
            DB::table('fixtures')->where('id', $id)->update($data);
        } else {
            $id = DB::table('fixtures')->insertGetId($data);
        }
        return response()->json(['status' => true, 'message' => 'Fixture saved', 'data' => DB::table('fixtures')->find($id)]);
    }

    public function deleteFixture(Request $request)
    {
        if (DB::table('score_matches')->where('fixture_id', (int) $request->input('id'))->exists()) {
            return response()->json(['status' => false, 'message' => 'This fixture has a scored match. Delete the match first.'], 422);
        }
        $deleted = DB::table('fixtures')->where('id', (int) $request->input('id'))->delete();
        return response()->json(['status' => (bool) $deleted, 'message' => $deleted ? 'Fixture deleted' : 'Fixture not found'], $deleted ? 200 : 404);
    }

    // ---------------- Playing XI (team owner) ----------------

    /** POST /getPlayingXi {adminid} — the logged-in owner's saved XI. */
    public function getPlayingXi(Request $request)
    {
        $teamId = $this->teamOf($request);
        if (!$teamId) {
            return response()->json(['status' => false, 'message' => 'Team not found'], 404);
        }
        $rows = DB::table('playing_xi')->where('team_id', $teamId)->orderBy('order_no')->get(['player_id', 'order_no']);
        return response()->json(['status' => true, 'data' => $rows]);
    }

    /** POST /savePlayingXi {adminid, players: [playerId, ...] in batting order} */
    public function savePlayingXi(Request $request)
    {
        $teamId = $this->teamOf($request);
        if (!$teamId) {
            return response()->json(['status' => false, 'message' => 'Team not found'], 404);
        }
        $ids = array_values(array_unique(array_map('intval', (array) $request->input('players', []))));
        $max = Settings::int('squad_max');
        if (count($ids) < 1 || count($ids) > $max) {
            return response()->json(['status' => false, 'message' => "Select between 1 and {$max} players."], 422);
        }
        $own = DB::table('player_registration')->where('team', $teamId)->where('auction_status', 'sold')->whereIn('id', $ids)->count();
        if ($own !== count($ids)) {
            return response()->json(['status' => false, 'message' => 'All selected players must belong to your team.'], 422);
        }

        DB::transaction(function () use ($teamId, $ids, $request) {
            DB::table('playing_xi')->where('team_id', $teamId)->delete();
            foreach ($ids as $i => $pid) {
                DB::table('playing_xi')->insert([
                    'team_id' => $teamId, 'player_id' => $pid, 'order_no' => $i + 1, 'updated_by' => (int) $request->input('adminid'),
                ]);
            }
        });
        return response()->json(['status' => true, 'message' => 'Playing XI saved']);
    }

    private function teamOf(Request $request): int
    {
        return (int) DB::table('admin')->where('id', (int) $request->input('adminid'))->value('team_id');
    }

    // ---------------- Settings (organiser) ----------------

    public function getSettings()
    {
        return response()->json(['status' => true, 'data' => Settings::all()]);
    }

    /** POST /updateSettings { key: value, ... } — only known keys, integers 0..1,000,000; registration_closes_at is '' or 'Y-m-dTH:i' (Indian time). */
    public function updateSettings(Request $request)
    {
        $changed = [];
        foreach (array_keys(Settings::DEFAULTS) as $key) {
            if (!$request->has($key)) {
                continue;
            }
            $val = $request->input($key);
            if ($key === 'registration_closes_at') {
                $val = (string) $val;
                $d = \DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $val);
                if ($val !== '' && (!$d || $d->format('Y-m-d\TH:i') !== $val)) {
                    return response()->json(['status' => false, 'message' => 'Enter a valid closing date and time.'], 422);
                }
                Settings::set($key, $val);
                $changed[] = $key;
                continue;
            }
            if (!is_numeric($val) || (int) $val < 0 || (int) $val > 1000000) {
                return response()->json(['status' => false, 'message' => "Invalid value for {$key}."], 422);
            }
            Settings::set($key, (string) (int) $val);
            $changed[] = $key;
        }
        if (in_array('season_year', $changed, true)) AuctionPresentation::contentChanged();
        return response()->json(['status' => true, 'message' => $changed ? 'Settings updated' : 'Nothing to update', 'updated' => $changed, 'data' => Settings::all()]);
    }
}

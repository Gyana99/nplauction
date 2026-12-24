<?php

namespace App\Http\Controllers;

use App\Support\AuctionPresentation;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

/** Tournaments / leagues (new). Read: any staff and public; write: organiser and tournament manager. */
class TournamentController extends Controller
{
    private const COLUMNS = ['id', 'name', 'season_year', 'format', 'overs_per_innings', 'players_per_side',
        'points_win', 'points_tie', 'points_nr', 'points_loss', 'status', 'start_date', 'end_date', 'created_at', 'updated_at'];

    /** GET /tournaments  and  GET /public/tournaments */
    public function index()
    {
        $rows = DB::table('tournaments as t')
            ->orderByRaw("FIELD(t.status, 'active', 'upcoming', 'completed')")->orderByDesc('t.season_year')->orderBy('t.name')
            ->get(array_map(fn ($c) => "t.$c", self::COLUMNS));
        $counts = DB::table('fixtures')->whereNotNull('tournament_id')
            ->selectRaw("tournament_id, COUNT(*) AS fixtures, SUM(status = 'completed') AS completed, SUM(status = 'live') AS live")
            ->groupBy('tournament_id')->get()->keyBy('tournament_id');
        foreach ($rows as $r) {
            $c = $counts[$r->id] ?? null;
            $r->fixtures = (int) ($c->fixtures ?? 0);
            $r->completed = (int) ($c->completed ?? 0);
            $r->live = (int) ($c->live ?? 0);
        }
        return response()->json(['status' => true, 'data' => $rows]);
    }

    /** POST /saveTournament { id?, name, season_year, format, overs_per_innings, players_per_side, points_*, status, dates } */
    public function save(Request $request)
    {
        $id = (int) $request->input('id', 0);
        $v = Validator::make($request->all(), [
            'name' => ['required', 'string', 'max:150'],
            'season_year' => ['required', 'integer', 'min:2000', 'max:2100'],
            'format' => ['required', Rule::in(['T20', 'ODI', 'TEST', 'CUSTOM'])],
            'overs_per_innings' => ['nullable', 'integer', 'min:1', 'max:100'],
            'players_per_side' => ['required', 'integer', 'min:2', 'max:11'],
            'points_win' => ['required', 'integer', 'min:0', 'max:10'],
            'points_tie' => ['required', 'integer', 'min:0', 'max:10'],
            'points_nr' => ['required', 'integer', 'min:0', 'max:10'],
            'points_loss' => ['required', 'integer', 'min:0', 'max:10'],
            'status' => ['required', Rule::in(['upcoming', 'active', 'completed'])],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
        ]);
        if ($v->fails()) {
            return response()->json(['status' => false, 'message' => $v->errors()->first(), 'errors' => $v->errors()], 422);
        }
        if ($request->input('format') !== 'TEST' && !$request->input('overs_per_innings')) {
            return response()->json(['status' => false, 'message' => 'Overs per innings is required for limited-overs formats.'], 422);
        }
        $dupe = DB::table('tournaments')->where('name', $request->input('name'))
            ->where('season_year', (int) $request->input('season_year'))->where('id', '!=', $id)->exists();
        if ($dupe) {
            return response()->json(['status' => false, 'message' => 'A tournament with this name already exists for that season.'], 422);
        }

        $data = $request->only(['name', 'format', 'status']) + [
            'season_year' => (int) $request->input('season_year'),
            'overs_per_innings' => $request->input('format') === 'TEST' ? null : (int) $request->input('overs_per_innings'),
            'players_per_side' => (int) $request->input('players_per_side'),
            'points_win' => (int) $request->input('points_win'),
            'points_tie' => (int) $request->input('points_tie'),
            'points_nr' => (int) $request->input('points_nr'),
            'points_loss' => (int) $request->input('points_loss'),
            'start_date' => $request->input('start_date') ?: null,
            'end_date' => $request->input('end_date') ?: null,
            'updated_at' => Carbon::now()->toDateTimeString(),
        ];
        if ($id) {
            if (!DB::table('tournaments')->where('id', $id)->exists()) {
                return response()->json(['status' => false, 'message' => 'Tournament not found'], 404);
            }
            DB::table('tournaments')->where('id', $id)->update($data);
        } else {
            $id = DB::table('tournaments')->insertGetId($data + ['created_by' => (int) $request->input('adminid')]);
        }
        AuctionPresentation::contentChanged();
        return response()->json(['status' => true, 'message' => 'Tournament saved', 'data' => DB::table('tournaments')->find($id)]);
    }
}

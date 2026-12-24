<?php

namespace App\Http\Controllers;

use App\Support\Roles;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

/**
 * Staff accounts (admin table) and roles. Organiser only, except listing scorers,
 * which tournament managers also need to assign fixtures.
 */
class StaffController extends Controller
{
    /** POST /staff/list */
    public function index()
    {
        $rows = DB::table('admin as a')->leftJoin('team as t', 't.id', '=', 'a.team_id')
            ->orderBy('a.rollid')->orderBy('a.userId')
            ->get(['a.id', 'a.userId', 'a.rollid', 'a.team_id', 't.team_name']);
        return response()->json(['status' => true, 'data' => $rows, 'roles' => Roles::LABELS]);
    }

    /** POST /staff/scorers — accounts that can score (scorer, organiser, tournament manager). */
    public function scorers()
    {
        $rows = DB::table('admin')->whereIn('rollid', [Roles::SCORER, Roles::ORGANISER, Roles::TOURNAMENT_MANAGER])
            ->orderBy('rollid', 'desc')->orderBy('userId')->get(['id', 'userId', 'rollid']);
        return response()->json(['status' => true, 'data' => $rows]);
    }

    /** POST /staff/save { id?, userId, password?, rollid, team_id? } */
    public function save(Request $request)
    {
        $id = (int) $request->input('id', 0);
        $v = Validator::make($request->all(), [
            'userId' => ['required', 'string', 'min:3', 'max:50', 'regex:/^[A-Za-z0-9_.@-]+$/'],
            'password' => [$id ? 'nullable' : 'required', 'string', 'min:8', 'max:72'],
            'rollid' => ['required', 'integer', Rule::in(array_keys(Roles::LABELS))],
            'team_id' => ['nullable', 'integer'],
        ], ['userId.regex' => 'User ID may only contain letters, numbers and _ . @ -']);
        if ($v->fails()) {
            return response()->json(['status' => false, 'message' => $v->errors()->first(), 'errors' => $v->errors()], 422);
        }
        $role = (int) $request->input('rollid');
        $teamId = $role === Roles::TEAM_OWNER ? (int) $request->input('team_id') : 0;
        if ($role === Roles::TEAM_OWNER && !DB::table('team')->where('id', $teamId)->exists()) {
            return response()->json(['status' => false, 'message' => 'Pick the team this owner manages.'], 422);
        }
        $clash = DB::table('admin')->whereRaw('LOWER(userId) = ?', [mb_strtolower($request->input('userId'))])->where('id', '!=', $id)->exists();
        if ($clash) {
            return response()->json(['status' => false, 'message' => 'That user ID is already taken.'], 422);
        }
        $me = (int) $request->attributes->get('auth')->sub;
        if ($id === $me && $role !== Roles::ORGANISER) {
            return response()->json(['status' => false, 'message' => 'You cannot remove your own organiser role.'], 422);
        }

        $data = ['userId' => $request->input('userId'), 'rollid' => $role, 'team_id' => $teamId];
        if ($request->filled('password')) {
            $data['password'] = app('hash')->make($request->input('password'));
            $data['password_scheme'] = null;
        }
        if ($id) {
            if (!DB::table('admin')->where('id', $id)->exists()) {
                return response()->json(['status' => false, 'message' => 'Account not found'], 404);
            }
            DB::table('admin')->where('id', $id)->update($data);
        } else {
            $id = DB::table('admin')->insertGetId($data);
        }
        return response()->json(['status' => true, 'message' => 'Account saved', 'data' => ['id' => $id]]);
    }

    /** POST /staff/delete { id } — not yourself, not the last organiser, not a scorer with matches. */
    public function delete(Request $request)
    {
        $id = (int) $request->input('id');
        $me = (int) $request->attributes->get('auth')->sub;
        $row = DB::table('admin')->where('id', $id)->first(['id', 'rollid']);
        if (!$row) {
            return response()->json(['status' => false, 'message' => 'Account not found'], 404);
        }
        if ($id === $me) {
            return response()->json(['status' => false, 'message' => 'You cannot delete your own account.'], 422);
        }
        if ((int) $row->rollid === Roles::ORGANISER && DB::table('admin')->where('rollid', Roles::ORGANISER)->count() <= 1) {
            return response()->json(['status' => false, 'message' => 'At least one organiser account is required.'], 422);
        }
        if (DB::table('score_matches')->where('scorer_admin_id', $id)->exists()) {
            return response()->json(['status' => false, 'message' => 'This account has scored matches. Change its role instead of deleting it.'], 422);
        }
        DB::table('fixtures')->where('scorer_admin_id', $id)->update(['scorer_admin_id' => null]);
        DB::table('admin')->where('id', $id)->delete();
        return response()->json(['status' => true, 'message' => 'Account deleted']);
    }
}

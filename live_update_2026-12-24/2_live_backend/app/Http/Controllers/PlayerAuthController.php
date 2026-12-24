<?php

namespace App\Http\Controllers;

use App\Support\Jwt;
use App\Support\LoginThrottle;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Player accounts: log in with Player ID (NPL26-0001) or mobile number + the password set at registration.
 * No self-service reset (no email/SMS provider): an organiser resets it via /admin/player-reset-password.
 */
class PlayerAuthController extends Controller
{
    private const PROFILE = [
        'id', 'registration_no', 'name', 'age', 'dob', 'gender', 'mobile_no', 'whatsapp_no', 'email', 'address',
        'district', 'state', 'photo', 'type_of_player', 'batting_style', 'bowling_style', 'previous_team',
        'previous_tournament', 'prev_matches', 'prev_runs', 'highest_score', 'batting_avg', 'prev_wickets',
        'best_bowling', 'bowling_avg', 'experience', 'category', 'availability', 'preferred_position',
        'emergency_contact', 'status', 'reject_reason', 'base_price', 'occupied_price', 'auction_status', 'team',
        'created_at', 'updated_at',
    ];

    public function login(Request $request)
    {
        $login = strtoupper(trim((string) $request->input('login')));
        $pass = (string) $request->input('password');
        if ($login === '' || $pass === '') {
            return response()->json(['status' => false, 'message' => 'Player ID (or mobile) and password are required.'], 422);
        }

        $key = LoginThrottle::key('player', $login, $request->ip());
        if (LoginThrottle::tooMany($key)) {
            return LoginThrottle::response();
        }

        $q = DB::table('player_registration')->whereNotNull('password_hash');
        preg_match('/^[6-9][0-9]{9}$/', $login)
            ? $q->where('mobile_no', $login)->where('status', '!=', 2)->orderByDesc('id')
            : $q->where('registration_no', $login);
        $player = $q->first(['id', 'registration_no', 'name', 'password_hash']);

        if (!$player || !app('hash')->check($pass, $player->password_hash)) {
            LoginThrottle::hit($key);
            return response()->json(['status' => false, 'message' => 'Incorrect Player ID / mobile or password.'], 401);
        }
        LoginThrottle::clear($key);

        $jwt = Jwt::issue((int) $player->id, 'player', ['name' => $player->name, 'reg' => $player->registration_no],
            (int) env('JWT_PLAYER_TTL_MINUTES', 1440));

        return response()->json([
            'status' => true,
            'message' => 'Login successful',
            'token' => $jwt['token'],
            'expires_in' => $jwt['expires_in'],
            'expires_at' => $jwt['expires_at'],
            'data' => ['id' => $player->id, 'registration_no' => $player->registration_no, 'name' => $player->name],
        ]);
    }

    /** GET /player/me — the logged-in player's own registration (with their own contact details). */
    public function me(Request $request)
    {
        $id = (int) $request->attributes->get('auth')->sub;
        $p = DB::table('player_registration')->where('id', $id)->first(self::PROFILE);
        if (!$p) {
            return response()->json(['status' => false, 'message' => 'Registration not found'], 401);
        }
        $p->team_name = $p->auction_status === 'sold' ? DB::table('team')->where('id', $p->team)->value('team_name') : null;
        return response()->json(['status' => true, 'data' => $p]);
    }

    /** POST /player/change-password {current_password, password, password_confirmation} */
    public function changePassword(Request $request)
    {
        $id = (int) $request->attributes->get('auth')->sub;
        $new = (string) $request->input('password');
        if (strlen($new) < 8 || !preg_match('/[A-Za-z]/', $new) || !preg_match('/[0-9]/', $new) || strlen($new) > 64) {
            return response()->json(['status' => false, 'message' => 'Use at least 8 characters with letters and numbers.', 'errors' => ['password' => ['Use at least 8 characters with letters and numbers.']]], 422);
        }
        if ($new !== (string) $request->input('password_confirmation')) {
            return response()->json(['status' => false, 'message' => 'Passwords do not match.', 'errors' => ['password_confirmation' => ['Passwords do not match.']]], 422);
        }
        $hash = DB::table('player_registration')->where('id', $id)->value('password_hash');
        if (!$hash || !app('hash')->check((string) $request->input('current_password'), $hash)) {
            return response()->json(['status' => false, 'message' => 'Your current password is incorrect.', 'errors' => ['current_password' => ['Your current password is incorrect.']]], 422);
        }
        DB::table('player_registration')->where('id', $id)->update(['password_hash' => app('hash')->make($new), 'updated_at' => Carbon::now()->toDateTimeString()]);
        return response()->json(['status' => true, 'message' => 'Password changed.']);
    }

    /** POST /admin/player-reset-password {id, password} — organiser sets a new password for a player. */
    public function adminReset(Request $request)
    {
        $id = (int) $request->input('id');
        $new = (string) $request->input('password');
        if (strlen($new) < 8 || !preg_match('/[A-Za-z]/', $new) || !preg_match('/[0-9]/', $new)) {
            return response()->json(['status' => false, 'message' => 'Use at least 8 characters with letters and numbers.'], 422);
        }
        $n = DB::table('player_registration')->where('id', $id)->update(['password_hash' => app('hash')->make($new), 'updated_at' => Carbon::now()->toDateTimeString()]);
        return $n
            ? response()->json(['status' => true, 'message' => 'Password reset. Share the new password with the player privately.'])
            : response()->json(['status' => false, 'message' => 'Player not found'], 404);
    }
}

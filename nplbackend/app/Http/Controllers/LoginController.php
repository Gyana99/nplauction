<?php

namespace App\Http\Controllers;

use App\Support\Jwt;
use App\Support\LoginThrottle;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Staff login (organisers, team owners, viewers) from the `admin` table.
 * Passwords are bcrypt hashes (see `php artisan npl:hash-passwords`).
 * Response keeps the old shape (status / message / data.id|userId|rollid) and adds a JWT.
 */
class LoginController extends Controller
{
    public function login(Request $request)
    {
        $user = trim((string) $request->input('userid'));
        $pass = (string) $request->input('password');

        if ($user === '' || $pass === '') {
            return response()->json(['status' => false, 'message' => 'User ID and password required'], 422);
        }

        $key = LoginThrottle::key('staff', $user, $request->ip());
        if (LoginThrottle::tooMany($key)) {
            return LoginThrottle::response();
        }

        $row = DB::table('admin')->where('userId', $user)->first(['id', 'userId', 'password', 'password_scheme', 'rollid', 'team_id']);
        $hash = app('hash');
        $ok = false;
        if ($row) {
            if (($row->password_scheme ?? null) === 'runcount') {
                // Account migrated from Run Count: bcrypt of base64(sha256(password)). Verify, then switch to the NPL hash.
                $ok = password_verify(base64_encode(hash('sha256', $pass, true)), $row->password);
                if ($ok) {
                    DB::table('admin')->where('id', $row->id)->update(['password' => $hash->make($pass), 'password_scheme' => null]);
                }
            } elseif (password_get_info($row->password)['algo'] !== null) {
                $ok = $hash->check($pass, $row->password);
            } else {
                // Legacy plain-text row that was not migrated yet: compare safely, then upgrade it to a hash.
                $ok = hash_equals((string) $row->password, $pass);
                if ($ok) {
                    DB::table('admin')->where('id', $row->id)->update(['password' => $hash->make($pass)]);
                }
            }
        }

        if (!$ok) {
            LoginThrottle::hit($key);
            return response()->json(['status' => false, 'message' => 'Invalid credentials'], 401);
        }
        LoginThrottle::clear($key);

        $jwt = Jwt::issue((int) $row->id, (string) $row->rollid, ['name' => $row->userId, 'team' => (int) $row->team_id]);

        return response()->json([
            'status' => true,
            'message' => 'Login successful',
            'data' => ['id' => $row->id, 'userId' => $row->userId, 'rollid' => $row->rollid, 'team_id' => $row->team_id],
            'token' => $jwt['token'],
            'expires_in' => $jwt['expires_in'],
            'expires_at' => $jwt['expires_at'],
        ]);
    }

    /** POST /me — who the current staff token belongs to. */
    public function me(Request $request)
    {
        $c = $request->attributes->get('auth');
        $row = DB::table('admin')->where('id', (int) $c->sub)->first(['id', 'userId', 'rollid', 'team_id']);
        return $row
            ? response()->json(['status' => true, 'data' => $row])
            : response()->json(['status' => false, 'message' => 'Account no longer exists'], 401);
    }
}

<?php

namespace App\Http\Middleware;

use App\Support\Jwt;
use Closure;

/**
 * Requires a valid Bearer token and (optionally) one of the given roles.
 *
 * Route usage:  'middleware' => 'jwt'            any logged-in user
 *               'middleware' => 'jwt:1'          organiser
 *               'middleware' => 'jwt:1,2'        organiser or team owner
 *               'middleware' => 'jwt:player'     a registered player
 *
 * For staff tokens the identity fields older endpoints read from the body
 * (adminid / teamid / admin) are overwritten with the token's subject, so a
 * client cannot act as another user by editing the request.
 */
class JwtAuth
{
    public function handle($request, Closure $next, ...$roles)
    {
        $header = (string) $request->header('Authorization', '');
        $token = str_starts_with($header, 'Bearer ') ? substr($header, 7) : null;
        $claims = Jwt::decode($token);

        if (!$claims) {
            return response()->json(['status' => false, 'message' => 'Please log in again.', 'code' => 'unauthenticated'], 401);
        }
        if ($roles && !in_array((string) $claims->role, $roles, true)) {
            return response()->json(['status' => false, 'message' => 'You do not have permission to do this.', 'code' => 'forbidden'], 403);
        }

        $request->attributes->set('auth', $claims);
        if ($claims->role !== 'player') {
            $request->merge(['adminid' => (int) $claims->sub, 'teamid' => (int) $claims->sub, 'admin' => (int) $claims->sub, 'created_by' => (int) $claims->sub]);
        }

        return $next($request);
    }
}

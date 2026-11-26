<?php

namespace App\Support;

use Illuminate\Support\Facades\Cache;

/** Simple brute-force protection: 5 failed logins per user+IP per 15 minutes. */
class LoginThrottle
{
    private const MAX = 5;
    private const WINDOW_SECONDS = 900;

    public static function key(string $scope, string $login, ?string $ip): string
    {
        return 'login:' . $scope . ':' . sha1(strtolower(trim($login)) . '|' . $ip);
    }

    public static function tooMany(string $key): bool
    {
        return (int) Cache::get($key, 0) >= self::MAX;
    }

    public static function hit(string $key): void
    {
        $n = (int) Cache::get($key, 0) + 1;
        Cache::put($key, $n, self::WINDOW_SECONDS);
    }

    public static function clear(string $key): void
    {
        Cache::forget($key);
    }

    public static function response()
    {
        return response()->json([
            'status' => false,
            'message' => 'Too many failed attempts. Please wait 15 minutes and try again.',
            'code' => 'throttled',
        ], 429);
    }
}

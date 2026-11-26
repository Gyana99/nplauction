<?php

namespace App\Support;

use Firebase\JWT\JWT as FirebaseJwt;
use Firebase\JWT\Key;

/**
 * HS256 JSON Web Tokens for staff (role 0/1/2 from admin.rollid) and players (role "player").
 * Claims: sub (admin.id or player id), role, name, team (staff only), iat, exp, iss.
 */
class Jwt
{
    private const ALG = 'HS256';
    private const ISSUER = 'npl-api';

    public static function issue(int $sub, string $role, array $extra = [], ?int $ttlMinutes = null): array
    {
        $ttl = $ttlMinutes ?? (int) env('JWT_TTL_MINUTES', 480);
        $now = time();
        $claims = array_merge($extra, [
            'iss' => self::ISSUER,
            'sub' => $sub,
            'role' => $role,
            'iat' => $now,
            'exp' => $now + $ttl * 60,
        ]);

        return [
            'token' => FirebaseJwt::encode($claims, self::secret(), self::ALG),
            'expires_in' => $ttl * 60,
            'expires_at' => date('c', $claims['exp']),
        ];
    }

    /** Returns the claims, or null when the token is missing, malformed, tampered or expired. */
    public static function decode(?string $token): ?object
    {
        if (!$token) {
            return null;
        }
        try {
            FirebaseJwt::$leeway = 30;
            $claims = FirebaseJwt::decode($token, new Key(self::secret(), self::ALG));
            return ($claims->iss ?? null) === self::ISSUER ? $claims : null;
        } catch (\Throwable $e) {
            return null;
        }
    }

    private static function secret(): string
    {
        $secret = (string) env('JWT_SECRET', '');
        if (strlen($secret) < 32) {
            throw new \RuntimeException('JWT_SECRET is missing or too short. Set it in nplbackend/.env.');
        }
        return $secret;
    }
}

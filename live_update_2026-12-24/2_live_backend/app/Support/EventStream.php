<?php

namespace App\Support;

use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Server-Sent Events for a versioned state: sends it now (or only when it is newer than $since) and again on every
 * change for SECONDS, with a heartbeat comment so proxies keep the connection open. The browser then reconnects.
 */
class EventStream
{
    private const SECONDS = 25;
    private const CHECK_MS = 400;

    public static function respond(int $since, callable $version, callable $payload): StreamedResponse
    {
        return new StreamedResponse(function () use ($since, $version, $payload) {
            @set_time_limit(self::SECONDS + 15);
            @ini_set('zlib.output_compression', '0');
            while (ob_get_level() > 0) @ob_end_flush();

            $send = function (string $chunk) {
                echo $chunk;
                @flush();
            };
            // Reconnect after 1 s; 2 KB padding gets past buffers in some servers / browsers.
            $send("retry: 1000\n:" . str_repeat(' ', 2048) . "\n\n");

            $last = $since;
            $end = microtime(true) + self::SECONDS;
            $beat = microtime(true);
            while (microtime(true) < $end && !connection_aborted()) {
                $v = $version();
                if ($v !== $last) {
                    $last = $v;
                    $send("id: {$v}\nevent: state\ndata: " . json_encode($payload()) . "\n\n");
                    $beat = microtime(true);
                } elseif (microtime(true) - $beat > 10) {
                    $send(": ping\n\n");
                    $beat = microtime(true);
                }
                usleep(self::CHECK_MS * 1000);
            }
        }, 200, [
            'Content-Type' => 'text/event-stream',
            'Cache-Control' => 'no-cache, no-store',
            'X-Accel-Buffering' => 'no',
            'Connection' => 'keep-alive',
        ]);
    }
}

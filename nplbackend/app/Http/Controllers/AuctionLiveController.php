<?php

namespace App\Http\Controllers;

use App\Support\AuctionLive;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Audience display for the auction.
 *  POST /auction/live           (organiser, auction manager) what is on the block now, pause, or { session } start / finish
 *  GET  /public/auction/live    read-only state (public fields only)
 *  GET  /public/auction/stream  the same as Server-Sent Events, pushed whenever it changes
 */
class AuctionLiveController extends Controller
{
    /** How long one stream request stays open; the browser reconnects by itself (EventSource). */
    private const STREAM_SECONDS = 25;
    private const CHECK_MS = 400;

    /**
     * { phase: 'bidding' | 'idle', player_id?, bid?, team_id?, paused? }
     * SOLD and UNSOLD are never set here: the server sets them when the sale / unsold is recorded.
     */
    public function update(Request $request)
    {
        $phase = (string) $request->input('phase', 'bidding');
        if (!in_array($phase, ['bidding', 'idle'], true)) {
            return response()->json(['status' => false, 'message' => 'Phase must be bidding or idle.'], 422);
        }
        $paused = filter_var($request->input('paused', false), FILTER_VALIDATE_BOOLEAN);
        $by = (int) $request->input('admin', 0) ?: null;

        // Start / finish the whole auction. Finishing clears the block and the pause.
        if ($request->has('session')) {
            $session = (string) $request->input('session');
            if (!in_array($session, AuctionLive::SESSIONS, true)) {
                return response()->json(['status' => false, 'message' => 'Session must be not_started, live or completed.'], 422);
            }
            $clear = $session === 'live' ? [] : ['phase' => 'idle', 'player_id' => null, 'bid' => null, 'team_id' => null, 'paused' => 0];
            return $this->ok(AuctionLive::set(['session' => $session] + $clear, $by));
        }

        // Pause / resume only: keep what is on screen (including a SOLD / UNSOLD result).
        if ($request->boolean('pause_only')) {
            return $this->ok(AuctionLive::set(['paused' => $paused], $by));
        }

        if ($phase === 'idle') {
            return $this->ok(AuctionLive::set(['phase' => 'idle', 'player_id' => null, 'bid' => null, 'team_id' => null, 'paused' => $paused], $by));
        }

        $playerId = (int) $request->input('player_id');
        $player = DB::table('player_registration')->where('id', $playerId)->first(['id', 'status', 'auction_status', 'base_price']);
        if (!$player || (int) $player->status !== 1) {
            return response()->json(['status' => false, 'message' => 'Approved player not found.'], 404);
        }
        if ($player->auction_status === 'sold') {
            return response()->json(['status' => false, 'message' => 'This player has already been sold.'], 409);
        }
        $bid = $request->input('bid');
        if ($bid !== null && (!is_numeric($bid) || (int) $bid < 0 || (int) $bid > 100000000)) {
            return response()->json(['status' => false, 'message' => 'Invalid bid amount.'], 422);
        }
        $teamId = $request->input('team_id');
        if ($teamId !== null && $teamId !== '') {
            $teamId = (int) $teamId;
            if (!DB::table('team')->where('id', $teamId)->exists()) {
                return response()->json(['status' => false, 'message' => 'Team not found.'], 404);
            }
        } else {
            $teamId = null;
        }

        return $this->ok(AuctionLive::set([
            'phase' => 'bidding', 'player_id' => $playerId, 'bid' => $bid !== null ? (int) $bid : (int) $player->base_price,
            'team_id' => $teamId, 'paused' => $paused,
        ], $by));
    }

    public function show()
    {
        return response()->json(['status' => true, 'data' => AuctionLive::payload()])
            ->header('Cache-Control', 'no-store');
    }

    /**
     * Sends the state now (or only when it is newer than ?v= / Last-Event-ID) and again on every change,
     * for STREAM_SECONDS, with a heartbeat comment so proxies keep the connection open.
     */
    public function stream(Request $request)
    {
        $since = (int) ($request->header('Last-Event-ID') ?? $request->query('v', -1));

        return new StreamedResponse(function () use ($since) {
            @set_time_limit(self::STREAM_SECONDS + 15);
            @ini_set('zlib.output_compression', '0');
            while (ob_get_level() > 0) @ob_end_flush();

            $send = function (string $chunk) {
                echo $chunk;
                @flush();
            };
            // Reconnect after 1 s; 2 KB padding gets past buffers in some servers / browsers.
            $send("retry: 1000\n:" . str_repeat(' ', 2048) . "\n\n");

            $last = $since;
            $end = microtime(true) + self::STREAM_SECONDS;
            $beat = microtime(true);
            while (microtime(true) < $end && !connection_aborted()) {
                $v = AuctionLive::version();
                if ($v !== $last) {
                    $last = $v;
                    $send("id: {$v}\nevent: state\ndata: " . json_encode(AuctionLive::payload()) . "\n\n");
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

    private function ok(int $version)
    {
        return response()->json(['status' => true, 'version' => $version]);
    }
}

<?php

namespace App\Http\Controllers;

use App\Support\AuctionLive;
use App\Support\AuctionPool;
use App\Support\EventStream;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Audience display for the auction.
 *  POST /auction/live           (organiser, auction manager) what is on the block now, pause, or { session } start / finish
 *  GET  /public/auction/live    read-only state (public fields only)
 *  GET  /public/auction/stream  the same as Server-Sent Events, pushed whenever it changes
 */
class AuctionLiveController extends Controller
{
    /**
     * { phase: 'bidding' | 'idle', player_id?, bid?, team_id?, paused? }
     * SOLD and UNSOLD are never set here: the server sets them when the sale / unsold is recorded.
     * Only one player at a time: while one is being auctioned another is refused (409). Once the season has player
     * categories, players are put up through POST /auction-pool/start and only their bids are sent here.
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
            return AuctionPool::locked(function ($live, $active) use ($session, $clear, $by) {
                if ($clear && $active) $this->cancelled($live, $active, $by);
                return $this->ok(AuctionLive::set(['session' => $session] + $clear, $by));
            });
        }

        // Pause / resume only: keep what is on screen (including a SOLD / UNSOLD result).
        if ($request->boolean('pause_only')) {
            return $this->ok(AuctionLive::set(['paused' => $paused], $by));
        }

        if ($phase === 'idle') {
            return AuctionPool::locked(function ($live, $active) use ($paused, $by) {
                if ($active) $this->cancelled($live, $active, $by);
                return $this->ok(AuctionLive::set(['phase' => 'idle', 'player_id' => null, 'bid' => null, 'team_id' => null, 'paused' => $paused], $by));
            });
        }

        return AuctionPool::locked(fn ($live, $active) => $this->bidding($request, $active, $paused, $by));
    }

    private function bidding(Request $request, ?object $active, bool $paused, ?int $by)
    {
        $playerId = (int) $request->input('player_id');
        $player = DB::table('player_registration')->where('id', $playerId)->first(['id', 'status', 'auction_status', 'base_price']);
        if (!$player || (int) $player->status !== 1) {
            return response()->json(['status' => false, 'message' => 'Approved player not found.'], 404);
        }
        if ($player->auction_status === 'sold') {
            return response()->json(['status' => false, 'message' => 'This player has already been sold.'], 409);
        }
        if ($active && (int) $active->id !== $playerId) {
            return response()->json(['status' => false, 'message' => AuctionPool::busy($active)], 409);
        }
        if (!$active && AuctionPool::inUse()) {
            return response()->json(['status' => false, 'message' => 'This player is not being auctioned. Choose the player from the auction pool.'], 409);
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

    /** The state now (or only when it is newer than ?v= / Last-Event-ID) and again on every change. */
    public function stream(Request $request)
    {
        $since = (int) ($request->header('Last-Event-ID') ?? $request->query('v', -1));

        return EventStream::respond($since, [AuctionLive::class, 'version'], [AuctionLive::class, 'payload']);
    }

    /** Taken off the block without a result: kept in the audit log with the bid that was standing. */
    private function cancelled(object $live, object $active, ?int $by): void
    {
        AuctionPool::audit('auction_cancelled', $by, (int) $active->id, null, ['bid' => $live->bid === null ? null : (int) $live->bid, 'team_id' => $live->team_id]);
    }

    private function ok(int $version)
    {
        return response()->json(['status' => true, 'version' => $version]);
    }
}

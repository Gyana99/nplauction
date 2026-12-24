<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Facades\DB;
use Carbon\Carbon;
use Illuminate\Support\Facades\File;
use App\Support\Settings;
use App\Support\AuctionLive;
use App\Support\AuctionPool;
use App\Support\AuctionPresentation;
use App\Support\ImageStore;

class TeamController extends Controller
{


    public function addteam(Request $request)
    {
        // ✅ VALIDATION
        $validator = Validator::make($request->all(), [
            'team_name'    => 'required|string|max:100',
            'short_name'   => 'required|string|max:50',
            'woner_name'   => 'required|string|max:200',
            'logo'         => 'required|string',
            'woner_image'  => 'required|string',
        ] + self::PROFILE_RULES);

        if ($validator->fails()) {
            return response()->json([
                'status' => false,
                'message' => $validator->errors()->first(),
                'errors' => $validator->errors()
            ], 422);
        }

        // ✅ SAVE LOGO AND OWNER IMAGES
        $logo = ImageStore::saveDataUrl($request->logo, 'logo');
        if (!$logo['ok']) return $this->imageError('logo', 'Team logo: ' . $logo['error']);
        $owner = ImageStore::saveDataUrl($request->woner_image, 'owner');
        if (!$owner['ok']) {
            ImageStore::delete($logo['file'], 'logo');
            return $this->imageError('woner_image', 'Owner photo: ' . $owner['error']);
        }

        // ✅ INSERT INTO DATABASE
        $team = DB::table('team')->insert([
            'team_name'   => $request->team_name,
            'short_name'  => $request->short_name,
            'woner_name'  => $request->woner_name,
            'logo'        => $logo['file'],
            'woner_image' => $owner['file'],
            'status'      => 1,
            'created_at'  => Carbon::now()->toDateTimeString(),
            'created_by'  => $request->created_by,
        ] + $this->profile($request) + ['display_order' => 1 + (int) DB::table('team')->max('display_order')]);
        AuctionPresentation::contentChanged();

        return response()->json([
            'status' => true,
            'message' => 'Team added successfully'
        ]);
    }
    public function viewTeam()
    {
        $teams = DB::table('team')
            ->orderBy('display_order')
            ->orderBy('id')
            ->get();

        return response()->json([
            'status' => true,
            'data' => $teams
        ], 200);
    }
    public function updateTeam(Request $request)
    {
        // 🔹 Find existing team
        $team = DB::table('team')->where('id', $request->id)->first();

        if (!$team) {
            return response()->json([
                'status' => false,
                'message' => 'Team not found'
            ], 404);
        }

        $validator = Validator::make($request->all(), [
            'team_name'  => 'required|string|max:100',
            'short_name' => 'required|string|max:50',
            'woner_name' => 'required|string|max:200',
        ] + self::PROFILE_RULES);
        if ($validator->fails()) {
            return response()->json(['status' => false, 'message' => $validator->errors()->first(), 'errors' => $validator->errors()], 422);
        }

        /* =============================
       HANDLE LOGO
            ============================== */
        $logo = $team->logo;

        if ($request->logo && str_contains($request->logo, 'base64')) {
            $img = ImageStore::saveDataUrl($request->logo, 'logo');
            if (!$img['ok']) return $this->imageError('logo', 'Team logo: ' . $img['error']);
            $logo = $img['file'];
        }

        /* =============================
            HANDLE OWNER IMAGE
            ============================== */
        $ownerImage = $team->woner_image;

        if ($request->woner_image && str_contains($request->woner_image, 'base64')) {
            $img = ImageStore::saveDataUrl($request->woner_image, 'owner');
            if (!$img['ok']) return $this->imageError('woner_image', 'Owner photo: ' . $img['error']);
            $ownerImage = $img['file'];
        }

        /* =============================
            UPDATE DATABASE
            ============================== */
        DB::table('team')->where('id', $request->id)->update([
            'team_name'   => $request->team_name,
            'short_name'  => $request->short_name,
            'woner_name'  => $request->woner_name,
            'logo'        => $logo,
            'woner_image' => $ownerImage,
            'updated_at'  => Carbon::now()->toDateTimeString(),
            'created_by'  => $request->created_by,
        ] + $this->profile($request));
        AuctionPresentation::contentChanged();

        return response()->json([
            'status' => true,
            'message' => 'Team updated successfully'
        ]);
    }
    public function giveAmount(Request $request)
    {
        $input = $request->all();
        // return $input['id'];
        //✅ Validate request
        // $request->validate([
        //     'id' => 'required|integer|exists:teams,id'
        // ]);

        // 🔎 Get team
        $team = DB::table('team')->where('id', $request->id)->first();

        if (!$team) {
            return response()->json([
                'status' => false,
                'message' => 'Team not found'
            ], 404);
        }

        // ✅ Update amount status
        DB::table('team')->where('id', $input['id'])->update([
            'amount_status' => 1,
            'amount' => Settings::int('team_purse'),
            'created_by' => $input['created_by'],
            'updated_at' => Carbon::now()->toDateTimeString()
        ]);

        return response()->json([
            'status' => true,
            'message' => 'Amount given successfully'
        ]);
    }

    /** Optional presentation details of a team (all may be left out by older clients). */
    private const PROFILE_RULES = [
        'owner_designation'    => 'nullable|string|max:80',
        'tagline'              => 'nullable|string|max:160',
        'theme_color'          => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
        'display_order'        => 'nullable|integer|min:0|max:9999',
        'show_in_presentation' => 'nullable|boolean',
    ];

    /** Only the fields that were sent, so older clients never clear them. */
    private function profile(Request $request): array
    {
        $data = [];
        foreach (['owner_designation', 'tagline', 'theme_color'] as $f) {
            if ($request->has($f)) $data[$f] = trim((string) $request->input($f)) ?: null;
        }
        if ($request->filled('display_order')) $data['display_order'] = (int) $request->input('display_order');
        if ($request->filled('show_in_presentation')) $data['show_in_presentation'] = (int) $request->boolean('show_in_presentation');
        return $data;
    }

    private function imageError(string $field, string $message)
    {
        return response()->json(['status' => false, 'message' => $message, 'errors' => [$field => [$message]]], 422);
    }

    public function mypointandhistry(Request $request)
    {
        $id = $request->input('adminid');

        // 1️⃣ Get team_id directly
        $teamId = DB::table('admin')
            ->where('id', $id)
            ->value('team_id');

        if (!$teamId) {
            return response()->json([
                'status' => false,
                'message' => 'Admin or Team not found'
            ], 404);
        }

        $team = DB::table('team')->where('id', $teamId)->first(['id', 'team_name', 'short_name', 'logo', 'amount']);

        // Players actually bought by this team (auction_status = sold). Explicit columns: never send password hashes.
        $totalPlayers = DB::table('player_registration')
            ->where('team', $teamId)
            ->where('status', 1)
            ->where('auction_status', 'sold')
            ->orderByDesc('occupied_price')
            ->get([
                'id', 'registration_no', 'name', 'age', 'photo', 'type_of_player', 'batting_style', 'bowling_style',
                'mobile_no', 'base_price', 'occupied_price', 'player_roll', 'team', 'status', 'auction_status', 'updated_at',
            ]);

        return response()->json([
            'status' => true,
            'amount' => $team->amount ?? 0,
            'team' => $team,
            'spent' => (int) $totalPlayers->sum('occupied_price'),
            'squad_max' => Settings::int('squad_max'),
            'squad_min' => Settings::int('squad_min'),
            'total_players' => $totalPlayers
        ], 200);
    }
    // public function assignRole(Request $request)
    // {
    //     $input = $request->all();
    //     $id = $input['id'];
    //     $roll = $input['roll'];
    //     $teamid = $input['teamid'];
    //     $teamiddata = DB::table('admin')->where('id', $teamid)->first(['team_id']);
    //     $finalteamid = $teamiddata->team_id;
    //     $presentroll = DB::table('player_registration')
    //         ->where('team', $finalteamid)
    //         ->where('player_roll', $roll)
    //         ->first();
    //         //return $rolldata?'t':'f';
    //     if (!$presentroll) {
    //         DB::table('player_registration')
    //             ->where('id', $id)
    //             ->update([
    //                 'player_roll'=> $roll
    //             ]);
    //     }
    // }

    public function assignRole(Request $request)
    {
        DB::beginTransaction();

        try {
            $playerId = $request->input('id');        // player_registration.id
            $role     = $request->input('roll');      // C | VC | WK | C,WK | VC,WK
            $adminId  = $request->input('teamid');    // admin.id

            /* 1️⃣ Get team_id */
            $teamId = DB::table('admin')
                ->where('id', $adminId)
                ->value('team_id');

            if (!$teamId) {
                return response()->json([
                    'status' => false,
                    'message' => 'Invalid team'
                ], 404);
            }

            /* 2️⃣ Validate player */
            $player = DB::table('player_registration')
                ->where('id', $playerId)
                ->where('team', $teamId)
                ->first();

            if (!$player) {
                return response()->json([
                    'status' => false,
                    'message' => 'Player not found in this team'
                ], 404);
            }

            /* 3️⃣ Parse incoming role */
            $roles = explode(',', $role); // e.g. ['C','WK']

            $hasC  = in_array('C', $roles);
            $hasVC = in_array('VC', $roles);
            $hasWK = in_array('WK', $roles);

            /* =========================
           FULL RESET OLD ROLE HOLDERS
        ========================== */

            if ($hasC) {
                DB::table('player_registration')
                    ->where('team', $teamId)
                    ->where('player_roll', 'like', '%C%')
                    ->update(['player_roll' => 'P']);
            }

            if ($hasVC) {
                DB::table('player_registration')
                    ->where('team', $teamId)
                    ->where('player_roll', 'like', '%VC%')
                    ->update(['player_roll' => 'P']);
            }

            if ($hasWK) {
                DB::table('player_registration')
                    ->where('team', $teamId)
                    ->where('player_roll', 'like', '%WK%')
                    ->update(['player_roll' => 'P']);
            }

            /* =========================
           ASSIGN NEW ROLE
        ========================== */

            DB::table('player_registration')
                ->where('id', $playerId)
                ->update([
                    'player_roll' => $role   // EXACT role from dropdown
                ]);

            DB::commit();

            return response()->json([
                'status' => true,
                'message' => 'Role updated successfully',
                'player_id' => $playerId,
                'role' => $role
            ]);
        } catch (\Exception $e) {
            DB::rollBack();

            return response()->json([
                'status' => false,
                'message' => 'Role update failed',
                'error' => $e->getMessage()
            ]);
        }
    }
    public function deletePlyer(Request $request)
    {

        DB::beginTransaction();

        try {

            // 🔹 Get player first
            $player = DB::table('player_registration')
                ->where('id', $request->id)
                ->first();

            if (!$player) {
                DB::rollBack();
                return response()->json([
                    'status' => false,
                    'message' => 'Player not found'
                ]);
            }

            // 🔹 Delete photo if exists
            if (!empty($player->photo)) {

                $photoPath = storage_path('uploads/playerimage/' . $player->photo);

                if (File::exists($photoPath)) {
                    File::delete($photoPath);
                }
            }

            // 🔹 Delete DB record
            DB::table('player_registration')
                ->where('id', $request->id)
                ->delete();

            DB::commit();

            return response()->json([
                'status' => true,
                'message' => 'Player and photo deleted successfully'
            ]);
        } catch (\Exception $e) {

            DB::rollBack();

            return response()->json([
                'status' => false,
                'message' => 'Failed to delete player',
                'error' => $e->getMessage()
            ]);
        }
    }

    /**
     * Sell a player to a team (auction hammer).
     * Checks: player approved and not already sold, team exists, bid >= base price,
     * team can afford the bid, squad not full. Logged in bid_history.
     */
    function updateBiding(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'player_id'  => 'required|integer|min:1',
            'team_id'    => 'required|integer|min:1',
            'bid_amount' => 'required|integer|min:1',
        ], [
            'team_id.min' => 'Please select a team.',
        ]);
        if ($validator->fails()) {
            return response()->json(['status' => false, 'message' => $validator->errors()->first(), 'errors' => $validator->errors()], 422);
        }

        $playerId  = (int) $request->player_id;
        $teamId    = (int) $request->team_id;
        $bidAmount = (int) $request->bid_amount;
        $adminId   = (int) $request->input('admin', 0) ?: null;

        AuctionLive::ensureTable();
        DB::beginTransaction();
        try {
            $live = AuctionPool::lockLive();
            $player = DB::table('player_registration')->where('id', $playerId)->lockForUpdate()->first();
            if (!$player) {
                DB::rollBack();
                return response()->json(['status' => false, 'message' => 'Player not found'], 404);
            }
            if ((int) $player->status !== 1) {
                DB::rollBack();
                return response()->json(['status' => false, 'message' => 'Only approved players can be auctioned.'], 422);
            }
            if ($player->auction_status === 'sold' || (int) $player->occupied_price > 0) {
                DB::rollBack();
                return response()->json(['status' => false, 'message' => $player->name . ' has already been sold.'], 409);
            }
            if ($blocked = AuctionPool::resultBlocked($live, $playerId)) {
                DB::rollBack();
                return response()->json(['status' => false, 'message' => $blocked], 409);
            }

            $team = DB::table('team')->where('id', $teamId)->lockForUpdate()->first();
            if (!$team) {
                DB::rollBack();
                return response()->json(['status' => false, 'message' => 'Team not found'], 404);
            }
            if ($bidAmount < (int) $player->base_price) {
                DB::rollBack();
                return response()->json(['status' => false, 'message' => 'Bid must be at least the base price (' . $player->base_price . ').'], 422);
            }
            if ($bidAmount > (int) $team->amount) {
                DB::rollBack();
                return response()->json(['status' => false, 'message' => $team->team_name . ' only has ' . $team->amount . ' points left.'], 422);
            }
            $squadMax = Settings::int('squad_max');
            $squad = DB::table('player_registration')->where('team', $teamId)->where('auction_status', 'sold')->count();
            if ($squad >= $squadMax) {
                DB::rollBack();
                return response()->json(['status' => false, 'message' => $team->team_name . ' already has a full squad (' . $squadMax . ').'], 422);
            }

            DB::table('team')->where('id', $teamId)->update(['amount' => (int) $team->amount - $bidAmount]);
            DB::table('player_registration')->where('id', $playerId)->update([
                'occupied_price' => $bidAmount,
                'team'           => $teamId,
                'status'         => 1,
                'auction_status' => 'sold',
                'updated_at'     => Carbon::now()->toDateTimeString(),
                'updated_by'     => $adminId ?? 0,
            ]);
            DB::table('bid_history')->insert([
                'player_id' => $playerId, 'team_id' => $teamId, 'amount' => $bidAmount,
                'action' => 'sold', 'created_by' => $adminId,
            ] + AuctionPool::attempt($playerId, $player->base_price));
            // Before the commit: the auction stays locked until the screens show this result.
            AuctionLive::sold($playerId, $teamId, $bidAmount, $adminId);
            DB::commit();

            return response()->json([
                'status' => true,
                'message' => 'Player sold successfully',
                'data' => [
                    'player_id'        => $player->id,
                    'player_name'      => $player->name,
                    'team_id'          => $team->id,
                    'team_name'        => $team->team_name,
                    'bid_amount'       => $bidAmount,
                    'team_amount_left' => (int) $team->amount - $bidAmount,
                ]
            ], 200);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['status' => false, 'message' => 'Auction failed', 'error' => $e->getMessage()], 500);
        }
    }

    /** Player went to auction but no team bought them. */
    function markUnsold(Request $request)
    {
        $id = (int) $request->input('player_id');
        AuctionLive::ensureTable();
        return DB::transaction(function () use ($id, $request) {
            $live = AuctionPool::lockLive();
            $player = DB::table('player_registration')->where('id', $id)->lockForUpdate()->first();
            if (!$player || (int) $player->status !== 1) {
                return response()->json(['status' => false, 'message' => 'Approved player not found'], 404);
            }
            if ($player->auction_status === 'sold') {
                return response()->json(['status' => false, 'message' => 'Player is already sold; undo the sale first.'], 409);
            }
            if ($blocked = AuctionPool::resultBlocked($live, $id)) {
                return response()->json(['status' => false, 'message' => $blocked], 409);
            }
            DB::table('player_registration')->where('id', $id)->update(['auction_status' => 'unsold', 'updated_at' => Carbon::now()->toDateTimeString()]);
            DB::table('bid_history')->insert(['player_id' => $id, 'action' => 'unsold', 'created_by' => (int) $request->input('admin', 0) ?: null]
                + AuctionPool::attempt($id, $player->base_price));
            AuctionLive::unsold($id, (int) $request->input('admin', 0) ?: null);

            return response()->json(['status' => true, 'message' => $player->name . ' marked unsold']);
        });
    }

    /** Reverse a sale: refund the team purse and put the player back in the pool. */
    function undoSale(Request $request)
    {
        $id = (int) $request->input('player_id');
        AuctionLive::ensureTable();
        DB::beginTransaction();
        try {
            AuctionPool::lockLive();
            $player = DB::table('player_registration')->where('id', $id)->lockForUpdate()->first();
            if (!$player || $player->auction_status !== 'sold') {
                DB::rollBack();
                return response()->json(['status' => false, 'message' => 'This player has not been sold.'], 422);
            }
            DB::table('team')->where('id', $player->team)->increment('amount', (int) $player->occupied_price);
            DB::table('player_registration')->where('id', $id)->update([
                'occupied_price' => 0, 'team' => 0, 'auction_status' => null, 'player_roll' => 'P',
                'updated_at' => Carbon::now()->toDateTimeString(),
            ]);
            DB::table('playing_xi')->where('player_id', $id)->delete();
            DB::table('bid_history')->insert([
                'player_id' => $id, 'team_id' => $player->team, 'amount' => (int) $player->occupied_price,
                'action' => 'undo', 'created_by' => (int) $request->input('admin', 0) ?: null,
            ] + AuctionPool::attempt($id, $player->base_price));
            AuctionLive::saleUndone($id, (int) $request->input('admin', 0) ?: null);
            DB::commit();
            return response()->json(['status' => true, 'message' => 'Sale of ' . $player->name . ' reversed']);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['status' => false, 'message' => 'Undo failed', 'error' => $e->getMessage()], 500);
        }
    }

    /** Recent auction log (newest first). */
    function bidHistory(Request $request)
    {
        $rows = DB::table('bid_history as b')
            ->leftJoin('player_registration as p', 'p.id', '=', 'b.player_id')
            ->leftJoin('team as t', 't.id', '=', 'b.team_id')
            ->orderByDesc('b.id')
            ->limit(min(200, max(1, (int) $request->input('limit', 50))))
            ->get(['b.id', 'b.player_id', 'p.name as player_name', 'b.team_id', 't.team_name', 'b.amount', 'b.action', 'b.created_at']);

        return response()->json(['status' => true, 'data' => $rows]);
    }
}

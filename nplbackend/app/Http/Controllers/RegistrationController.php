<?php

namespace App\Http\Controllers;

use App\Support\ImageStore;
use App\Support\Settings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Support\Str;
use Exception;
use Carbon\Carbon;
use Illuminate\Support\Facades\File;

class RegistrationController extends Controller
{
    public const PLAYER_TYPES = ['Batsman', 'Bowler', 'All-Rounder', 'Wicket Keeper'];
    public const BATTING_STYLES = ['Right Handed', 'Left Handed'];
    public const BOWLING_STYLES = ['Right Arm Fast', 'Left Arm Fast', 'Right Arm Medium', 'Left Arm Medium', 'Right Arm Spin', 'Left Arm Spin', 'Not Applicable'];
    public const GENDERS = ['Male', 'Female', 'Other'];
    public const CATEGORIES = ['Senior', 'U-19', 'Icon'];
    public const AVAILABILITY = ['Full Season', 'Weekends Only', 'Partial'];

    /**
     * Public player registration.
     * Validates every field server-side, blocks duplicate mobile/email (409), stores the photo,
     * hashes the password and returns the new Player Registration ID (e.g. NPL26-0005).
     */
    public function registration(Request $request)
    {
        if (Settings::get('registration_open') !== '1') {
            return response()->json(['status' => false, 'message' => 'Registrations are closed.'], 403);
        }

        $mobile = '/^[6-9][0-9]{9}$/';
        $validator = Validator::make($request->all(), [
            'name'                => ['required', 'string', 'min:3', 'max:100', "regex:/^[A-Za-z][A-Za-z .'-]*$/"],
            'dob'                 => ['required', 'date_format:Y-m-d', 'before:today'],
            'gender'              => ['required', Rule::in(self::GENDERS)],
            'mobile_no'           => ['required', "regex:$mobile"],
            'whatsapp_no'         => ['required', "regex:$mobile"],
            'email'               => ['required', 'email', 'max:150'],
            'address'             => ['required', 'string', 'min:10', 'max:300'],
            'district'            => ['required', 'string', 'max:80'],
            'state'               => ['required', 'string', 'max:80'],
            'photo'               => ['required', 'string'],
            'type_of_player'      => ['required', Rule::in(self::PLAYER_TYPES)],
            'batting_style'       => ['required', Rule::in(self::BATTING_STYLES)],
            'bowling_style'       => ['required', Rule::in(self::BOWLING_STYLES)],
            'previous_team'       => ['nullable', 'string', 'max:100'],
            'previous_tournament' => ['nullable', 'string', 'max:150'],
            'prev_matches'        => ['nullable', 'integer', 'min:0', 'max:2000'],
            'prev_runs'           => ['nullable', 'integer', 'min:0', 'max:100000'],
            'highest_score'       => ['nullable', 'regex:/^[0-9]{1,3}\*?$/'],
            'batting_avg'         => ['nullable', 'numeric', 'min:0', 'max:500'],
            'prev_wickets'        => ['nullable', 'integer', 'min:0', 'max:5000'],
            'best_bowling'        => ['nullable', 'regex:/^[0-9]{1,2}\/[0-9]{1,3}$/'],
            'bowling_avg'         => ['nullable', 'numeric', 'min:0', 'max:500'],
            'experience'          => ['nullable', 'string', 'max:1000'],
            'category'            => ['nullable', Rule::in(array_merge([''], self::CATEGORIES))],
            'availability'        => ['required', Rule::in(self::AVAILABILITY)],
            'preferred_position'  => ['nullable', 'string', 'max:40'],
            'emergency_contact'   => ['required', "regex:$mobile"],
            'password'            => ['required', 'string', 'min:8', 'max:64', 'regex:/[A-Za-z]/', 'regex:/[0-9]/', 'confirmed'],
            'terms_accepted'      => ['accepted'],
        ], [
            'mobile_no.regex' => 'Enter a valid 10-digit Indian mobile number.',
            'whatsapp_no.regex' => 'Enter a valid 10-digit WhatsApp number.',
            'emergency_contact.regex' => 'Enter a valid 10-digit emergency contact number.',
            'password.regex' => 'Password must contain letters and numbers.',
            'terms_accepted.accepted' => 'You must accept the terms and conditions.',
        ]);
        if ($validator->fails()) {
            return response()->json(['status' => false, 'message' => $validator->errors()->first(), 'errors' => $validator->errors()], 422);
        }

        // Age rules come from settings.
        $age = Carbon::parse($request->input('dob'))->age;
        $minAge = Settings::int('min_age');
        $maxAge = Settings::int('max_age');
        if ($age < $minAge || $age > $maxAge) {
            $msg = "Players must be between {$minAge} and {$maxAge} years old.";
            return response()->json(['status' => false, 'message' => $msg, 'errors' => ['dob' => [$msg]]], 422);
        }

        // Duplicate registration check (rejected registrations may register again).
        $email = strtolower(trim($request->input('email')));
        $dupes = [];
        $active = fn () => DB::table('player_registration')->where('status', '!=', 2);
        if ($active()->where('mobile_no', $request->input('mobile_no'))->exists()) {
            $dupes['mobile_no'] = ['This mobile number is already registered.'];
        }
        if ($active()->whereRaw('LOWER(email) = ?', [$email])->exists()) {
            $dupes['email'] = ['This email address is already registered.'];
        }
        if ($dupes) {
            return response()->json(['status' => false, 'message' => 'You have already registered. Log in to check your status.', 'errors' => $dupes], 409);
        }

        $saved = ImageStore::saveDataUrl($request->input('photo'), 'playerimage');
        if (!$saved['ok']) {
            return response()->json(['status' => false, 'message' => $saved['error'], 'errors' => ['photo' => [$saved['error']]]], 422);
        }

        $nullIfEmpty = fn ($v) => ($v === '' || $v === null) ? null : $v;
        DB::beginTransaction();
        try {
            $now = Carbon::now()->toDateTimeString();
            $id = DB::table('player_registration')->insertGetId([
                'name'                => trim($request->input('name')),
                'mobile_no'           => $request->input('mobile_no'),
                'whatsapp_no'         => $request->input('whatsapp_no'),
                'email'               => $email,
                'address'             => trim($request->input('address')),
                'district'            => trim($request->input('district')),
                'state'               => $request->input('state'),
                'age'                 => $age,
                'dob'                 => $request->input('dob'),
                'gender'              => $request->input('gender'),
                'photo'               => $saved['file'],
                'base_price'          => Settings::int('default_base_price'),
                'type_of_player'      => $request->input('type_of_player'),
                'batting_style'       => $request->input('batting_style'),
                'bowling_style'       => $request->input('bowling_style'),
                'previous_team'       => $nullIfEmpty($request->input('previous_team')),
                'previous_tournament' => $nullIfEmpty($request->input('previous_tournament')),
                'prev_matches'        => $nullIfEmpty($request->input('prev_matches')),
                'prev_runs'           => $nullIfEmpty($request->input('prev_runs')),
                'highest_score'       => $nullIfEmpty($request->input('highest_score')),
                'batting_avg'         => $nullIfEmpty($request->input('batting_avg')),
                'prev_wickets'        => $nullIfEmpty($request->input('prev_wickets')),
                'best_bowling'        => $nullIfEmpty($request->input('best_bowling')),
                'bowling_avg'         => $nullIfEmpty($request->input('bowling_avg')),
                'experience'          => $nullIfEmpty($request->input('experience')),
                'category'            => $nullIfEmpty($request->input('category')),
                'availability'        => $request->input('availability'),
                'preferred_position'  => $nullIfEmpty($request->input('preferred_position')),
                'emergency_contact'   => $request->input('emergency_contact'),
                'password_hash'       => app('hash')->make($request->input('password')),
                'terms_accepted_at'   => $now,
                'status'              => 0,
                'created_at'          => $now,
            ]);
            $regNo = sprintf('NPL%02d-%04d', Settings::int('season_year') % 100, $id);
            DB::table('player_registration')->where('id', $id)->update(['registration_no' => $regNo]);
            DB::commit();
        } catch (Exception $e) {
            DB::rollBack();
            ImageStore::delete($saved['file'], 'playerimage');
            return response()->json(['status' => false, 'message' => 'Server error, please try again.', 'error' => $e->getMessage()], 500);
        }

        return response()->json([
            'status' => true,
            'message' => 'Registration submitted. Your status is Pending.',
            'registration_no' => $regNo,
            'data' => ['id' => $id, 'registration_no' => $regNo, 'name' => trim($request->input('name')), 'status' => 0],
        ], 201);
    }

    /** Reject a registration (status 2) with an optional reason shown to the player. */
    public function reject(Request $request)
    {
        $id = (int) $request->input('id');
        $player = DB::table('player_registration')->where('id', $id)->first();
        if (!$player) {
            return response()->json(['status' => false, 'message' => 'Player not found'], 404);
        }
        if ($player->auction_status === 'sold') {
            return response()->json(['status' => false, 'message' => 'A sold player cannot be rejected.'], 409);
        }
        DB::table('player_registration')->where('id', $id)->update([
            'status' => 2,
            'reject_reason' => mb_substr((string) $request->input('reason', ''), 0, 255) ?: null,
            'updated_at' => Carbon::now()->toDateTimeString(),
            'updated_by' => (int) $request->input('admin', 0),
        ]);
        return response()->json(['status' => true, 'message' => 'Player rejected']);
    }

    public function allPlayer()
    {
        try {
            // Fetch all players
            $players = DB::table('player_registration')->orderBy('created_at', 'DESC')
                ->orderBy('id', 'DESC')
                ->get()
                ->map(function ($p) {
                    unset($p->password_hash); // never send password hashes to any client
                    return $p;
                });

            return response()->json([
                'status'  => true,
                'message' => 'Players fetched successfully',
                'data'    => $players
            ], 200);
        } catch (\Exception $e) {

            return response()->json([
                'status'  => false,
                'message' => 'Something went wrong while fetching players.',
                'error'   => $e->getMessage()
            ], 500);
        }
    }
    public function accept(Request $request)
    {
        $id = $request->id;

        try {
            DB::beginTransaction();

            $update = DB::table('player_registration')
                ->where('id', $id)
                ->update(['status' => 1, 'reject_reason' => null]);

            if (!$update) {
                DB::rollBack();
                return response()->json([
                    'status'  => false,
                    'message' => 'Player not found or update failed.'
                ], 404);
            }

            DB::commit();

            return response()->json([
                'status'  => true,
                'message' => 'Player status updated successfully!'
            ], 200);
        } catch (\Exception $e) {

            DB::rollBack();

            return response()->json([
                'status'  => false,
                'message' => 'Something went wrong.',
                'error'   => $e->getMessage()
            ], 500);
        }
    }
    public function updatePlayer(Request $request)
    {


        DB::beginTransaction();

        try {

            // 1️⃣ Get existing player
            $player = DB::table('player_registration')
                ->where('id', $request->id)
                ->first();

            if (!$player) {
                DB::rollBack();
                return response()->json([
                    'status' => false,
                    'message' => 'Player not found'
                ], 404);
            }

            $photoName = $player->photo; // default old photo

            // 2️⃣ If new photo is sent → process it
            if (!empty($request->photo)) {

                if (!preg_match('/^data:(image\/[a-zA-Z]+);base64,(.*)$/', $request->photo, $matches)) {
                    return response()->json([
                        'status' => false,
                        'message' => 'Invalid image format'
                    ], 422);
                }

                $mime = $matches[1];
                $base64 = $matches[2];

                $allowed = [
                    'image/jpeg' => 'jpg',
                    'image/jpg'  => 'jpg',
                    'image/png'  => 'png'
                ];

                if (!isset($allowed[$mime])) {
                    return response()->json([
                        'status' => false,
                        'message' => 'Only JPG and PNG allowed'
                    ], 422);
                }

                // size check (5MB)
                $decodedLength = (int)(strlen($base64) * 3 / 4);
                if ($decodedLength > 5 * 1024 * 1024) {
                    return response()->json([
                        'status' => false,
                        'message' => 'Image exceeds 5MB'
                    ], 422);
                }

                $imageData = base64_decode($base64);

                $destinationDir = storage_path('uploads/playerimage');
                if (!is_dir($destinationDir)) {
                    mkdir($destinationDir, 0755, true);
                }

                // delete old photo
                if (!empty($player->photo)) {
                    $oldPath = $destinationDir . '/' . $player->photo;
                    if (File::exists($oldPath)) {
                        File::delete($oldPath);
                    }
                }

                // save new photo
                $photoName = time() . '_' . Str::random(8) . '.' . $allowed[$mime];
                file_put_contents($destinationDir . '/' . $photoName, $imageData);
            }

            // 3️⃣ Update DB
            DB::table('player_registration')
                ->where('id', $request->id)
                ->update([
                    'name' => $request->name,
                    'mobile_no' => $request->mobile_no,
                    'age' => $request->age,
                    'type_of_player' => $request->type_of_player,
                    'base_price' => $request->base_price,
                    'photo' => $photoName,
                    'updated_at' => Carbon::now()
                ]);

            DB::commit();

            return response()->json([
                'status' => true,
                'message' => 'Player updated successfully'
            ], 200);
        } catch (\Exception $e) {

            DB::rollBack();

            return response()->json([
                'status' => false,
                'message' => 'Server error',
                'error' => $e->getMessage()
            ], 500);
        }
    }
}

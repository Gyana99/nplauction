<?php

namespace App\Http\Controllers;

use App\Support\AuctionPresentation;
use App\Support\Branding;
use App\Support\ImageStore;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

/**
 *  GET  /public/branding  name, tagline, logo and favicon (null = built-in branding)
 *  POST /branding         organiser: { name, tagline, logo?, favicon?: data URL, remove_logo?, remove_favicon? }
 */
class BrandingController extends Controller
{
    public function show()
    {
        return response()->json(['status' => true, 'data' => Branding::get()])->header('Cache-Control', 'no-cache');
    }

    public function save(Request $request)
    {
        $v = Validator::make($request->all(), [
            'name' => ['nullable', 'string', 'max:100'],
            'tagline' => ['nullable', 'string', 'max:200'],
            'logo' => ['nullable', 'string'],
            'favicon' => ['nullable', 'string'],
        ]);
        if ($v->fails()) {
            return response()->json(['status' => false, 'message' => $v->errors()->first(), 'errors' => $v->errors()], 422);
        }

        $old = Branding::get();
        $data = [];
        if ($request->has('name')) $data['brand_name'] = trim((string) $request->input('name')) ?: null;
        if ($request->has('tagline')) $data['tagline'] = trim((string) $request->input('tagline')) ?: null;

        $saved = [];
        foreach (['logo', 'favicon'] as $field) {
            if ($request->input($field)) {
                $img = ImageStore::saveDataUrl($request->input($field), 'branding');
                if (!$img['ok']) {
                    foreach ($saved as $f) ImageStore::delete($f, 'branding');
                    return response()->json(['status' => false, 'message' => ucfirst($field) . ': ' . $img['error'], 'errors' => [$field => [$img['error']]]], 422);
                }
                $data[$field] = $saved[] = $img['file'];
            } elseif ($request->boolean("remove_$field")) {
                $data[$field] = null;
            }
        }

        $by = AuctionPresentation::adminId($request->input('admin'));
        DB::table('branding_settings')->updateOrInsert(['id' => 1], $data + ['updated_by' => $by]);
        foreach (['logo', 'favicon'] as $field) {
            if (array_key_exists($field, $data)) ImageStore::delete($old[$field], 'branding');
        }
        AuctionPresentation::contentChanged($by);

        return response()->json(['status' => true, 'message' => 'Branding saved', 'data' => Branding::get()]);
    }
}

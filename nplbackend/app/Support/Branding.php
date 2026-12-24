<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

/**
 * Tournament branding (one row in `branding_settings`). A null field means "not customised":
 * the apps then show the built-in NPL branding.
 */
class Branding
{
    public static function get(): array
    {
        try {
            $r = DB::table('branding_settings')->where('id', 1)->first();
        } catch (\Throwable $e) {
            // Migration not applied yet: the sites keep working with the built-in branding.
            app('log')->warning('branding_settings not readable: ' . $e->getMessage());
            $r = null;
        }
        return [
            'name' => $r->brand_name ?? null,
            'tagline' => $r->tagline ?? null,
            'logo' => $r->logo ?? null,
            'favicon' => $r->favicon ?? null,
        ];
    }
}

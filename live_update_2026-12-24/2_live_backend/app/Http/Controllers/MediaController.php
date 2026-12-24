<?php

namespace App\Http\Controllers;

use App\Support\ImageStore;

/**
 * Serves uploaded images from storage/uploads at the URL the Angular apps already use:
 *   {apiUrl}storage/uploads/{folder}/{file}
 * Only known folders and plain image file names are allowed (no path traversal).
 */
class MediaController extends Controller
{
    public function show(string $folder, string $file)
    {
        if (!in_array($folder, ImageStore::FOLDERS, true)
            || !preg_match('/^[A-Za-z0-9_.-]+\.(jpe?g|png|webp|svg|ico)$/i', $file)) {
            return response('Not found', 404);
        }
        $path = ImageStore::dir($folder) . DIRECTORY_SEPARATOR . $file;
        if (!is_file($path)) {
            return response('Not found', 404);
        }
        $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
        $headers = [];
        if ($ext === 'svg') {
            // Second line of defence next to SvgSanitizer: nothing inside the file can run or load.
            $headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox";
        }

        return response(file_get_contents($path), 200, $headers + [
            'Content-Type' => ImageStore::MIME[$ext],
            'Cache-Control' => 'public, max-age=604800',
            'X-Content-Type-Options' => 'nosniff',
            'Cross-Origin-Resource-Policy' => 'cross-origin',
        ]);
    }
}

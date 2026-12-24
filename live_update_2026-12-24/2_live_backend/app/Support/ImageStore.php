<?php

namespace App\Support;

use Illuminate\Support\Str;

/**
 * Saves base64 data-URL images under storage/uploads/{folder} and validates them properly
 * (real image content, allowed types per folder, size limit). All uploads live in one place so the
 * GET /storage/uploads/{folder}/{file} route can serve them.
 */
class ImageStore
{
    /** Folder => accepted types. SVG is cleaned by SvgSanitizer before it is stored. */
    private const TYPES = [
        'playerimage' => ['jpg', 'png'],
        'logo' => ['jpg', 'png', 'webp'],
        'owner' => ['jpg', 'png', 'webp'],
        'organiser' => ['jpg', 'png', 'webp'],
        'presentation' => ['jpg', 'png', 'webp'],
        'branding' => ['jpg', 'png', 'webp', 'svg', 'ico'],
    ];

    public const FOLDERS = ['playerimage', 'logo', 'owner', 'organiser', 'presentation', 'branding'];

    /** File extension => Content-Type used when serving. */
    public const MIME = [
        'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp',
        'svg' => 'image/svg+xml', 'ico' => 'image/x-icon',
    ];

    private const EXT = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/vnd.microsoft.icon' => 'ico'];

    /** Larger pictures would exhaust the memory of the screens that show them. */
    private const MAX_PIXELS = 50000000;

    public static function dir(string $folder): string
    {
        return storage_path('uploads' . DIRECTORY_SEPARATOR . $folder);
    }

    /**
     * @return array{ok: bool, file?: string, error?: string}
     */
    public static function saveDataUrl(?string $dataUrl, string $folder, ?int $maxMb = null): array
    {
        if (!in_array($folder, self::FOLDERS, true)) {
            return ['ok' => false, 'error' => 'Unknown upload folder.'];
        }
        if (!$dataUrl || !preg_match('/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s', $dataUrl, $m)) {
            return ['ok' => false, 'error' => 'Invalid image data.'];
        }
        $maxMb = $maxMb ?? Settings::int('max_photo_mb');
        $binary = base64_decode($m[2], true);
        if ($binary === false) {
            return ['ok' => false, 'error' => 'Image could not be decoded.'];
        }
        if (strlen($binary) > $maxMb * 1024 * 1024) {
            return ['ok' => false, 'error' => "Image must be {$maxMb} MB or smaller."];
        }

        $allowed = self::TYPES[$folder];
        // Trust the bytes, not the declared mime type.
        $info = @getimagesizefromstring($binary);
        $ext = self::EXT[$info['mime'] ?? ''] ?? null;
        if ($ext === null && in_array('svg', $allowed, true) && $m[1] === 'image/svg+xml') {
            $binary = SvgSanitizer::clean($binary);
            if ($binary === null) {
                return ['ok' => false, 'error' => 'This SVG file is not valid or cannot be used safely.'];
            }
            $ext = 'svg';
        }
        if ($ext === null || !in_array($ext, $allowed, true)) {
            return ['ok' => false, 'error' => 'Only ' . self::typeLabel($allowed) . ' images are allowed.'];
        }
        if ($info && $info[0] * $info[1] > self::MAX_PIXELS) {
            return ['ok' => false, 'error' => 'Image dimensions are too large.'];
        }

        $dir = self::dir($folder);
        if (!is_dir($dir)) {
            mkdir($dir, 0755, true);
        }
        $file = time() . '_' . Str::random(8) . '.' . $ext;
        if (file_put_contents($dir . DIRECTORY_SEPARATOR . $file, $binary) === false) {
            return ['ok' => false, 'error' => 'Image could not be saved on the server.'];
        }

        return ['ok' => true, 'file' => $file];
    }

    public static function delete(?string $file, string $folder): void
    {
        if (!$file || !in_array($folder, self::FOLDERS, true) || basename($file) !== $file) {
            return;
        }
        $path = self::dir($folder) . DIRECTORY_SEPARATOR . $file;
        if (is_file($path)) {
            @unlink($path);
        }
    }

    private static function typeLabel(array $types): string
    {
        $labels = array_map('strtoupper', $types);
        if ($labels[0] === 'JPG') array_splice($labels, 1, 0, 'JPEG');
        $last = array_pop($labels);
        return implode(', ', $labels) . ' and ' . $last;
    }
}

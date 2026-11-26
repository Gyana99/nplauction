<?php

namespace App\Support;

use Illuminate\Support\Str;

/**
 * Saves base64 data-URL images under storage/uploads/{folder} and validates them properly
 * (real image content, JPG/PNG only, size limit). All uploads live in one place so the
 * GET /storage/uploads/{folder}/{file} route can serve them.
 */
class ImageStore
{
    public const FOLDERS = ['playerimage', 'logo', 'owner'];

    private const EXT = ['image/jpeg' => 'jpg', 'image/png' => 'png'];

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
        // Trust the bytes, not the declared mime type.
        $info = @getimagesizefromstring($binary);
        $mime = $info['mime'] ?? null;
        if (!$mime || !isset(self::EXT[$mime])) {
            return ['ok' => false, 'error' => 'Only JPG, JPEG and PNG images are allowed.'];
        }

        $dir = self::dir($folder);
        if (!is_dir($dir)) {
            mkdir($dir, 0755, true);
        }
        $file = time() . '_' . Str::random(8) . '.' . self::EXT[$mime];
        file_put_contents($dir . DIRECTORY_SEPARATOR . $file, $binary);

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
}

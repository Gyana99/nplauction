<?php

namespace App\Http\Controllers;

use App\Support\AuctionPresentation;
use App\Support\EventStream;
use App\Support\ImageStore;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

/**
 * Auction presentation.
 *  GET  /public/presentation         read-only state for the screens
 *  GET  /public/presentation/stream  the same as Server-Sent Events
 *  GET  /presentation                state + settings for the controller (organiser, auction manager)
 *  POST /presentation/control        { action: next|prev|first|live|goto|pause|resume|reset, slide? }
 *  POST /presentation/settings       any of the settings; background_image as data URL, remove_background
 */
class PresentationController extends Controller
{
    public function show()
    {
        return response()->json(['status' => true, 'data' => AuctionPresentation::payload()])->header('Cache-Control', 'no-store');
    }

    public function stream(Request $request)
    {
        $since = (int) ($request->header('Last-Event-ID') ?? $request->query('v', -1));
        return EventStream::respond($since, [AuctionPresentation::class, 'tick'], [AuctionPresentation::class, 'payload']);
    }

    public function admin()
    {
        return $this->full();
    }

    public function control(Request $request)
    {
        $slide = $request->input('slide');
        $error = AuctionPresentation::control((string) $request->input('action'), is_string($slide) ? $slide : null, AuctionPresentation::adminId($request->input('admin')));
        return $error ? response()->json(['status' => false, 'message' => $error], 422) : $this->full();
    }

    public function settings(Request $request)
    {
        $rules = ['slide_seconds' => ['sometimes', 'required', 'integer', 'min:' . AuctionPresentation::MIN_SECONDS, 'max:' . AuctionPresentation::MAX_SECONDS]];
        foreach (AuctionPresentation::FLAGS as $f) $rules[$f] = ['sometimes', 'required', 'boolean'];
        foreach (AuctionPresentation::TEXTS as $f => $max) $rules[$f] = ['sometimes', 'required', 'string', "max:$max"];
        $v = Validator::make($request->all(), $rules);
        if ($v->fails()) {
            return response()->json(['status' => false, 'message' => $v->errors()->first(), 'errors' => $v->errors()], 422);
        }

        $changes = [];
        foreach (AuctionPresentation::FLAGS as $f) if ($request->has($f)) $changes[$f] = $request->boolean($f);
        foreach (array_keys(AuctionPresentation::TEXTS) as $f) if ($request->has($f)) $changes[$f] = trim($request->input($f));
        if ($request->has('slide_seconds')) $changes['slide_seconds'] = (int) $request->input('slide_seconds');

        if ($request->input('background_image')) {
            $img = ImageStore::saveDataUrl($request->input('background_image'), 'presentation');
            if (!$img['ok']) {
                return response()->json(['status' => false, 'message' => $img['error'], 'errors' => ['background_image' => [$img['error']]]], 422);
            }
            $changes['background_image'] = $img['file'];
        } elseif ($request->boolean('remove_background')) {
            $changes['background_image'] = null;
        }

        if ($changes) {
            $by = AuctionPresentation::adminId($request->input('admin'));
            AuctionPresentation::saveSettings($changes, $by);
            // Old background files are kept: an earlier season may still use the same file.
            AuctionPresentation::refresh($by);
        }
        return $this->full();
    }

    private function full()
    {
        return response()->json(['status' => true, 'data' => AuctionPresentation::payload(), 'settings' => AuctionPresentation::settings()]);
    }
}

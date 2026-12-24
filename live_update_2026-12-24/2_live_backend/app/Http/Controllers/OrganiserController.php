<?php

namespace App\Http\Controllers;

use App\Support\AuctionPresentation;
use App\Support\ImageStore;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

/**
 * Organising committee (Settings > Organiser management).
 *  GET  /organisers          any staff member
 *  POST /organisers/save     { id?, name, designation, phone?, season_year?, display_order?, is_active, show_in_presentation, photo?, remove_photo? }
 *  POST /organisers/status   { id, is_active?, show_in_presentation? }
 *  POST /organisers/reorder  { ids: [...] } in the new order
 *  POST /organisers/delete   { id } (kept in the table with deleted_at set)
 */
class OrganiserController extends Controller
{
    private const COLUMNS = ['id', 'season_year', 'name', 'designation', 'phone', 'photo', 'display_order', 'is_active', 'show_in_presentation'];

    public function index()
    {
        return response()->json(['status' => true, 'data' => $this->rows()]);
    }

    public function save(Request $request)
    {
        $v = Validator::make($request->all(), [
            'id' => ['nullable', 'integer'],
            'name' => ['required', 'string', 'max:120'],
            'designation' => ['required', 'string', 'max:80'],
            'phone' => ['nullable', 'string', 'max:20', 'regex:/^[0-9+ ()-]*$/'],
            'season_year' => ['nullable', 'integer', 'min:2000', 'max:2100'],
            'display_order' => ['nullable', 'integer', 'min:0', 'max:9999'],
            'is_active' => ['nullable', 'boolean'],
            'show_in_presentation' => ['nullable', 'boolean'],
            'photo' => ['nullable', 'string'],
        ], ['name.required' => 'Organiser name is required.', 'designation.required' => 'Position is required.', 'phone.regex' => 'Phone number is not valid.']);
        if ($v->fails()) {
            return response()->json(['status' => false, 'message' => $v->errors()->first(), 'errors' => $v->errors()], 422);
        }
        $id = (int) $request->input('id');
        $old = $id ? $this->live()->where('id', $id)->first() : null;
        if ($id && !$old) {
            return $this->missing();
        }

        $by = AuctionPresentation::adminId($request->input('admin'));
        $data = [
            'name' => trim($request->input('name')),
            'designation' => trim($request->input('designation')),
            'phone' => trim((string) $request->input('phone')) ?: null,
            'season_year' => (int) $request->input('season_year') ?: null,
            'is_active' => (int) $request->boolean('is_active', true),
            'show_in_presentation' => (int) $request->boolean('show_in_presentation', true),
            'updated_by' => $by,
        ];
        if ($request->filled('display_order')) $data['display_order'] = (int) $request->input('display_order');
        elseif (!$id) $data['display_order'] = 1 + (int) $this->live()->max('display_order');

        if ($request->input('photo')) {
            $img = ImageStore::saveDataUrl($request->input('photo'), 'organiser');
            if (!$img['ok']) {
                return response()->json(['status' => false, 'message' => $img['error'], 'errors' => ['photo' => [$img['error']]]], 422);
            }
            $data['photo'] = $img['file'];
        } elseif ($request->boolean('remove_photo')) {
            $data['photo'] = null;
        }

        if ($id) {
            DB::table('organisers')->where('id', $id)->update($data);
            if (array_key_exists('photo', $data)) ImageStore::delete($old->photo, 'organiser');
        } else {
            DB::table('organisers')->insert($data + ['created_by' => $by]);
        }
        return $this->done($id ? 'Organiser updated' : 'Organiser added', $by);
    }

    public function status(Request $request)
    {
        $data = [];
        foreach (['is_active', 'show_in_presentation'] as $f) if ($request->has($f)) $data[$f] = (int) $request->boolean($f);
        if (!$data) {
            return response()->json(['status' => false, 'message' => 'Nothing to change.'], 422);
        }
        $q = $this->live()->where('id', (int) $request->input('id'));
        if (!$q->exists()) {
            return $this->missing();
        }
        $by = AuctionPresentation::adminId($request->input('admin'));
        $q->update($data + ['updated_by' => $by]);
        return $this->done('Organiser updated', $by);
    }

    public function reorder(Request $request)
    {
        $ids = array_values(array_unique(array_map('intval', (array) $request->input('ids', []))));
        if (!$ids || $this->live()->whereIn('id', $ids)->count() !== count($ids)) {
            return response()->json(['status' => false, 'message' => 'The list has changed. Refresh and try again.'], 422);
        }
        DB::transaction(function () use ($ids) {
            foreach ($ids as $i => $id) DB::table('organisers')->where('id', $id)->update(['display_order' => $i + 1]);
        });
        return $this->done('Order saved', AuctionPresentation::adminId($request->input('admin')));
    }

    public function delete(Request $request)
    {
        $by = AuctionPresentation::adminId($request->input('admin'));
        $n = $this->live()->where('id', (int) $request->input('id'))->update(['deleted_at' => date('Y-m-d H:i:s'), 'updated_by' => $by]);
        return $n ? $this->done('Organiser deleted', $by) : $this->missing();
    }

    private function live()
    {
        return DB::table('organisers')->whereNull('deleted_at');
    }

    private function rows()
    {
        return $this->live()->orderBy('display_order')->orderBy('id')->get(self::COLUMNS);
    }

    private function done(string $message, ?int $by)
    {
        AuctionPresentation::contentChanged($by);
        return response()->json(['status' => true, 'message' => $message, 'data' => $this->rows()]);
    }

    private function missing()
    {
        return response()->json(['status' => false, 'message' => 'Organiser not found.'], 404);
    }
}

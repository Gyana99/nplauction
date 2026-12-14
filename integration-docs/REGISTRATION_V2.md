# Player Registration v2 — change record (10 Dec 2026)

Page: `cricket-auction` → `/register`. Backend: `nplbackend` (Lumen).

## Decisions (confirmed by the owner)
- A returning player is identified by **NPL 2026 Registration ID + the mobile number on that record**, never by name.
- Duplicate mobile / email checks apply **per season** (new `season_year` column), so NPL 2026 players can register for the next season.
- Photo cropper is **built in-house** (canvas, no new dependency). No cropper library was installed in either app.

## Modified / new files

| Area | File | Change |
|---|---|---|
| Backend | `app/Http/Controllers/RegistrationController.php` | New player types and style lists; batting/bowling style required only when shown, hidden ones stored as NULL; per-season duplicates; returning-player verification + link; NPL 2026 snapshot into `previous_*`/`prev_*` from real stats; Additional Information fields no longer validated or stored; no exception text in 500 responses; new `previousLookup` endpoint |
| Backend | `app/Http/Controllers/StatsController.php` | `players()` logic moved into reusable `playerRows()`; adds fielding (catches, stumpings, dismissals) counted from deliveries |
| Backend | `app/Http/Controllers/PublicController.php` | Type filter `Wicketkeeper-Batsman` also matches legacy `Wicket Keeper` rows |
| Backend | `routes/web.php` | `POST /registration/previous-performance` |
| DB | `database/sql/2026_12_10_registration_seasons.sql` (+ `_rollback.sql`) | Additive migration (see below) |
| DB | `database/sql/2026_12_10_legacy_style_mapping_OPTIONAL.sql` | **Not run.** Renames old labels in existing rows — needs approval |
| Public | `pages/register/register.component.{ts,html,scss}`, `register.validators.ts` | New section order, cropper, conditional styles, Previous Performance, Additional Information removed, responsive layout, server errors shown on the right step |
| Public | `shared/components/photo-cropper.component.ts` (new) | 1:1 cropper modal: drag, zoom (slider, wheel, pinch, keys), rotate, reset, cancel, Crop & Save → 600×600 JPEG ≤ 900 KB |
| Public | `core/services/registration.service.ts` | Payload updated; `previousPerformance()` |
| Public | `core/config/options.ts`, `core/config/site-content.ts` | New option lists, show/hide rules, `roleClass` treats legacy wicketkeeper label; photo limits (10 MB source, JPG/PNG/WebP), `previousSeasonLabel` |
| Public | `pages/contact/contact.component.ts` | Photo FAQ text (WebP, crop) |
| Public | `layout/site-header.component.scss` | Compact menu on all desktop widths — the header ran ~50 px past its container at ≥1400 px and caused a horizontal scroll at 1440 px |
| Admin | `npladmin/.../pages/players/players.component.ts` | New type list; legacy `Wicket Keeper` / `All-rounder` treated as the new labels in the filter and edit form |
| Tests | `integration-docs/tests/it_registration.php` (new), `it_api.php`, `sim.ts` | 31 registration tests; simulator now records a catch and a stumping; `IT_BASE`, `IT_KEEP_MATCH` options |

## Database changes
`2026_12_10_registration_seasons.sql` (idempotent, additive):
- `player_registration.season_year SMALLINT UNSIGNED NULL`, `previous_registration_id INT NULL` (FK to `player_registration.id`, ON DELETE SET NULL)
- indexes `(season_year, mobile_no)`, `(season_year, email)`, `(previous_registration_id)`
- backfill `season_year` from the registration number (`NPL26-…` → 2026), else the `season_year` setting, else `YEAR(created_at)`

No column or row is dropped. `experience`, `category`, `availability`, `preferred_position`, `emergency_contact` columns and their existing values are kept; new registrations store NULL there.

Applied to: `cricket_integration_test` (applied twice, rolled back, re-applied). Applied to `cricket` on 10 Dec 2026 after the owner approved; 5 existing rows backfilled to season 2026. Backup taken: `E:\Xampp\backups\npl-runcount-20261209\cricket_before_registration_v2_20261210.sql`.

## API changes
- `POST /registration`
  - `type_of_player`: Batsman | Bowler | All-Rounder | Wicketkeeper-Batsman
  - `batting_style` (Right-Hand Bat | Left-Hand Bat): required for Batsman, All-Rounder and Wicketkeeper-Batsman
  - `bowling_style` (the 12 new styles): required for Bowler and All-Rounder
  - optional `previous_registration_no` + `previous_mobile_no`, both required together and verified again on the server
  - 409 if the mobile, email or previous registration is already used in the current season
  - removed fields: availability, emergency_contact, category, preferred_position, experience and the manual previous-record fields
- `POST /registration/previous-performance {registration_no, mobile_no}` → `{registration_no, name, player_type, season, tournament, previous_team, stats|null}`. The response is the same 404 whether the ID or the mobile is wrong. It returns no contact details.
- `GET /stats/players` and `/public/stats/players`: each row gains `fielding {catches, stumpings, dismissals}`.

## Test results
- API suite `php it_api.php <scratchpad>` with `IT_BASE` pointing at a backend that serves `cricket_integration_test`: **104 passed, 0 failed** (73 existing + 31 new).
- Browser (in-app, dev server, API rerouted to the test backend):
  - cropper: open on select, zoom, drag, rotate, reset, cancel, save (600×600 JPEG)
  - photo errors: GIF refused, 11 MB refused, broken file
  - remove / replace / re-crop of the photo
  - all 4 player types: show/hide matrix and clearing of hidden values
  - Previous Performance:
    - new-player message
    - wrong mobile
    - verified records: WK (1 stumping), All-Rounder (batting + bowling), cross-checked against `score_batting` / `score_bowling`
  - registrations:
    - returning All-Rounder: DB row linked, NPL 2026 snapshot, photo file 600×600 JPEG
    - new Bowler
    - duplicate mobile/email messages shown on the Personal step
- Responsive: no horizontal scroll on any step at 320, 768, 1024, 1440 and 1920 px; cropper usable at 320×640.
- Production builds: `cricket-auction` and `npladmin` both build (only the existing warnings).

## Not verified / remaining
- Migration applied to `cricket`; a real registration through the live site has not been submitted (would create a real record).
- Pinch-zoom was not tested on a real touch device (pointer logic only exercised with a mouse).
- The real `cricket` DB has no finished NPL 2026 fixture matches yet, so every real returning player currently sees team/tournament with "Not Available" stats.
- Returning players can only re-register once the `season_year` setting moves past 2026.
- Legacy labels (`Wicket Keeper`, `Right Handed`, …) stay in existing rows unless the optional mapping script is approved.
- The lookup endpoint has no rate limiting (Lumen has none built in).

## Update — Previous Performance simplified (10 Dec 2026, owner request)
The owner did not want the NPL 2026 lookup section. Replaced with:
- In **Cricket information**: optional "Did you play in NPL 2026?" Yes / No. On **Yes**, two optional fields: **Total runs** and **Total wickets** (whole numbers ≥ 0). Answering No clears them.
- The form now has 4 steps: Photo → Personal → Cricket → Submit.
- API: `POST /registration` accepts optional `played_previous`, `previous_tournament`, `prev_runs`, `prev_wickets` (stored only when `played_previous` is true; self-reported). `POST /registration/previous-performance` and the returning-player verification were **removed**.
- `previous_registration_id` column stays (additive, unused, NULL); per-season duplicate checks are unchanged. The catches/stumpings added to `/stats/players` stay.
- Tests: API suite **95 passed, 0 failed** on `cricket_integration_test`; browser check of Yes/No, blank totals allowed, negative runs rejected, No clears values, submission stored `NPL 2026 / 310 / 14`. Production build OK.
- The sections above that describe the lookup endpoint and returning-player linking are superseded by this update.

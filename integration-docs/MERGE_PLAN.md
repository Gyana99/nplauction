# Merge Plan — approved 2026-12-09

Approved "as proposed" (all four decisions below accepted). Phases 0–4 have been carried out on the test database `cricket_integration_test`; see MERGE_SUMMARY.md and TEST_REPORT.md. The existing `cricket` database has **not** been migrated: that still needs your approval.

## Approach in one paragraph

Run Count's real logic is the browser-side ICC engine plus a thin "save the whole match JSON with a version check" API. That design is kept: the engine, models and scoring screens are ported into **npladmin** (restyled to NPL's Bootstrap design), and the Laravel match API is re-written as Lumen code inside **nplbackend** on the `cricket` database. What Run Count lacks — tournaments, the link to NPL teams/players, stats, points table, NRR, reports — is added new. The Run Count project and the `runcount` database are only read.

## Unified workflow

Tournament → Teams → Player registration → Auction → Squad → **Fixture** (scheduled, scorer assigned) → **Start scoring from fixture** (teams + squads loaded from NPL, XI pre-filled from saved Playing XI, toss) → Live ball-by-ball → Result written back to fixture → Points table / NRR → Player & team stats.

Players inside a scored match use engine id `p<player_registration.id>`, so every run and wicket is credited to the registered, auctioned player. Ad-hoc (unregistered) players are allowed only in friendly matches not linked to a fixture.

## Phase 0 — Safety (first thing after approval)

1. `git bundle` of both repos + folder copy of `run_count` (its Laravel backend is uncommitted) → `E:\Xampp\backups\npl-runcount-20261209\` (outside htdocs).
2. `mysqldump --routines --triggers` of `cricket` and `runcount` to the same folder; restore each into `cricket_restore_check` / `runcount_restore_check` and compare row counts, then drop only those two check databases.
3. In `nplauction`: `git switch -c feature/runcount-integration` from the current `feature/angular-18-upgrade` HEAD. The untracked upload PNG is left untouched. Nothing pushed.

## Phase 1 — Database (test copy first)

- Create `cricket_integration_test` from the `cricket` dump; apply `DATABASE_MIGRATION.sql`, `SEED_DATA.sql`, `DATA_MIGRATION.sql` (reads `runcount` directly, idempotent via `migration_id_map`), run `DATABASE_VERIFICATION.sql`, run each script a second time to prove repeatability, test `ROLLBACK.sql`.
- The backend `.env` is pointed at the test database during development and testing.
- **The real `cricket` database is migrated only after you approve again (step 15).**

## Phase 2 — Backend (nplbackend, Lumen)

New files:
- `app/Http/Controllers/ScoringController.php` — match list/get/create/update/delete (port of Run Count `MatchController`), create-from-fixture, live poll endpoint.
- `app/Http/Controllers/TournamentController.php` — tournament CRUD.
- `app/Http/Controllers/StatsController.php` — points table, NRR, player stats, team stats, reports.
- `app/Support/Scoring/MatchStore.php` (port of `MatchService`, optimistic version), `MatchValidator.php` (port), `ScorecardBuilder.php` (new: deliveries → innings/batting/bowling rows), `Standings.php` (new: points + NRR).
- `app/Console/Commands/RebuildScorecards.php` — `php artisan npl:rebuild-scorecards` for imported matches.
- `database/sql/2026_12_09_runcount_integration.sql` — same content as `DATABASE_MIGRATION.sql`.

Changed files:
- `routes/web.php` — new route groups (below); existing routes unchanged.
- `LoginController.php` — accept `password_scheme='runcount'` hashes, rehash to native bcrypt on success; include new role in token.
- `LeagueAdminController.php` — fixtures accept `tournament_id`, `scorer_admin_id`; existing fields unchanged.
- `PublicController.php` — new public read endpoints for live score / scorecard / points table.
- staff-account management endpoints (organiser creates scorer / manager accounts) in a new `StaffController.php`.

Transactions: match save + derived scorecards + fixture status/result in one DB transaction; create-from-fixture locks the fixture row (`SELECT … FOR UPDATE`) and relies on `UNIQUE(fixture_id)` so two scorers cannot start the same fixture; saves keep the `version` check (409 on stale save) so a double-submitted ball cannot be applied twice.

## Phase 3 — Frontend (npladmin)

- `src/app/scoring/engine/engine.ts`, `models.ts` — copied verbatim from Run Count (+ its unit spec), so ICC behaviour is identical.
- `src/app/scoring/match-session.service.ts` — port of Run Count `MatchService` using `AdminApiService`.
- Pages (standalone, lazy): `pages/scoring/matches` (list/history), `pages/scoring/setup` (from fixture or friendly; XI + toss), `pages/scoring/score` (mobile-first scoring pad), `pages/scoring/scorecard`, `pages/scoring/live` (3 s poll), `pages/tournaments`, `pages/points-table`, `pages/stats` (player/team), `pages/reports`, `pages/staff` (accounts & roles), `pages/rules`.
- Shared: port `board`, `scorecard` components restyled with NPL tokens.
- Changed: `app-routing.module.ts` (new routes with `data.roles`), `layout/shell.component.ts` (new "Matches & scoring" and "Tournament" menu groups), `core/services/admin-api.service.ts`, `core/models/models.ts`, `services/auth.service.ts` (new role labels), `pages/fixtures` (tournament, scorer, "Start scoring"/"Open scorecard" buttons; Run Count id column becomes a link), `pages/dashboard` (live/recent results tiles).
- cricket-auction (public site): only `environment*.ts` `runCountUrl` changes to point at the new public live page **if you want one there** (see decision 3).

## API additions (all JSON `{status, message, data}`)

| Method & path | Roles |
|---|---|
| GET `/scoring/matches?tournament=&status=` | any staff |
| GET `/scoring/matches/{publicId}` | any staff |
| POST `/scoring/matches` (friendly) | 1, 3, 5 |
| POST `/scoring/fixtures/{id}/start` | 1, 3 (3 only if assigned), 5 |
| PUT `/scoring/matches/{publicId}` (version check) | owner scorer or 1 |
| DELETE `/scoring/matches/{publicId}` | 1 |
| GET/POST `/tournaments`, POST `/tournaments/{id}` | read: staff; write: 1, 5 |
| GET `/stats/points-table?tournament=` , `/stats/players`, `/stats/teams`, `/stats/reports/*` | any staff |
| GET `/public/live`, `/public/live/{publicId}`, `/public/points-table` | public |
| GET/POST `/staff` | 1 |
Existing auction routes get role 4 (Auction Manager) added next to 1; fixture routes get 5 added next to 1.

## Testing (what will actually be run)

`ng build` (dev + production) for npladmin and cricket-auction; engine unit spec via `ng test` if Chrome is available; PHP lint + HTTP tests with curl against XAMPP on the **test database** for login per role, 401/403 checks, auction sell/undo, fixture → start → score a short CUSTOM match to completion → fixture completed, points table and NRR checked against hand-calculated values, duplicate start / stale save rejected; browser check of the scoring pad at 375 px and desktop. Results go into `TEST_REPORT.md`, with anything not verified marked as such.

## Not in scope unless you ask

- Multi-tournament squads (an auctioned squad belongs to a team, not to a tournament; a second tournament reuses the same squads).
- Server-sent events (polling is kept, as in Run Count's Laravel version).
- Changing the live production API or database.
- Deleting or archiving the `runcount` database or Run Count project.

## Decisions (approved)

1. **Roles**: map Super Admin/Admin → existing Organiser (1), Team Manager → Team owner (2), and add 3 Scorer, 4 Auction Manager, 5 Tournament Manager?
2. **Tournaments**: one `tournaments` table with the current season seeded as "NPL 2026", teams/squads shared across tournaments (as above)?
3. **Public live scores**: add a live-score + scorecard + points-table page to the public site (cricket-auction) — the requirement says "no separate frontend for Run Count", but viewers currently need one. Admin-only otherwise.
4. **Migrated scorer account `Gyana`**: keep it as a Scorer login (password unchanged, rehashed on first login)?

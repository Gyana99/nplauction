# Merge Summary: Run Count integrated into NPL Auction

**Branch:** `feature/runcount-integration` (from `feature/angular-18-upgrade`) in `nplauction`. Nothing is committed or pushed.
**Run Count source** (`E:\Xampp\htdocs\run\run_count`): read only, not modified.
**Databases:**
- `cricket_integration_test`: fully migrated and tested.
- `cricket`: **migrated 2026-12-10** after approval; verified (TEST_REPORT.md §8). Backup taken just before: `cricket_before_migration_20261210.sql`. On the same day, before the migration, it was re-created from its own backup by mistake, with identical content (TEST_REPORT.md §7).
- `runcount`: read only.

**Backups:** `E:\Xampp\backups\npl-runcount-20261209\`, outside the web root. Git bundles, working-tree archives, `cricket.sql`, `runcount.sql` and the original backend `.env`.

## What changed, in short

- **One workflow:**
  1. Tournament → teams → registration → auction → squad
  2. Fixture (tournament + scorer) → Playing XI from the squad → toss → ball-by-ball scoring
  3. Automatic result → points table / NRR → stats
- **Live scoring:** the Run Count ICC engine is reused unchanged inside npladmin. The server stores the match JSON with optimistic versioning (as in Run Count) and also rebuilds relational scorecard tables, so stats and standings are plain SQL.
- **Squads:** only sold, approved squad players can be picked, checked by the server.
- **Roles:** 3 Scorer, 4 Auction Manager and 5 Tournament Manager added, with route guards, API middleware and menu filtering.
- **Public site:** internal live list, scorecard and points-table pages replace the external Run Count link.

## Files

### Backend: `nplbackend`

| File | New/Changed | Why |
|---|---|---|
| `app/Support/Scoring/MatchValidator.php` | new | Run Count's match-shape validator, ported unchanged (namespace only) |
| `app/Support/Scoring/ScorecardBuilder.php` | new | PHP port of the engine's `summarize()`; rebuilds `score_innings/batting/bowling` on every save |
| `app/Support/Scoring/MatchStore.php` | new | Reads and writes matches, version checks, fixture sync (status/result/winner), public scorecard |
| `app/Support/Scoring/Standings.php` | new | Points table and ICC NRR |
| `app/Support/Roles.php` | new | Role constants and labels |
| `app/Http/Controllers/ScoringController.php` | new | Match list/get/create/update/delete, fixture setup, squad checks, public live endpoints |
| `app/Http/Controllers/TournamentController.php` | new | Tournaments list and save |
| `app/Http/Controllers/StatsController.php` | new | Points table, player and team statistics |
| `app/Http/Controllers/StaffController.php` | new | Staff accounts and roles (organiser), scorer list |
| `app/Console/Commands/RebuildScorecards.php` | new | `npl:rebuild-scorecards`, for migrated data or repairs |
| `app/Console/Kernel.php` | changed | Registers the command |
| `app/Http/Controllers/LoginController.php` | changed | Accepts Run Count password hashes once, then rehashes |
| `app/Http/Controllers/LeagueAdminController.php` | changed | Fixtures: tournament and scorer fields; protects scored fixtures |
| `app/Support/Settings.php` | changed | Defaults for overs, players per side, scorer friendlies |
| `routes/web.php` | changed | New routes; role groups for the auction manager and tournament manager |
| `database/sql/2026_12_09_runcount_integration.sql` | new | Copy of DATABASE_MIGRATION.sql, kept with the backend's other SQL scripts |
| `.env` | not changed (not in git) | Pointed at the test DB during testing; restored byte-identical to the original |

### Admin app: `npladmin`

| File | New/Changed | Why |
|---|---|---|
| `src/app/scoring/engine.ts`, `engine.spec.ts` | new | Run Count ICC engine and its tests, copied verbatim (import path only) |
| `src/app/scoring/models.ts` | new | Engine types plus API record types |
| `src/app/scoring/match-session.service.ts` | new | Load/save with versioning, conflict handling and retry (port of Run Count's MatchService) |
| `src/app/scoring/board.component.ts`, `scorecard.component.ts` | new | Scoreboard and scorecard views |
| `src/app/pages/score/score.component.ts` | new | Live scoring screen, mobile-first sticky pad |
| `src/app/pages/match-setup/match-setup.component.ts` | new | Start from fixture (XI from squad, toss) or friendly |
| `src/app/pages/matches/matches.component.ts` | new | Ready to score, live, history |
| `src/app/pages/live-match/live-match.component.ts` | new | Live view with 3 s polling and scorecard |
| `src/app/pages/tournaments/…`, `points-table/…`, `stats/…`, `staff/…`, `rules/…` | new | Tournaments, standings, stats and reports (CSV/PDF), staff and roles, ICC rules |
| `src/styles/_scoring.scss`, `src/styles.scss` | new / changed | Scoring styles in the NPL theme |
| `src/app/app-routing.module.ts` | changed | New routes with `data.roles` |
| `src/app/layout/shell.component.ts` | changed | "Matches & scoring" menu; Auction for role 4, Fixtures for role 5 |
| `src/app/services/auth.service.ts` | changed | Roles 3–5, `CAN` permission groups, `can()` |
| `src/app/core/models/models.ts`, `core/services/admin-api.service.ts` | changed | Types and API methods for the new endpoints |
| `src/app/pages/fixtures/fixtures.component.ts` | changed | Tournament and scorer fields, Start scoring / Scorecard buttons |
| `src/app/pages/dashboard/dashboard.component.*` | changed | Live/recent matches panel; role-aware main button |
| `angular.json` | changed | Test target given the same SCSS include path as the build (tests could not run before) |

### Public site: `cricket-auction`

| File | New/Changed | Why |
|---|---|---|
| `src/app/pages/live/…`, `live-match/…`, `points-table/…` | new | Public live scores, scorecard (3 s polling while live), points table |
| `src/app/core/services/league.service.ts`, `core/models/models.ts` | changed | Public scoring endpoints and types |
| `src/app/app.routes.ts`, `layout/site-header.component.ts`, `layout/site-footer.component.ts` | changed | Routes and menu links |
| `src/app/shared/components/fixture-card.component.ts`, `pages/home/*`, `pages/results/*`, `pages/fixtures/*` | changed | Link to the internal pages instead of the external Run Count app |
| `src/environments/environment*.ts` | changed | `runCountUrl` removed (no longer needed) |

### Docs: `integration-docs`

PROJECT_ANALYSIS, FEATURE_COMPARISON, DATABASE_COMPARISON, DATABASE_MAPPING, MERGE_PLAN, DATABASE_MIGRATION.sql, DATA_MIGRATION.sql, SEED_DATA.sql, ROLLBACK.sql, DATABASE_VERIFICATION.sql, API_CHANGES, TEST_REPORT, SETUP_GUIDE, this file, and `tests/` (API test harness, engine-driven state generator, reset script).

## Database changes (all additive)

- **New tables:** `tournaments`, `score_matches`, `score_innings`, `score_batting`, `score_bowling`, `migration_id_map`.
- **New columns:** `admin.password_scheme`, `fixtures.tournament_id`, `fixtures.scorer_admin_id`, plus indexes.
- **New settings keys:** `default_overs`, `default_players_per_side`.
- **Unchanged:** no existing table, column or row is dropped or rewritten.
- **Data migration:** Run Count users become scorer accounts and Run Count matches become `score_matches`. Old→new ids are recorded in `migration_id_map`.

## Not ported

- The Node backend of Run Count (obsolete; replaced by the Laravel one, which this port is based on).
- Run Count's separate login and registration pages; NPL staff login is used instead.

## Still open

1. Sign in once with a real organiser account to confirm (the migrated scorer `Gyana` is rehashed on first successful login).
2. Deploying elsewhere: the backend code needs the migration (it reads the new columns, e.g. `admin.password_scheme` at login), so deploy the code and run the SQL together.
3. Commit and push, only when you ask.

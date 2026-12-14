# Test Report

Environment: Windows 10, XAMPP (Apache, PHP 8.2.12, MariaDB 10.4.32), Node 20.20.2, Angular CLI 18.2.
Every test below ran against the **test database `cricket_integration_test`**, a copy of `cricket` made from the 2026-12-09 backup. The existing `cricket` database has **not** been migrated.

Status key: **PASS** = run and passed · **NOT RUN** = not verified yet.

## 1. Database

| Test | Result |
|---|---|
| Backups restore to identical row counts and checksums (`cricket`, `runcount`) | PASS |
| DATABASE_MIGRATION.sql + SEED_DATA.sql + DATA_MIGRATION.sql, run twice on the test DB, give the same result (idempotent) | PASS |
| DATABASE_VERIFICATION.sql: every check returns 0 | PASS |
| Migrated Run Count match `hFiPz0b1`: server scorecard 94/1 (15.0) and 95/4 (9.2) matches Run Count's own summary | PASS |
| ROLLBACK.sql on a fresh copy (backup → migrate → seed → data → rollback **twice**): schema and all 28 data rows identical to the original backup | PASS (after fix, see 5) |

## 2. Builds and unit tests

| Test | Result |
|---|---|
| npladmin `ng build` (development and production) | PASS. Warnings are the existing jspdf CommonJS notices. |
| cricket-auction `ng build` (development and production) | PASS. One existing CSS selector warning. |
| npladmin `ng test` (headless Chrome): 25 specs incl. the ported ICC engine spec | PASS 25/25 |
| `php -l` on all new or changed PHP files | PASS |

## 3. API integration tests: 73/73 PASS, two clean runs, identical output

Harness: `tests/it_api.php`. Match states are produced by the real engine (`tests/sim.ts`, bundled with esbuild), not hand-written JSON. Scenario: CUSTOM, 2 overs, 3 a side. T3 22/1 (2.0) beat T4 1/2 (0.4, all out) by 21 runs.

- **Auth (11):**
  - login for organiser, tournament manager, auction manager, two scorers, viewer and team owner
  - wrong password refused
  - a Run Count-format account logs in, is rehashed to the NPL format, and logs in again
- **Permissions (9):**
  - no token → 401
  - viewer can read but cannot create a match (403); team owner cannot create a match (403)
  - scorer cannot sell or save fixtures (403); auction manager cannot save fixtures (403)
  - tournament manager cannot list staff (403); organiser can
- **Auction (11):**
  - auction manager sells 6 players; purse drops by 300
  - selling a sold player again → 409
  - undo returns the player to the pool and refunds the purse; the player can be resold
- **Fixtures (3):**
  - tournament manager creates a fixture with a scorer; it defaults to the active tournament
  - a viewer cannot be assigned as scorer (422)
- **Start scoring (8):**
  - another scorer sees the fixture as not startable; the assigned scorer gets both squads
  - a player from another squad → 422 (squad message, not a shape error); an unassigned scorer cannot start
  - the assigned scorer starts (201); the fixture becomes live and linked
  - names are replaced with the registered names; a second start → 409
- **Live saves (8):**
  - save after 3 balls, end of innings and final ball
  - stale version → 409 `conflict`; another scorer → 403
  - public live view while live hides the scorer and the ball log
  - teams of a scored fixture cannot change; a scored fixture cannot be deleted
- **Results and stats (9):**
  - fixture completed, "T3 won by 21 runs", winner = team 3
  - server innings 22/1 (12 balls) and 1/2 (4 balls)
  - points W 2 pts / L 0 pts
  - **NRR +10.500 / −10.500**, checked by hand: 22/2 − 1/2, with the all-out side charged its full 2 overs
  - player stats 22 runs and 3 wickets; public scorecard after finish; organiser may save any match
- **Delete (4):**
  - tournament manager cannot delete a match (403); organiser can
  - the fixture resets to scheduled and no orphan rows remain; it can then be deleted
- **Existing NPL endpoints (9):** `public/players|teams|fixtures|settings`, `allplyer`, `viewTeam`, `getSettings`, `me`, `getPlayingXi`. All 200.

## 4. Browser walk-through (in-app browser, 2026-12-10)

Signed in as a test Scorer (the owner typed the login security code). Fixture #903 team3 v team4, Custom, 2 overs, 3 a side.

| Step | Result |
|---|---|
| Scorer menu shows only Dashboard, Players, Matches, Tournaments, Points table, Stats, Rules (no Auction/Fixtures) | PASS |
| Matches → "Ready to score" lists the assigned fixture → Start scoring | PASS |
| Setup (375 px): title/venue/date pre-filled from fixture; squads listed; XI 3/3 with batting order; toss | PASS |
| Start match → live scoring page, "Saved" badge; openers and bowler chosen; reload keeps state | PASS |
| Pad at 375 px: 4, 1, wide, 6 → 12/0 (0.3); delivery type resets to Normal after the wide; bowler 0.3-0-12-0 | PASS (after fix, see 5) |
| Wicket (bowled) from the pad → 12/1 (0.4), "who comes in" prompt, next batter sent in | PASS |
| Server copy matches: 12 runs, 1 wkt, 4 legal balls, 1 wide, "b IT Player 4"; fixture live and linked | PASS |
| Desktop 1280 px: board left, pad right; scorecard tab with extras, fall of wickets, bowling | PASS |
| Public site 375 px: /live lists the match as LIVE; /live/:id shows toss, batters, bowler, this over, scorecard | PASS |
| Public page updates by itself: a 2 scored in admin appeared as 14/1 (0.5) within 5 s | PASS |

## 5. Not yet verified

| Item | Status |
|---|---|
| Migration on the real `cricket` database | NOT RUN: needs your approval |
| Test-format matches, follow-on, super over, DLS revision through the API | Covered only by the engine unit tests, not end to end |

## 6. Problems found and fixed during testing

| Problem | Fix |
|---|---|
| npladmin `ng test` could not run: the test target lacked the `src/styles` include path (existing config gap) | Added `stylePreprocessorOptions.includePaths` to the test target in `angular.json` |
| Score pad on phones did not stay at the bottom: it sat in its own column, which stacks below the board, so sticky positioning could not move it into view (run keys were 170 px off screen at 375 × 812) | Below 992 px the pad column uses `display: contents`, so the pad sticks to the bottom of the screen. Verified: pad 462–812 px, all keys visible |
| ROLLBACK.sql failed when run a second time (`migration_id_map` missing) | Steps 1–2 now run only if the tables exist (prepared statements) |
| Test harness bugs (login field `userid`; Windows `escapeshellarg` stripping JSON quotes; expecting 200 instead of 201) | Fixed in the harness. These were not app defects. |

## 7. Incident: real `cricket` database overwritten from its backup

On 2026-12-10 at about 08:12, during the rollback test, the backup `cricket.sql` was loaded to build a schema reference. That dump contains `CREATE DATABASE IF NOT EXISTS cricket; USE cricket;`, so it recreated the 7 tables of the real `cricket` database from the 2026-12-09 22:50 backup.

- **After the event:** `cricket` was compared read-only with the backup: same 7 tables, 28/28 rows identical, no integration objects.
- **Impact:** any change made to `cricket` between 22:50 on 9 Dec and 08:12 on 10 Dec would have been lost. The backend pointed to the test database from 22:57, and the owner confirmed that no changes were made in that window.
- **Prevention:**
  - Backups are now loaded only after stripping `CREATE DATABASE` / `USE` lines.
  - Every script is checked for database switches before it runs.
  - SETUP_GUIDE.md warns that the backup restores into `cricket` directly.

## 8. Migration of the real `cricket` database (approved 2026-12-10)

| Step | Result |
|---|---|
| Fresh backup `E:\Xampp\backups\npl-runcount-20261209\cricket_before_migration_20261210.sql`, plus checksums and row counts next to it | PASS: restored into a scratch DB (USE lines stripped) with identical checksums; scratch DB dropped |
| Scripts checked for `USE` / `CREATE DATABASE` / `DROP DATABASE` before running | PASS (none) |
| DATABASE_MIGRATION.sql, SEED_DATA.sql, DATA_MIGRATION.sql on `cricket` | PASS |
| Untouched tables `bid_history`, `player_registration`, `playing_xi`, `team`: checksums before = after | PASS |
| Existing rows kept: 8 staff accounts, 5 players, 4 teams, 1 bid, 10 original settings (+2 new keys) | PASS |
| Migrated: scorer `Gyana` (admin id 10, Run Count password scheme), match `hFiPz0b1` (state and version identical), tournament "NPL 2026" | PASS |
| `npl:rebuild-scorecards` on `cricket`: 94/1 (90 balls) and 95/4 (56 balls) | PASS |
| DATABASE_VERIFICATION.sql on `cricket`: every problem check = 0 | PASS |
| `nplbackend/.env` back to the original (`DB_DATABASE=cricket`), byte-identical to the saved copy | PASS |
| Public endpoints on `cricket` (players, teams, fixtures, settings, tournaments, points-table, live, live/hFiPz0b1) | PASS (all 200) |
| Login with a wrong password (organiser, team owner, migrated scorer, unknown user) → 401, no SQL errors; no token → 401 | PASS |
| Successful login with real passwords | NOT RUN: needs the account owners (the same path passed on the test DB) |

**Undo:** `ROLLBACK.sql` (tested), or restore the backup above. The backup contains `USE cricket`, so it restores straight into `cricket`.

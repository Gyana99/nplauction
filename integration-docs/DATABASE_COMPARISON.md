# Database Comparison

Server: local XAMPP **MariaDB 10.4.32** (127.0.0.1:3306). Read with `information_schema` and `SHOW CREATE TABLE` on 2026-12-09.

## Databases

| | `cricket` (NPL — target, primary) | `runcount` (Run Count — source) |
|---|---|---|
| Default charset / collation | utf8mb4 / utf8mb4_general_ci | utf8mb4 / utf8mb4_general_ci |
| Table collation | utf8mb4_general_ci | **utf8mb4_unicode_ci** (+ `ascii_bin` on `matches.id`) |
| Tables | admin, bid_history, fixtures, player_registration, playing_xi, settings, team (7) | users, matches (2) |
| Views / procedures / triggers | none / 0 / 0 | none / 0 / 0 |
| Foreign keys | **none** (relations enforced in PHP) | `matches.owner_id → users.id ON DELETE CASCADE` |
| Migration tracking | none (idempotent SQL scripts) | Laravel `migrations` table not present; schema created by `CREATE TABLE IF NOT EXISTS` |

## Row counts and auto-increment

| Table | Rows | Next AUTO_INCREMENT |
|---|---|---|
| cricket.admin | 8 (ids 1-4, 6-9) | 10 |
| cricket.player_registration | 5 (ids 1-4, 10) | 11 |
| cricket.team | 4 | 5 |
| cricket.bid_history | 1 | 2 |
| cricket.fixtures | 0 | 1 |
| cricket.playing_xi | 0 | 1 |
| cricket.settings | 10 (key/value) | — |
| runcount.users | 1 (`id 1`) | 2 |
| runcount.matches | 1 (`seq 1`, public id `hFiPz0b1`, finished, CUSTOM format, 2 innings, version 190, 35 KB JSON) | 2 |

## Common, missing and duplicate tables

| Category | Tables |
|---|---|
| Common (same name) | none |
| Same purpose, different table | `runcount.users` ≈ `cricket.admin`; `runcount.matches` ≈ `cricket.fixtures` (schedule vs scored match) |
| Missing in `cricket` (needed) | scored matches, innings/batting/bowling summaries for stats, tournaments, id map |
| Missing in `runcount` | everything auction-related (not needed there) |
| Duplicate tables | none |

## Column comparison — accounts

| runcount.users | cricket.admin | Note |
|---|---|---|
| id INT UNSIGNED AI | id INT(11) AI | signed vs unsigned; ids **conflict** (both start at 1) → remap |
| username VARCHAR(30) unicode_ci, UNIQUE | userId VARCHAR(200) general_ci, UNIQUE | both case-insensitive; check collisions case-insensitively (`Gyana` — no clash today) |
| password_hash VARCHAR(100), bcrypt of base64(sha256(pw)), `$2a$` | password VARCHAR(200), bcrypt of pw, `$2y$` | **Different hashing** → need a scheme marker so login can verify, then rehash |
| created_at DATETIME(3) | — | not kept (logged in map table) |
| — | rollid INT, team_id INT | migrated users get rollid = Scorer, team_id 0 |

## Column comparison — matches

| runcount.matches | cricket.fixtures | New `cricket.score_matches` |
|---|---|---|
| seq BIGINT UNSIGNED PK | id INT PK | id INT PK (new numbering) |
| id VARCHAR(16) ascii_bin UNIQUE | runcount_match_id VARCHAR(16) | public_id VARCHAR(16) ascii_bin UNIQUE — same value kept |
| owner_id → users | — | scorer_admin_id → admin.id (remapped) |
| title, venue, match_date VARCHAR(40), format | match_no, stage, venue, match_date DATETIME | title, venue, match_date, format (kept as Run Count) + fixture_id, tournament_id, team_a_id, team_b_id |
| status ENUM('live','finished') | status VARCHAR(12) scheduled/live/completed/abandoned | status ENUM kept; fixture status updated from it |
| result VARCHAR(300) | result_text VARCHAR(200), winner_team_id | result + winner_team_id; fixture.result_text gets `LEFT(result,200)` |
| summary_json MEDIUMTEXT, state_json LONGTEXT, version | — | same |
| created_at, updated_at DATETIME(3) | TIMESTAMP | DATETIME(3) kept |

## Conflicting definitions to handle

1. **Collation**: runcount tables use `utf8mb4_unicode_ci`; cricket uses `utf8mb4_general_ci`. New tables use `utf8mb4_general_ci` (matching the target) except `public_id` stays `ascii_bin` so ids stay case-sensitive. Joins between `fixtures.runcount_match_id` (general_ci) and `public_id` (ascii_bin) will use an explicit `COLLATE`/`BINARY` comparison.
2. **Signed vs unsigned ids**: new foreign-key columns pointing at NPL tables are `INT` (signed) to match `admin.id`, `team.id`, `player_registration.id`.
3. **No FKs in cricket**: adding FK constraints to existing NPL tables is avoided (existing data has orphans, e.g. `player_registration.team = 0`). New tables get FKs only between themselves (`score_innings → score_matches`, etc.).
4. **Password hashing**: see accounts table.
5. **Player identity**: Run Count players exist only inside the JSON (`"0-3"`, "Player4"); there is no player table to merge. Nothing to dedupe today; the single existing match has placeholder names and is migrated **unlinked**.

## Existing data migration requirements

| Source | Rows | Target | Rule |
|---|---|---|---|
| runcount.users | 1 | cricket.admin (rollid 3 Scorer) | insert if no case-insensitive username clash; on clash insert `<name>_rc` and record it; never touch existing admin rows |
| runcount.matches | 1 | cricket.score_matches | new id; `public_id` kept (unless it already exists); scorer remapped via id map; `fixture_id`/`team ids` NULL (placeholders) |
| derived | — | score_innings / score_batting / score_bowling | rebuilt by the API's scorecard builder (`php artisan npl:rebuild-scorecards`, a new Lumen console command) after import |
| all of the above | — | migration_id_map | one row per migrated record (source db/table/id → target table/id) |

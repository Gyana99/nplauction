# Database Mapping (proposed — not applied)

Target database: `cricket`. All changes are **additive**: new tables, new nullable columns, new rows. No existing table, column or row is dropped, truncated or rewritten.

## New tables

### `tournaments`
| Column | Type | Notes |
|---|---|---|
| id | INT AI PK | |
| name | VARCHAR(150) NOT NULL | seed: `NPL <season_year>` |
| season_year | SMALLINT NOT NULL | from `settings.season_year` |
| format | VARCHAR(10) NOT NULL DEFAULT 'T20' | T20 / ODI / TEST / CUSTOM (Run Count `MatchFormat`) |
| overs_per_innings | SMALLINT NULL | default for new matches |
| players_per_side | TINYINT NOT NULL DEFAULT 11 | |
| points_win / points_tie / points_nr / points_loss | TINYINT | defaults 2 / 1 / 1 / 0 |
| status | VARCHAR(12) DEFAULT 'active' | upcoming / active / completed |
| start_date, end_date | DATE NULL | |
| created_by, created_at, updated_at | | |
UNIQUE (`name`, `season_year`).

### `score_matches` (was `runcount.matches`)
| Column | Type | Source |
|---|---|---|
| id | INT AI PK | new |
| public_id | VARCHAR(16) ascii_bin UNIQUE | `matches.id` |
| tournament_id | INT NULL | fixture's tournament |
| fixture_id | INT NULL UNIQUE | one scored match per fixture → blocks duplicate scoring |
| team_a_id, team_b_id | INT NULL | `team.id` (setup teams[0], teams[1]) |
| scorer_admin_id | INT NOT NULL | `matches.owner_id` via id map |
| title, venue, match_date, format | as Run Count | `matches.*` |
| status | ENUM('live','finished') | `matches.status` |
| result | VARCHAR(300) NULL | `matches.result` |
| winner_team_id | INT NULL | from `state.winner` + team ids |
| toss_winner_team_id | INT NULL, toss_decision VARCHAR(4) NULL | from `state.setup` |
| summary_json MEDIUMTEXT, state_json LONGTEXT, version INT UNSIGNED | | unchanged |
| created_at, updated_at DATETIME(3) | | unchanged |

### `score_innings` (derived, rebuilt on every save)
id PK · match_id FK→score_matches ON DELETE CASCADE · innings_no · batting_team_id NULL · bowling_team_id NULL · batting_side TINYINT (0/1) · kind (normal/super) · runs · wickets · legal_balls · overs_limit NULL · all_out TINYINT · extras_wd/nb/b/lb/pen · target NULL · closed · close_reason. UNIQUE(match_id, innings_no).

### `score_batting` / `score_bowling` (derived)
- batting: id · innings_id FK CASCADE · match_id · engine_player_id VARCHAR(50) · player_id INT NULL (`player_registration.id` when the engine id is `p<id>`) · name · position · runs · balls · fours · sixes · out TINYINT · how_out · retired_hurt.
- bowling: id · innings_id FK CASCADE · match_id · engine_player_id · player_id NULL · name · balls · maidens · runs · wickets · wides · noballs.
Indexes on `player_id` and `match_id`.

Derived tables are written by the API in the same transaction as the match save, computed **server-side from the deliveries** (not from numbers the browser sends). Statistics, points table and NRR read only these tables.

### `migration_id_map`
id · source_db · source_table · source_id VARCHAR(32) · target_table · target_id VARCHAR(32) · note · created_at. UNIQUE(source_db, source_table, source_id). Makes the data migration repeatable.

## Changed existing tables (new nullable columns only)

| Table | Add | Why |
|---|---|---|
| admin | `password_scheme VARCHAR(20) NULL` | `'runcount'` for migrated scorers; cleared after first successful login + rehash |
| fixtures | `tournament_id INT NULL` (+ index) | backfilled to the seeded tournament |
| fixtures | `scorer_admin_id INT NULL` | which scorer may score this fixture |
| — | `fixtures.runcount_match_id` | **unchanged**; now set to `score_matches.public_id` automatically |

## Role values (`admin.rollid`) — existing values keep their meaning

| rollid | Role | Status |
|---|---|---|
| 0 | Viewer | existing |
| 1 | Organiser (= Super Admin / Admin) | existing |
| 2 | Team owner (= Team Manager) | existing |
| 3 | Scorer | **new** |
| 4 | Auction Manager | **new** |
| 5 | Tournament Manager | **new** |
| player | Player (from `player_registration`) | existing |

## Source → target record mapping

| Source | Target | Id rule |
|---|---|---|
| runcount.users.id = 1 (`Gyana`) | admin (new id, expected 10), rollid 3, team_id 0, password copied, password_scheme `runcount` | via `migration_id_map` |
| runcount.matches.seq = 1 (`hFiPz0b1`) | score_matches (new id, expected 1), public_id `hFiPz0b1`, fixture/teams NULL | via `migration_id_map` |

Matching is never done by numeric id. Users are matched by case-insensitive username; matches by `public_id`.

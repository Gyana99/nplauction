# API Changes (nplbackend)

All responses keep the existing NPL shape `{ status, message, data }`. Staff endpoints need `Authorization: Bearer <token>` from `POST /login`. The role numbers are listed in the table below.

| Role | Name | Can do |
|---|---|---|
| 0 | Viewer | read only |
| 1 | Organiser (Super Admin / Admin) | everything |
| 2 | Team owner (Team Manager) | own squad, roles, saved Playing XI |
| 3 | Scorer **(new)** | score fixtures assigned to them (or unassigned), friendlies |
| 4 | Auction Manager **(new)** | sell / unsold / undo in the auction |
| 5 | Tournament Manager **(new)** | tournaments, fixtures, scorer assignment, scoring |

## New public endpoints (no login)

| Method | Path | Notes |
|---|---|---|
| GET | `/public/live?status=live\|finished` | Scored matches, newest first. Scorer identity is not included. |
| GET | `/public/live/{id}` | Match summary, toss, current batters/bowler/this over, and the server-built scorecard. The raw ball log and scorer identity are not included. `Cache-Control: no-store`. |
| GET | `/public/tournaments` | Tournaments with fixture counts. |
| GET | `/public/points-table?tournament_id=` | Standings with NRR. Defaults to the latest active tournament. |
| GET | `/public/stats/players?tournament_id=` | Batting and bowling aggregates (fixture matches only). |
| GET | `/public/stats/teams?tournament_id=` | Team aggregates. |

## New staff endpoints

| Method | Path | Roles | Notes |
|---|---|---|---|
| GET | `/scoring/matches?tournament_id=&status=` | 0–5 | List. |
| GET | `/scoring/matches/{id}` | 0–5 | Full record including `state` (used for 3 s live polling). |
| GET | `/scoring/fixtures/{id}/setup` | 1,3,5 | Fixture, both squads (sold and approved only), saved XI, defaults, `can_start` / `start_error`. |
| POST | `/scoring/matches` | 1,3,5 | Body `{ state, summary, fixture_id?, team_ids? }` → **201** `{ id, version }`. 409 `already_started` if the fixture already has a match. 422 if a player is not in that team's squad. Names are replaced with the registered names. |
| PUT | `/scoring/matches/{id}` | 1,3,5 | Body `{ state, summary, version }`. Owner or organiser only (403 otherwise). 409 `{code:'conflict', version}` when stale. The players of a fixture match cannot change. Rebuilds scorecard tables and updates the fixture's status, result and winner in the same transaction. |
| DELETE | `/scoring/matches/{id}` | 1 | Deletes the match and its scorecard and resets the fixture to scheduled. |
| GET | `/tournaments` | 0–5 | As public. |
| POST | `/saveTournament` | 1,5 | Create/update. Name + season must be unique. |
| GET | `/stats/points-table`, `/stats/players`, `/stats/teams` | 0–5 | As public. |
| POST | `/staff/scorers` | 1,5 | Accounts with role 1, 3 or 5 (for the scorer select). |
| POST | `/staff/list`, `/staff/save`, `/staff/delete` | 1 | Staff accounts. A password is required for new accounts (8–72 characters) and is stored with the NPL hash. Delete refuses: yourself, the last organiser, a scorer who owns matches. |

## Changed endpoints

| Path | Change |
|---|---|
| `POST /login` | Accounts migrated from Run Count (`admin.password_scheme = 'runcount'`) are checked with Run Count's scheme, bcrypt(base64(sha256(pw))). They are then rehashed to the NPL hash and the scheme is cleared. Other accounts are unchanged. |
| `POST /updateBiding`, `/markUnsold`, `/undoSale` | Allowed roles: 1 → **1, 4** (Auction Manager). Behaviour unchanged. |
| `POST /saveFixture` | Allowed roles: 1 → **1, 5**. New optional `tournament_id` (defaults to the active tournament) and `scorer_admin_id` (must be role 1, 3 or 5, else 422). Once a scored match exists: teams cannot change, and status/result/winner/`runcount_match_id` are kept from scoring. |
| `POST /deleteFixture` | Allowed roles: 1 → **1, 5**. Refused while a scored match exists. |
| Staff group (`/me`, `/allplyer`, `/viewTeam`, `/bidHistory`, `/getSettings`) | Middleware `jwt:0,1,2` → `jwt:0,1,2,3,4,5` so new roles can sign in and read. |
| Settings | New defaults `default_overs` (20), `default_players_per_side` (11), `scorer_friendlies` (1). |

`fixtures.runcount_match_id` keeps its name for compatibility. It now holds the internal `score_matches.public_id`, which the public site links to at `/live/{id}`.

## Console

`php artisan npl:rebuild-scorecards [--match=<public id>]` rebuilds the derived scorecard tables from `state_json`.

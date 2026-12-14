# Project Analysis — Run Count → NPL Auction

Analysis date: 2026-12-09. Everything below was read from the actual files and the live local MariaDB server; nothing was changed.

## 1. Workspace

| Path | What it is | Git |
|---|---|---|
| `E:\Xampp\htdocs\run\run_count` | Run Count (source, read-only) | own repo, branch `main`, **8 modified files + untracked `backend-laravel/`** (the Laravel backend has never been committed) |
| `E:\Xampp\htdocs\run\run_count_backup.bundle` | an existing git bundle of Run Count (20 Nov, before the Laravel backend existed) | — |
| `E:\Xampp\htdocs\run\nplauction` | NPL Auction monorepo (target) | one repo for all three apps, branch `feature/angular-18-upgrade` (pushed to `origin`), 1 untracked upload `nplbackend/storage/uploads/playerimage/1795700453_0SL8emH1.png` |
| `nplauction/npladmin` | NPL Admin (Angular) — **integration target frontend** | same repo |
| `nplauction/nplbackend` | NPL API (Lumen) — **integration target backend** | same repo |
| `nplauction/cricket-auction` | NPL public website (Angular) | same repo |
| `nplauction/cricket.sql` | old phpMyAdmin dump of `cricket` (Dec 2025, plain-text passwords, pre-Phase 3) | tracked |

## 2. Technology stacks

| | Run Count | NPL Auction |
|---|---|---|
| Frontend | Angular **18.2**, standalone components, signals, plain SCSS, no UI library, TS 5.5 | npladmin: Angular **18.2.14**, NgModule root + standalone lazy pages, signals, **Bootstrap 5.3 + bootstrap-icons**, SweetAlert2, jsPDF, TS 5.4.5. cricket-auction: Angular 18, Bootstrap 5 |
| Backend (current) | **Laravel 12** (PHP ^8.2) in `backend-laravel/`, raw `DB::` queries, firebase/php-jwt ^7.2 | **Lumen 10** (PHP ^8.1), raw `DB::table` queries, firebase/php-jwt ^7.2 |
| Backend (legacy) | Node/Express in `backend/` — README says *kept for reference only*; **not ported** | — |
| DB | MariaDB 10.4.32, database `runcount` | same server, database `cricket` |
| Auth | HS256 JWT (`sub`, `name`), `users` table, bcrypt( base64( sha256(password) ) ), hashes stored as `$2a$/$2b$` | HS256 JWT (`iss=npl-api`, `sub`, `role`, `name`, `team`), `admin` table bcrypt `$2y$`; players log in from `player_registration.password_hash` |
| API style | REST JSON (`GET/POST/PUT/DELETE /api/matches`), errors `{error}` | mostly `POST /<verb>` JSON, responses `{status, message, data}`; public `GET /public/*` |
| Live updates | viewers poll every 3 s (Laravel); SSE only in old Node backend | none |

No dependency conflicts that block the merge: same Angular major, same JWT library. The Run Count engine is plain TypeScript with no third-party imports.

## 3. Run Count — what it actually contains

**Backend (`backend-laravel`)** — 3 controllers' worth of logic:
- `AuthController` + `AuthService`: register / login / me, own JWT secret, `ALLOW_REGISTRATION`.
- `MatchController` + `MatchService` + `MatchValidator`: list (public & mine), get, create, update with **optimistic version check** (`WHERE id=? AND version=?` → 409 on conflict), delete. Only the owner may change a match.
- `ApiCors`, `RequireAuth` middleware; rate-limit `throttle:auth`.

Routes: `GET /api/config`, `POST /api/auth/register|login`, `GET /api/auth/me`, `GET|POST /api/matches`, `GET|PUT|DELETE /api/matches/{id}`.

**Frontend (`frontend/src/app`)** — the real business logic lives here:
- `core/engine/engine.ts` (855 lines): full ICC rules engine — legal/illegal balls, wides, no-balls (+free hit), byes, leg-byes, penalty runs, 10 dismissal types (incl. retired hurt/out, timed out), strike rotation, over/bowler restrictions (no consecutive overs, max overs per bowler), innings close, follow-on, declarations, Test days/close of play, DLS-style revised target, super over, tie / draw / no-result, `summarize()` (batting card, bowling card, FoW, extras, partnerships, this over), `matchSummary()`.
- `core/models/models.ts`: `MatchSetup` (title, venue, date, format T20/ODI/TEST/CUSTOM, overs, players per side, 2 teams with players + subs, **toss winner + decision**), `Delivery`, `Innings`, `MatchState`.
- `core/services/match.service.ts`: holds the match being scored, undo history (60 steps), serial saves with retry, conflict handling.
- Pages: login, live list, live match (poll), rules, scorer home, setup (new match incl. teams, playing XI, toss), scorer shell, scoring (ball-by-ball pad), scorecard. Shared: board, match-card, scorecard.

**Storage model:** one row per match; the complete `MatchState` (every delivery) is a JSON document in `matches.state_json`; list columns are derived server-side from that JSON.

## 4. NPL Auction — what it actually contains

**nplbackend (Lumen)** — `routes/web.php`:
- Public: `GET /public/players|players/{key}|teams|teams/{id}/playing-xi|settings|fixtures`, media.
- Login: `POST /login` (staff), `POST /player/login`, `POST /registration`.
- `jwt:0,1,2`: `/me`, `/allplyer`, `/viewTeam`, `/bidHistory`, `/getSettings`.
- `jwt:1` (organiser): accept/reject/update/delete player, reset player password, add/update team, give purse, `updateBiding` (sell), `markUnsold`, `undoSale`, `saveFixture`, `deleteFixture`, `updateSettings`.
- `jwt:2` (team owner): `mypointandhistry`, `assignRole`, `getPlayingXi`, `savePlayingXi`.
- `jwt:player`: `/player/me`, `/player/change-password`.
- Middleware `JwtAuth` (role list, injects `adminid/teamid/created_by` from token), `CorsMiddleware`. Support: `Jwt`, `LoginThrottle`, `Settings`, `ImageStore`. Console `npl:hash-passwords`.
- SQL changes are applied as hand-written idempotent scripts (`database/sql/2026_11_26_phase3.sql`); **no Laravel migrations table** in `cricket`.

**npladmin** — `app-routing.module.ts`, `ShellComponent` (sidebar groups filtered by role), pages: dashboard, players, auction, teams, fixtures, settings, my-team, playing-xi, login. Services: `AdminApiService` (all HTTP), `AuthService` (JWT session in localStorage, role signal), `UiService` (toasts/confirm), `authInterceptor`, `AuthGuard`/`LoginPageGuard` with `data.roles`. Design tokens in `styles/_tokens.scss` (navy / pitch green / orange, Inter + Barlow Condensed).

**cricket-auction (public site)** — fixtures, results, teams, players, auction, registration, player login. Its fixture cards already link to Run Count via `fixtures.runcount_match_id` and `environment.runCountUrl` (`http://localhost:4200/live`).

## 5. Existing integration point

NPL Phase 3 already planned for Run Count: `fixtures.runcount_match_id VARCHAR(16)` stores a Run Count public match id, and the admin Fixtures page shows it. Today that is a manual, cross-app link with no shared players, teams or login.

## 6. Configuration and secrets

- `run_count/backend-laravel/.env`: DB `runcount`, root user, own `JWT_SECRET`, `JWT_EXPIRES_IN=7d`.
- `nplbackend/.env`: DB `cricket`, root user, own `JWT_SECRET`, `JWT_TTL_MINUTES=480`, `JWT_PLAYER_TTL_MINUTES=1440`.
- `npladmin/src/environments/environment.ts`: `apiUrl = http://localhost:7001/run/nplauction/nplbackend/public/` (XAMPP on port 7001); prod points at the live API domain.
- Secret values were not copied into any document.

## 7. Risks found during analysis

1. Run Count's Laravel backend is **uncommitted** — the only copy is the working folder. It must be backed up before anything else.
2. `npladmin` / `nplbackend` / `cricket-auction` share one git repo whose current branch is already pushed; the integration branch must be cut from it locally and not pushed without approval.
3. `cricket.sql` in the repo is stale (plain-text passwords, pre-Phase 3). It is not a valid backup of today's database.
4. The single Run Count match uses placeholder teams ("Team A"/"Team B", "Player1"…), so it cannot be matched to NPL teams or players; it can only be kept as an unlinked historical match.

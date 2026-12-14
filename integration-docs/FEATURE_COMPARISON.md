# Feature Comparison

Legend: **Exists** = implemented and working today · **Partial** = some of it exists · **None** = not in that project · **Port** = move the existing Run Count code into NPL · **New** = must be written (exists in neither project).

## NPL Auction features (all kept as they are)

| Feature | NPL Auction | Run Count | Plan |
|---|---|---|---|
| Admin dashboard | Exists | None | Keep; add scoring tiles (live matches, results) |
| Player registration & approval | Exists (public site + admin) | None (free-text names per match) | Keep — becomes the single player source for scoring |
| Team management, logos, owners | Exists | None (free-text team names per match) | Keep — single team source for scoring |
| Auction, bidding, sell/unsold/undo, purses | Exists (transactions, `bid_history`) | None | Keep unchanged |
| Squad (sold players per team) | Exists | None | Keep — feeds Playing XI and scoring |
| Playing XI (owner's saved XI, batting order) | Exists (one XI per team, not per match) | Partial (picked per match in setup) | Merge: setup screen pre-fills from the saved XI; final XI stored with the match |
| User login / roles | Exists (organiser 1, team owner 2, viewer 0, player) | Exists (single "scorer" type) | Keep NPL; add Scorer role |
| Settings | Exists | None | Keep; add scoring defaults (overs, players per side) |

## Run Count features (from the actual code)

| Requested feature | Run Count | NPL Auction | Plan |
|---|---|---|---|
| Tournament / league management | **None** | Partial (one league per season via `settings.season_year`) | **New**: `tournaments` table, current season seeded as tournament 1, fixtures linked to it |
| Match scheduling | None | Exists (`fixtures`) | Keep NPL fixtures; add tournament + scorer assignment |
| Match management (create / list / delete) | Exists | Partial (fixture rows only) | Port; a scored match is created **from a fixture** (or ad hoc) |
| Playing XI selection per match | Exists (setup page) | Partial | Port, pre-filled from NPL squad + saved XI |
| Toss | Exists (`tossWinner`, `tossDecision`) | None | Port; also stored in columns for reports |
| Live ball-by-ball scoring | Exists (engine + scoring pad) | None | Port |
| Innings management (close, declare, follow-on, super over, Test days, revised target) | Exists | None | Port |
| Batting & bowling scorecards, FoW, partnerships | Exists (`summarize`) | None | Port |
| Extras (wd, nb, b, lb, penalty) & free hit | Exists | None | Port |
| Wickets (10 dismissal types) | Exists | None | Port |
| Overs, bowler limits | Exists | None | Port |
| Undo / correction | Exists (60-step undo) | None | Port |
| Match result (win/tie/draw/no result) | Exists (text + winner index) | Partial (result typed by hand on fixture) | Port; result **written back to the fixture automatically** |
| Concurrent-edit protection | Exists (version check, 409) | n/a | Port; plus unique per-fixture match to stop duplicate scoring |
| Match history | Exists (list of 50) | Partial (fixtures list) | Port, filter by tournament/status |
| Live match updates for viewers | Exists (3 s polling) | None | Port (admin live view + public read API) |
| ICC rules page | Exists | None | Port as an in-app help page |
| Player statistics | **None** | None (only self-reported `prev_runs` etc.) | **New**: built from stored scorecards |
| Team statistics | **None** | None | **New** |
| Points table | **None** | None | **New** |
| Net run rate | **None** | None | **New** (ICC method; all-out innings count full quota of overs) |
| Reports & analytics | **None** | Partial (PDF of squads via jsPDF) | **New**: top run scorers / wicket takers, team summary, CSV/PDF export using existing jsPDF |

## Duplicates and naming conflicts

| Item | Conflict | Resolution |
|---|---|---|
| `users` (Run Count) vs `admin` (NPL) | Two account tables | Merge Run Count users into `admin` as role Scorer; drop nothing |
| `matches` (Run Count) vs `fixtures` (NPL) | Two "match" ideas | Keep both concepts: `fixtures` = schedule, new `score_matches` = scored match, linked 1:1 |
| `AuthService`, `ApiService`, `authGuard`, `authInterceptor`, `LoginComponent` exist in both frontends | Same names | Do **not** port Run Count's; use NPL's |
| Run Count `ScorecardComponent`, `BoardComponent`, `MatchCardComponent` | No NPL equivalent | Port under `pages/scoring/…` and restyle with NPL Bootstrap tokens |
| Player ids | Run Count: strings (`"0-3"`); NPL: ints | Registered players use `"p<player_registration.id>"` inside the engine; ad-hoc names keep generated ids |
| Two JWT secrets / token shapes | Different `iss`, claims | Only NPL tokens; Run Count tokens stop working (users log in again via NPL) |
| `fixtures.runcount_match_id` | Points at an external app | Reused: now holds the public id of the internal `score_matches` row (same 16-char format), so the public site keeps working |
| Legacy Node backend in Run Count | Obsolete | Not ported |

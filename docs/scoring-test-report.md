# Live scoring – test and fix report

Date: 22 Dec 2026 · Scope: admin scorer (`npladmin`, `/matches/:id/score`), scoring API (`nplbackend`), public live pages (`cricket-auction`, `/live`, `/live/:id`).

How the system works: the scoring engine runs in the scorer's browser (`npladmin/src/app/scoring/engine.ts`). After every action the whole match state is saved with `PUT /scoring/matches/{id}` and a version number; the server validates it, stores it in `score_matches.state_json` and rebuilds `score_innings`, `score_batting` and `score_bowling` in the same transaction. The public pages and statistics read those rows. So the cricket rules are tested on the engine, and storage, validation and sync on the API.

## 1. Totals

| Suite | Framework | Executed | Passed | Failed | Blocked |
|---|---|---|---|---|---|
| Engine scenarios + existing engine tests | Karma / Jasmine (`ng test`) | 147 | 147 | 0 | 0 |
| Scoring session (undo, save, conflict, offline, refresh) | Karma / Jasmine | 18 | 18 | 0 | 0 |
| Server rules, scorecard maths, labels | PHPUnit | 12 | 12 | 0 | 0 |
| Scoring API (auth, versions, payloads, DB rows, public sync) | PHPUnit (rolled-back transaction) | 8 | 8 | 0 | 0 |
| Full test match through engine → API store → public pages | Script + browser | 1 | 1 | 0 | 0 |
| Admin scoring page in a browser (popups, responsive widths) | Manual | – | – | – | Blocked: needs a signed-in organiser |
| **Total** | | **186** | **186** | **0** | **1 area** |

Every PASS above was executed in this session; no case is marked passed without a run. Commands:
`cd npladmin && npx ng test --watch=false --browsers=ChromeHeadless` · `cd nplbackend && php vendor/bin/phpunit`.

## 2. Bugs found and fixed

| # | Severity | Bug | Fix | Test |
|---|---|---|---|---|
| 1 | Medium | Wide runs needed two steps with no total shown, and the chip showed `Wd+2` (fixed earlier today) | Wide popup with 0–5, custom, boundary and preview; chips 1WD–5WD | WD-01…06 |
| 2 | High | Server accepted any ball data: wides stored as byes/leg byes, wrong totals, legal wides, bowled off a no-ball, players from another match | Per-ball server validation with the exact reason returned (422) | SRV-01…10, API-12 |
| 3 | High | Unsaved balls were lost if the page was refreshed or the tab closed while offline | Unsaved match kept in local storage with the server version; restored and saved on reload, dropped if someone else saved since | API-05, API-06 |
| 4 | High | No way to correct an earlier ball except undoing everything after it | "Edit ball": change runs / extra type of one of the last 12 balls; every later ball is replayed and re-validated | ED-01…09, UN-11 |
| 5 | Medium | "Hit the ball twice" (Law 34) missing | Added; allowed on normal balls, no-balls and free hits; striker only; no bowler credit | NB-14, WK-10, SRV-06 |
| 6 | Medium | Free hit with a wide allowed stumping / hit wicket | Free hit now only allows the no-ball dismissals (run out, obstructing, hit the ball twice) | FH-02, SRV-06 |
| 7 | Medium | A six could be scored off byes / leg byes, and a 0-run bye / leg bye was accepted | Both refused (engine and server) | NB-11, BL-08, SRV-03 |
| 8 | Medium | Double tap on a run key could record the same ball twice | Taps within 400 ms on the scoring keys / wide confirm are ignored; server also refuses a second save with the same version (409) | API-11 |
| 9 | Low | Partnership did not restart when a batter retired hurt | Resets on retirement (no fall of wicket) | WK-12 |
| 10 | Low | 4 byes / 5 wides coloured like a batter's four (admin chip, public chip, commentary "FOUR (bye)") | Boundary colour only for runs off the bat | BL-06, NB-09, LBL-01 |
| 11 | Low | Fielding stats counted catches and stumpings but not run-outs | `run_outs` added to `/stats/players` | – (code review) |
| 12 | Low | Run out after completed runs showed only `W` | Shows `W+1`, `W+2WD`, `W+1B` (fixed earlier today) | WK-14, WD-09 |

## 3. Cricket rules checked (MCC Laws / ICC playing conditions)

| Law | Rule | Status |
|---|---|---|
| 16 | Winning hit: all runs of a boundary count; target reached closes the match | Verified (RS-02, RS-06) |
| 17 | Over = 6 legal balls; wides / no-balls re-bowled; no consecutive overs; quota = 1/5 of overs | Verified (NS-11, WD-13, OV-01, OV-02) |
| 18 | Odd completed runs change ends; boundary does not; overthrow strike follows completed runs; caught → new batter at striker's end | Verified (NS-02…10, WK-02) |
| 19 | Boundary 4 / 6; six only off the bat | Verified + fixed (NB-11) |
| 21 | No-ball: 1 run + runs off the bat or byes / leg byes; counts as ball faced; only run out, obstructing, hit twice | Verified + fixed (NB-01…17) |
| 22 | Wide: 1 + runs completed, all wides, charged to bowler, not a ball faced; stumped, hit wicket, run out, obstructing | Verified (WD-01…14) |
| 23 | Byes / leg byes not charged to bowler; count as legal balls | Verified (BL-*) |
| 23.2 | Leg byes only if the batter tried to play / avoid the ball | Not machine-checkable: scorer's judgement |
| 25 / 40 | Retired hurt (may return, not a wicket), retired out and timed out (wickets, no bowler credit) | Verified (WK-11…13) |
| 30-39 | Each dismissal: who can be out, bowler credit, fielder required | Verified (WK-01…18) |
| ICC | Free hit after every no-ball, carried over wides and further no-balls, none in Tests | Verified (FH-01…05) |
| ICC | Tie → Super Over (2 wickets, 1 over), repeat on another tie; DLS revised overs / target | Verified (RS-03, RS-04, RS-10) |

## 4. Test cases (executed results)

### Existing engine regression tests

| ID | Scenario and expected result | Result | Fix applied |
|---|---|---|---|
| REG | AppComponent creates the app shell | PASS |  |
| REG | Test match 4th innings chase: win by wickets and day limits draw the match | PASS |  |
| REG | Test match draw after the last scheduled day | PASS |  |
| REG | Test match follow-on choice appears for a 200+ lead and the follow-on team bats again | PASS |  |
| REG | Test match follow-on thresholds follow ICC | PASS |  |
| REG | Test match no free hit in Tests, no overs limit, declaration allowed | PASS |  |
| REG | basics batter credited with bat runs off a no-ball; byes off a no-ball are extras | PASS |  |
| REG | basics byes and leg-byes are not charged to the bowler; maiden detection | PASS |  |
| REG | basics no-ball: free hit follows, only run out allowed, wides keep the free hit | PASS |  |
| REG | basics odd runs swap strike, boundaries do not, over end swaps | PASS |  |
| REG | basics toss decides the first batting team | PASS |  |
| REG | basics wicket types: bowler credit, run outs are not credited, caught needs a fielder | PASS |  |
| REG | basics wide = 1 penalty run and does not count as a ball; wide boundary scores 5 | PASS |  |
| REG | bowler rules no consecutive overs and one-fifth quota | PASS |  |
| REG | bowler rules quota is enforced | PASS |  |
| REG | innings and results (T20) 5 penalty runs are added as extras | PASS |  |
| REG | innings and results (T20) all out ends the innings and chase win is by wickets | PASS |  |
| REG | innings and results (T20) defending side wins by runs | PASS |  |
| REG | innings and results (T20) tie goes to a super over | PASS |  |
| REG | match summary for the match list has one line per innings and marks the one in progress | PASS |  |
| REG | match summary for the match list nothing is current once the match has finished | PASS |  |
| REG | players per side and extra players 13 a side: the innings lasts until 12 wickets | PASS |  |
| REG | players per side and extra players an extra player can take a catch, and does not appear under "did not bat" | PASS |  |
| REG | players per side and extra players extra players are never offered as the next batter or as a bowler | PASS |  |
| REG | players per side and extra players extra players cannot open the batting or the bowling | PASS |  |
| REG | wides (MCC Law 22) and no-balls (Law 21) a wide does not use up a ball of the over | PASS |  |
| REG | wides (MCC Law 22) and no-balls (Law 21) no-ball + 2 byes = 3, + 2 leg byes = 3, + 4 off the bat = 5 | PASS |  |
| REG | wides (MCC Law 22) and no-balls (Law 21) run out off a wide after 1 run: 2 wides, no bowler wicket, batters crossed | PASS |  |
| REG | wides (MCC Law 22) and no-balls (Law 21) stumped off a wide: 1 wide, wicket to the bowler, no ball faced | PASS |  |
| REG | wides (MCC Law 22) and no-balls (Law 21) wide + 0 = 1WD | PASS |  |
| REG | wides (MCC Law 22) and no-balls (Law 21) wide + 1 = 2WD | PASS |  |
| REG | wides (MCC Law 22) and no-balls (Law 21) wide + 2 = 3WD | PASS |  |
| REG | wides (MCC Law 22) and no-balls (Law 21) wide + 3 = 4WD | PASS |  |
| REG | wides (MCC Law 22) and no-balls (Law 21) wide + boundary = 5WD | PASS |  |
| REG | wides (MCC Law 22) and no-balls (Law 21) wide to the boundary must be 4 and cannot be byes / leg byes | PASS |  |

### BL byes and leg byes (Law 23)

| ID | Scenario and expected result | Result | Fix applied |
|---|---|---|---|
| BL-05 | custom: 5 byes and 7 leg byes | PASS |  |
| BL-06 | bye boundary / leg-bye boundary: 4 extras, strike stays, chip is an extra (not a batter four) | PASS | 4 byes no longer coloured as a batter's four |
| BL-07 | run out while taking a bye: runs completed count as byes, no bowler credit | PASS |  |
| BL-08 | a bye / leg bye needs at least 1 run (0 is a dot ball) unless a run out happened | PASS | 0-run bye / leg bye now refused |
| BL-09 | byes and leg byes do not spoil a maiden | PASS |  |
| BL-10 | bowled / caught / lbw cannot be combined with byes (score them as a normal ball) | PASS |  |
| BL-B1 | 1B: team +1, extras, not the bowler, batter faces a ball | PASS |  |
| BL-B2 | 2B: team +2, extras, not the bowler, batter faces a ball | PASS |  |
| BL-B3 | 3B: team +3, extras, not the bowler, batter faces a ball | PASS |  |
| BL-B4 | 4B: team +4, extras, not the bowler, batter faces a ball | PASS |  |
| BL-LB1 | 1LB: team +1, extras, not the bowler, batter faces a ball | PASS |  |
| BL-LB2 | 2LB: team +2, extras, not the bowler, batter faces a ball | PASS |  |
| BL-LB3 | 3LB: team +3, extras, not the bowler, batter faces a ball | PASS |  |
| BL-LB4 | 4LB: team +4, extras, not the bowler, batter faces a ball | PASS |  |

### ED edit a delivery

| ID | Scenario and expected result | Result | Fix applied |
|---|---|---|---|
| ED-01 | change the last ball from 1 to 2: totals and strike follow | PASS |  |
| ED-02 | change an earlier ball: later balls keep who faced them, all totals recalculated | PASS |  |
| ED-03 | change a wide: 1WD to 3WD | PASS |  |
| ED-04 | change no-ball runs from the bat to leg byes | PASS |  |
| ED-05 | a legal ball cannot become a wide (the overs would move) and the reverse | PASS |  |
| ED-06 | an edit that makes a later dismissal impossible is refused (wide -> no-ball before a bowled) | PASS |  |
| ED-07 | an edit that would reach the target before later balls is refused | PASS |  |
| ED-08 | the batter sent in and the bowler chosen after the last ball are kept | PASS |  |
| ED-09 | runs on a run-out ball can be corrected; the wicket stays | PASS |  |

### NB no-ball (Law 21) and free hit

| ID | Scenario and expected result | Result | Fix applied |
|---|---|---|---|
| FH-01 | free hit after a no-ball: bowled / caught / lbw / stumped refused, run out allowed | PASS | Free-hit list now built from the ball type |
| FH-02 | wide during a free hit: free hit carries on; no stumping off that wide | PASS | Free hit + wide: stumping / hit wicket now refused |
| FH-03 | no-ball on a free hit: the next ball is a free hit again | PASS |  |
| FH-04 | the free hit ends after a legal ball (including byes) | PASS |  |
| FH-05 | no free hits in Test matches | PASS |  |
| NB-01 | no-ball: 1 run, charged to the bowler, counts as a ball faced, not a legal ball | PASS |  |
| NB-02 | no-ball + 1 off the bat: 2 runs, batter +1 | PASS |  |
| NB-03 | no-ball + 2 off the bat: 3 runs, batter +2 | PASS |  |
| NB-04 | no-ball + 3 off the bat: 4 runs, batter +3 | PASS |  |
| NB-05 | no-ball + 4 off the bat: 5 runs, a four for the batter | PASS |  |
| NB-06 | no-ball + 6 off the bat: 7 runs, a six for the batter | PASS |  |
| NB-07 | no-ball + 2 byes = 3: 1 no-ball + 2 byes, bowler charged 1, batter 0 | PASS |  |
| NB-08 | no-ball + 2 leg byes = 3 | PASS |  |
| NB-09 | no-ball + bye boundary = 5: 4 byes, strike stays, not a four for the batter | PASS | Same colour fix |
| NB-10 | no-ball + leg-bye boundary = 5 | PASS |  |
| NB-11 | byes / leg byes can never be a six | PASS | Byes / leg byes can no longer be a six |
| NB-12 | run out off a no-ball after 1 run: 2 runs, no bowler credit | PASS |  |
| NB-13 | bowled, caught, lbw, stumped and hit wicket are not possible off a no-ball | PASS |  |
| NB-14 | hit the ball twice is possible off a no-ball (Law 21.18), no bowler credit | PASS | Added "hit the ball twice" (Law 34) — it was missing |
| NB-15 | consecutive no-balls: no legal ball, each one keeps the free hit | PASS |  |
| NB-16 | winning runs from a no-ball | PASS |  |
| NB-17 | no-ball on the final ball of the innings: innings goes on until a legal ball | PASS |  |

### NS normal scoring

| ID | Scenario and expected result | Result | Fix applied |
|---|---|---|---|
| NS-01 | dot ball: batter faces a ball, no run, strike stays | PASS |  |
| NS-02 | 1 run(s) completed: batter +1, batters change ends | PASS |  |
| NS-03 | 2 run(s) completed: batter +2, strike stays | PASS |  |
| NS-04 | 3 run(s) completed: batter +3, batters change ends | PASS |  |
| NS-05 | 5 run(s) completed: batter +5, batters change ends | PASS |  |
| NS-06 | 7 run(s) completed: batter +7, batters change ends | PASS |  |
| NS-07 | four boundary: 4 runs, a four for the batter, no change of ends | PASS |  |
| NS-08 | six boundary: 6 runs, a six for the batter, no change of ends | PASS |  |
| NS-09 | overthrow to the boundary after 1 run (1 + 4 = 5, Law 19.8): 5 to the batter, not a four, ends change | PASS |  |
| NS-10 | overthrow after 2 runs (2 + 4 = 6, not hit over the rope): not a six, strike stays | PASS |  |
| NS-11 | over completion: 0.5 then 1.0, batters change ends, new bowler needed | PASS |  |
| NS-12 | single off the last ball: the same batter keeps strike for the next over | PASS |  |
| NS-13 | bowler figures: 12 runs off an over = 1.0-0-12-0, economy 12.00 | PASS |  |
| NS-14 | strike rate and current run rate | PASS |  |
| NS-15 | invalid input refused: 8 runs, -1, 2.5, boundary of 5 | PASS |  |

### OV overs and innings

| ID | Scenario and expected result | Result | Fix applied |
|---|---|---|---|
| OV-01 | a bowler cannot bowl two overs in a row | PASS |  |
| OV-02 | bowler quota: 10-over innings = 2 overs each | PASS |  |
| OV-03 | maiden: 6 dots = maiden; a wide or no-ball spoils it | PASS |  |
| OV-04 | overs completed close the innings; target = runs + 1 | PASS |  |
| OV-05 | manual end of innings | PASS |  |
| OV-06 | second innings starts clean: new openers, its own totals and bowlers | PASS |  |
| OV-07 | penalty runs (5) go to extras, not to a batter or bowler | PASS |  |

### RS results

| ID | Scenario and expected result | Result | Fix applied |
|---|---|---|---|
| RS-01 | team batting first wins by runs | PASS |  |
| RS-02 | chasing team wins by wickets with a boundary (all 6 runs count, Law 16.6) | PASS |  |
| RS-03 | tie: Super Over offered; Super Over decides the winner | PASS |  |
| RS-04 | tie called without a Super Over | PASS |  |
| RS-05 | winning runs from byes | PASS |  |
| RS-05 | winning runs from leg byes | PASS |  |
| RS-05 | winning runs from no-ball + bye | PASS |  |
| RS-06 | last-ball win | PASS |  |
| RS-07 | last-wicket win (one wicket left) | PASS |  |
| RS-08 | all out short of the target | PASS |  |
| RS-09 | abandoned / no result | PASS |  |
| RS-10 | rain revision (DLS): reduced overs and revised target | PASS |  |
| RS-11 | nothing can be scored after the match has finished | PASS |  |

### UN/API scoring session (undo, save, conflict, offline)

| ID | Scenario and expected result | Result | Fix applied |
|---|---|---|---|
| API-01 | every change is saved once, in order, with the last version (no duplicates) | PASS |  |
| API-02 | a refused engine action changes nothing and is not saved | PASS |  |
| API-03 | another device saved first (409): scoring stops until reload, no ball applied twice | PASS |  |
| API-04 | network failure: the change is kept and saved by the retry | PASS |  |
| API-05 | page refresh with unsaved balls: they come back and are saved | PASS | Unsaved balls now survive a page refresh |
| API-06 | refresh after someone else saved: stale unsaved balls are dropped, not applied twice | PASS | Stale unsaved balls dropped safely |
| API-07 | 401/403/422 from the server keep the change and show the message | PASS |  |
| UN-01 | undo a run: score, batter, bowler, strike restored | PASS |  |
| UN-02 | undo a boundary | PASS |  |
| UN-03 | undo a wide (extras and bowler runs) | PASS |  |
| UN-04 | undo a no-ball also removes the free hit | PASS |  |
| UN-05 | undo a bye and a leg bye | PASS |  |
| UN-06 | undo a wicket: batter back, wicket and fall of wicket gone, partnership back | PASS |  |
| UN-07 | undo the ball after a free hit (free hit active again) | PASS |  |
| UN-08 | undo the ball that completed an over: bowler and strike restored | PASS |  |
| UN-09 | undo the ball that completed the innings | PASS |  |
| UN-10 | undo the match-winning ball: match live again, result cleared | PASS |  |
| UN-11 | undo an edit | PASS |  |

### WD wide ball (Law 22)

| ID | Scenario and expected result | Result | Fix applied |
|---|---|---|---|
| WD-01 | wide + 0 = 1WD: all wides, charged to the bowler, no ball faced | PASS |  |
| WD-02 | wide + 1 = 2WD: all wides, charged to the bowler, no ball faced | PASS |  |
| WD-03 | wide + 2 = 3WD: all wides, charged to the bowler, no ball faced | PASS |  |
| WD-04 | wide + 3 = 4WD: all wides, charged to the bowler, no ball faced | PASS |  |
| WD-05 | wide + boundary = 5WD: all wides, charged to the bowler, no ball faced | PASS |  |
| WD-06 | custom wide runs: wide + 5 = 6WD, wide + 7 = 8WD | PASS |  |
| WD-07 | a wide can only reach the boundary for 4; wide runs cannot be byes / leg byes | PASS |  |
| WD-08 | stumped off a wide: 1 wide, wicket to the bowler, keeper credited | PASS |  |
| WD-09 | run out off a wide after 1 run: 2 wides, no bowler credit | PASS |  |
| WD-10 | hit wicket off a wide: 1 wide, wicket to the bowler | PASS |  |
| WD-11 | bowled / caught / lbw are not possible off a wide | PASS |  |
| WD-12 | consecutive wides: no legal ball, the over does not move on | PASS |  |
| WD-13 | wide on the last ball of an over: the ball is bowled again, the over ends on the next legal ball | PASS |  |
| WD-14 | winning runs from a wide | PASS |  |

### WK dismissals (Laws 32-40)

| ID | Scenario and expected result | Result | Fix applied |
|---|---|---|---|
| WK-01 | bowled: striker out, bowler credited, "b <bowler>" | PASS |  |
| WK-02 | caught: fielder required; new batter comes in at the striker's end (Law 18.11) | PASS |  |
| WK-03 | caught and bowled: "c & b <bowler>" | PASS |  |
| WK-04 | lbw | PASS |  |
| WK-05 | run out (striker), no run: no bowler credit, fielder named | PASS |  |
| WK-06 | run out (non-striker) | PASS |  |
| WK-07 | stumped: keeper required, bowler credited | PASS |  |
| WK-08 | hit wicket | PASS |  |
| WK-09 | obstructing the field: either batter, no bowler credit | PASS |  |
| WK-10 | hit the ball twice: striker only, no runs, no bowler credit | PASS | Added "hit the ball twice" |
| WK-11 | timed out: the incoming batter is out without facing, no bowler credit | PASS |  |
| WK-12 | retired hurt: not a wicket, may come back; a new partnership starts | PASS | Partnership now resets on retirement |
| WK-13 | retired out: counts as a wicket, no bowler credit | PASS |  |
| WK-14 | wicket with completed runs: run out going for the 3rd after 2 runs | PASS |  |
| WK-15 | wicket on the last ball of an over: the not-out batter takes strike next over | PASS |  |
| WK-16 | last wicket: innings all out | PASS |  |
| WK-17 | bowled / caught / lbw / stumped / hit wicket only apply to the striker | PASS |  |
| WK-18 | the dismissed batter must be at the crease; no new batter twice | PASS |  |

### Server and API (PHPUnit, `nplbackend/tests/Scoring`)

| ID | Scenario and expected result | Result |
|---|---|---|
| SRV-01 | An engine-made innings with every kind of ball is accepted | PASS |
| SRV-02 | Wide runs stored as byes / leg byes refused; bye stored as leg bye refused | PASS |
| SRV-03 | Wide boundary only 4, bye never 6, boundary of 5 refused; NB + 4 byes, NB + 6 accepted | PASS |
| SRV-04 | Wrong totals, negative runs / totals / over numbers, 8 runs refused | PASS |
| SRV-05 | A wide or no-ball marked legal (or a normal ball marked illegal) refused | PASS |
| SRV-06 | Bowled off a no-ball, caught off a wide, bowled / stumped on a free hit refused; run out on free hit, hit twice off a no-ball, hit wicket off a wide accepted | PASS |
| SRV-07 | Bowled of the non-striker, caught with runs refused | PASS |
| SRV-08 | Unknown player, bowler from the batting side, fielder from the batting side, dismissed fielder refused | PASS |
| SRV-09 | Same side batting and bowling refused | PASS |
| SRV-10 | Events: retired hurt / timed out accepted, any other dismissal refused | PASS |
| SC-01 | Scorecard rows: 14 runs, 5 wd / 1 nb / 3 b / 1 lb, maiden with byes, bowler 2-0-10-1, batter 4 (8) 1×4, "b B2" | PASS |
| LBL-01 | Public labels 1WD, 5WD, W+1, W+1WD, 4b, 2nb; 4 byes not coloured as a four | PASS |
| API-08 | PUT without a token → 401 | PASS |
| API-09 | Another scorer (403) or a team-owner role (403); nothing stored | PASS |
| API-10 | Valid save → version 2; `score_innings` 10 runs, 3 wd, 1 nb, 2 lb; bowler 1 ball 8 runs; batter 4 (2) 1×4 | PASS |
| API-11 | Same save twice (double click / two tabs) → second is 409 `conflict`, version stays 2 | PASS |
| API-12 | Wide as byes, bowled off no-ball, negative runs, unknown bowler, bad version → 422 with the reason; nothing stored | PASS |
| API-13 | Unknown match → 404 | PASS |
| API-14 | Organiser correction / undo (saving the earlier state) rebuilds the rows to 0 | PASS |
| API-15 | Public `/public/live/{id}` shows 4 runs, then 0 after the undo (no stale data) | PASS |

### Full match (E2E-01)

A 3-over test match ("TEST – automated QA match", friendly, no tournament) was played through the real engine, covering: run, four, six, 3WD, 5WD, NB + 2 byes, leg bye, 4 byes, caught, stumped off a wide, run out with a run, retired hurt, bowled, NB + 1, lbw (on the free hit's next ball), hit wicket, a chase won with a single. The engine refused one scripted ball, a catch straight after a no-ball, because it was a free hit (correct). Saved through `MatchStore` (same code as the API), then checked:

- Live: 14/1 (1.0), CRR 14.00, target 45, need 31 off 12, RRR 15.50, partnership 3 (3), recent balls `4 6 1WD W 2 1 0`.
- 1st innings 44/5 (3.0), extras wd 9, nb 2, b 6, lb 1 (checked by hand ball by ball); bowlers 1.0-0-22-1, 1.0-0-9-2, 1.0-0-6-1; fall of wickets 8/1 (0.3) … 41/5 (2.2); commentary "1 leg bye (free hit)".
- Finished: "QA Bravo won by 9 wickets", best batsman QA Bravo P3 34 (8), best bowler QA Bravo P2 2/9; shown on `/live/:id` at 375 px and 1440 px with no sideways scroll.
- The test match was deleted afterwards; the 3 existing matches were not touched and still pass the new validation.

## 5. Files changed

Frontend (admin, `npladmin/src/`):
- `app/scoring/engine.ts` – dismissal rules, extras validation, `editBall`, partnership, chip text / colours
- `app/scoring/models.ts` – `hit the ball twice`
- `app/scoring/match-session.service.ts` – refresh-safe unsaved changes
- `app/pages/score/score.component.ts` – wide popup, edit-ball popup, double-tap guard, restored notice
- `styles/_scoring.scss` – popup styles
- Tests: `app/scoring/engine.scenarios.spec.ts` (new), `app/scoring/match-session.service.spec.ts` (new), `app/scoring/engine.spec.ts`

Frontend (public, `cricket-auction/src/`): `app/shared/components/match/ball-strip.component.ts`, `app/core/models/models.ts`, `app/pages/live-match/live-match.component.html/.scss`

Backend (`nplbackend/`):
- `app/Support/Scoring/MatchValidator.php` – per-ball rules, player / side checks, reason in `$lastError`
- `app/Http/Controllers/ScoringController.php` – returns the reason on 422
- `app/Support/Scoring/MatchInsights.php` – labels, boundary colour, commentary, over numbers
- `app/Http/Controllers/StatsController.php` – `run_outs`
- Tests: `tests/Scoring/ScoringTestHelpers.php`, `ScoringRulesTest.php`, `ScoringApiTest.php` (new)

Database: no schema change and no migration needed. Existing rows are compatible (all 3 matches re-validated).

API changes: `PUT /scoring/matches/{id}` now returns 422 with the failed rule as `message` (was "Invalid match data"); `/stats/players` rows have a new `run_outs` field; public ball chips have `overNo`.

## 6. Remaining issues and limitations

- **Admin page not checked in a browser**: sign-in needs a password and a security code, which only you can enter. Popups, touch targets and widths 320–1440 px on `/matches/:id/score` still need a visual check.
- **Playwright / Cypress**: not installed in the project; adding them means downloading browser binaries. Browser-level flows were covered by the Karma tests, the API tests and the full-match run instead.
- **Run-out end**: the engine does not record at which end a run-out happened, so after a run-out with runs the new batter always takes the slot left empty; there is no control to put them at the other end.
- **Edit ball**: limited to the last 12 balls of the innings in progress, and a legal ball cannot become a wide / no-ball (use Undo); edits after the innings closed are refused (use Undo).
- **Player of the Match, Orange / Purple Cap**: not stored or configured in this project; best batter / bowler are computed per match.
- **"Cancelled" result**: there is "Abandon — no result" but no separate "cancelled" outcome.
- **Partnership balls**: admin counts legal balls, the public page counts balls faced (includes no-balls).

## 7. Deployment checklist

1. Back up the `cricket` database (no schema change, but scoring validation is stricter).
2. Deploy `nplbackend` (PHP files above); run `php vendor/bin/phpunit` on the server copy.
3. Build and deploy `npladmin` (`npx ng build`) and `cricket-auction` (`npx ng build`).
4. Hard-refresh scorer devices so the new engine is loaded before the next live match (old and new engines produce the same data).
5. Score one test ball and undo it on a friendly match; check `/live/:id` updates.

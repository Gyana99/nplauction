<?php
// Integration API tests against cricket_integration_test via XAMPP. Usage: php it_api.php <scratchpad>
// sim.js: npx esbuild sim.ts --bundle --platform=node --outfile=<dir>/sim.js --alias:scoring=<npladmin>/src/app/scoring
// it_pw.txt: the test accounts' password (created locally in the test database, never committed).
$sp = $argv[1];
// IT_BASE: a backend serving cricket_integration_test, e.g. DB_DATABASE=cricket_integration_test php -S 127.0.0.1:7011 -t public
$base = getenv('IT_BASE') ?: 'http://localhost:7001/run/nplauction/nplbackend/public/';
$pw = trim(file_get_contents("$sp/it_pw.txt"));
$pass = 0; $fail = 0; $log = [];
register_shutdown_function(function () { global $log, $pass, $fail; echo implode("
", $log), "

PASSED $pass  FAILED $fail
"; });
function req($method, $path, $body = null, $token = null) {
    global $base;
    $h = "Content-Type: application/json\r\nAccept: application/json\r\n" . ($token ? "Authorization: Bearer $token\r\n" : '');
    $ctx = stream_context_create(['http' => ['method' => $method, 'header' => $h, 'content' => $body === null ? '' : json_encode($body), 'ignore_errors' => true, 'timeout' => 30]]);
    $raw = @file_get_contents($base . $path, false, $ctx);
    preg_match('#HTTP/\S+ (\d+)#', $http_response_header[0] ?? '', $m);
    return [(int) ($m[1] ?? 0), json_decode($raw ?: 'null', true), $raw];
}
function check($name, $cond, $info = '') {
    global $pass, $fail, $log;
    if ($cond) { $pass++; $log[] = "PASS  $name"; } else { $fail++; $log[] = "FAIL  $name  $info"; }
}
function db($sql) { $o = []; exec('E:/Xampp/mysql/bin/mysql -uroot cricket_integration_test -N -e ' . escapeshellarg($sql), $o); return array_map(fn ($l) => rtrim($l, "\r"), $o); }

// ---- 1. Auth ----
$tok = [];
foreach (['it_org', 'it_tm', 'it_am', 'it_sc', 'it_sc2', 'it_view', 'it_owner3'] as $u) {
    [$c, $j] = req('POST', 'login', ['userid' => $u, 'password' => $pw]);
    $tok[$u] = $j['token'] ?? ($j['data']['token'] ?? null);
    check("login $u", $c === 200 && $tok[$u], "HTTP $c " . json_encode($j));
}
[$c] = req('POST', 'login', ['userid' => 'it_org', 'password' => 'wrong-password']);
check('login with wrong password is refused', $c >= 400, "HTTP $c");
[$c, $j] = req('POST', 'login', ['userid' => 'it_rc', 'password' => $pw]);
check('login with a Run Count-format password', $c === 200, "HTTP $c " . json_encode($j));
check('Run Count password rehashed to NPL format', db("select ifnull(password_scheme,'NULL'), left(password,4) from admin where userId='it_rc'")[0] === "NULL\t\$2y\$", json_encode(db("select password_scheme from admin where userId='it_rc'")));
[$c] = req('POST', 'login', ['userid' => 'it_rc', 'password' => $pw]);
check('second login after rehash', $c === 200, "HTTP $c");

// ---- 2. Permissions ----
[$c] = req('GET', 'scoring/matches');
check('no token -> 401 on /scoring/matches', $c === 401, "HTTP $c");
[$c] = req('GET', 'scoring/matches', null, $tok['it_view']);
check('viewer can list matches', $c === 200, "HTTP $c");
[$c] = req('POST', 'scoring/matches', ['state' => []], $tok['it_view']);
check('viewer cannot create a match (403)', $c === 403, "HTTP $c");
[$c] = req('POST', 'scoring/matches', ['state' => []], $tok['it_owner3']);
check('team owner cannot create a match (403)', $c === 403, "HTTP $c");
[$c] = req('POST', 'updateBiding', ['player_id' => 11, 'team_id' => 3, 'bid_amount' => 100], $tok['it_sc']);
check('scorer cannot sell in auction (403)', $c === 403, "HTTP $c");
[$c] = req('POST', 'saveFixture', ['match_no' => 99, 'team_a_id' => 3, 'team_b_id' => 4, 'match_date' => '2026-12-12 10:00:00'], $tok['it_sc']);
check('scorer cannot save fixtures (403)', $c === 403, "HTTP $c");
[$c] = req('POST', 'saveFixture', ['match_no' => 99, 'team_a_id' => 3, 'team_b_id' => 4, 'match_date' => '2026-12-12 10:00:00'], $tok['it_am']);
check('auction manager cannot save fixtures (403)', $c === 403, "HTTP $c");
[$c] = req('POST', 'staff/list', [], $tok['it_tm']);
check('tournament manager cannot list staff (403)', $c === 403, "HTTP $c");
[$c] = req('POST', 'staff/list', [], $tok['it_org']);
check('organiser can list staff', $c === 200, "HTTP $c");

// ---- 3. Auction (auction manager) ----
$before = (int) db('select amount from team where id=3')[0];
foreach ([11 => 3, 12 => 3, 13 => 3, 14 => 4, 15 => 4, 16 => 4] as $p => $t) {
    [$c, $j] = req('POST', 'updateBiding', ['player_id' => $p, 'team_id' => $t, 'bid_amount' => 100], $tok['it_am']);
    check("auction manager sells player $p to team $t", $c === 200 && ($j['status'] ?? false), "HTTP $c " . json_encode($j));
}
check('team 3 purse reduced by 300', (int) db('select amount from team where id=3')[0] === $before - 300);
[$c, $j] = req('POST', 'updateBiding', ['player_id' => 11, 'team_id' => 4, 'bid_amount' => 100], $tok['it_am']);
check('selling an already sold player is refused (409)', $c === 409, "HTTP $c");
[$c, $j] = req('POST', 'undoSale', ['player_id' => 13], $tok['it_am']);
check('auction manager undoes a sale', $c === 200, "HTTP $c " . json_encode($j));
check('undo returns player to pool and refunds', db("select ifnull(auction_status,'NULL'),team from player_registration where id=13")[0] === "NULL\t0" && (int) db('select amount from team where id=3')[0] === $before - 200, json_encode(db("select auction_status,team from player_registration where id=13")));
[$c] = req('POST', 'updateBiding', ['player_id' => 13, 'team_id' => 3, 'bid_amount' => 100], $tok['it_am']);
check('player resold after undo', $c === 200, "HTTP $c");

// ---- 4. Tournament + fixture (tournament manager) ----
$scId = (int) db("select id from admin where userId='it_sc'")[0];
[$c, $j] = req('POST', 'saveFixture', ['match_no' => 901, 'stage' => 'League', 'team_a_id' => 3, 'team_b_id' => 4, 'venue' => 'IT ground', 'match_date' => '2026-12-12 10:00:00', 'scorer_admin_id' => $scId], $tok['it_tm']);
$fx = (int) ($j['data']['id'] ?? 0);
check('tournament manager creates fixture with scorer', $c === 200 && $fx, "HTTP $c " . json_encode($j));
check('fixture defaults to the active tournament', db("select tournament_id from fixtures where id=$fx")[0] === db("select id from tournaments where status='active' order by id limit 1")[0]);
[$c, $j] = req('POST', 'saveFixture', ['match_no' => 902, 'team_a_id' => 3, 'team_b_id' => 4, 'match_date' => '2026-12-13 10:00:00', 'scorer_admin_id' => (int) db("select id from admin where userId='it_view'")[0]], $tok['it_tm']);
check('a viewer cannot be assigned as scorer (422)', $c === 422, "HTTP $c " . json_encode($j));

// ---- 5. Start scoring ----
[$c, $j] = req('GET', "scoring/fixtures/$fx/setup", null, $tok['it_sc2']);
check('other scorer sees fixture as not startable', $c === 200 && empty($j['data']['can_start']), "HTTP $c " . json_encode($j['data']['start_error'] ?? $j));
[$c, $j] = req('GET', "scoring/fixtures/$fx/setup", null, $tok['it_sc']);
$sq = array_map(fn ($t) => array_column($t['squad'], 'id'), $j['data']['teams'] ?? []);
check('assigned scorer gets setup with both squads', $c === 200 && !empty($j['data']['can_start']) && count($sq) === 2 && count($sq[0]) === 3 && count($sq[1]) === 3, "HTTP $c " . json_encode($sq));

$sim = function ($teams) use ($sp) {
    $o = shell_exec('node ' . escapeshellarg("$sp/sim.js") . ' ' . escapeshellarg(base64_encode(json_encode($teams))));
    $r = []; foreach (json_decode($o, true) as $x) $r[$x['tag']] = $x; return $r;
};
$S = $sim([['name' => 'T3', 'ids' => $sq[0]], ['name' => 'T4', 'ids' => $sq[1]]]);

// squad check: foreign player
$bad = $sim([['name' => 'T3', 'ids' => [$sq[0][0], $sq[0][1], $sq[1][0]]], ['name' => 'T4', 'ids' => $sq[1]]]);
[$c, $j] = req('POST', 'scoring/matches', ['state' => $bad['start']['state'], 'summary' => $bad['start']['summary'], 'fixture_id' => $fx, 'team_ids' => [3, 4]], $tok['it_sc']);
check('player from another squad is rejected (422)', $c === 422 && stripos($j['message'] ?? '', 'Invalid match data') === false, "HTTP $c " . json_encode($j['message'] ?? $j));

[$c, $j] = req('POST', 'scoring/matches', ['state' => $S['start']['state'], 'summary' => $S['start']['summary'], 'fixture_id' => $fx, 'team_ids' => [3, 4]], $tok['it_sc2']);
check('unassigned scorer cannot start (403/409/422)', in_array($c, [403, 409, 422], true), "HTTP $c");
[$c, $j] = req('POST', 'scoring/matches', ['state' => $S['start']['state'], 'summary' => $S['start']['summary'], 'fixture_id' => $fx, 'team_ids' => [3, 4]], $tok['it_sc']);
$mid = $j['data']['id'] ?? null; $ver = $j['data']['version'] ?? null;
check('assigned scorer starts the match (201)', $c === 201 && $mid, "HTTP $c " . json_encode($j));
check('fixture is live and linked', db("select status, runcount_match_id from fixtures where id=$fx")[0] === "live\t$mid");
check('names replaced with registered names', strpos(json_encode(db("select state_json from score_matches where public_id='$mid'")), 'IT Player') !== false);
[$c, $j] = req('POST', 'scoring/matches', ['state' => $S['start']['state'], 'summary' => $S['start']['summary'], 'fixture_id' => $fx, 'team_ids' => [3, 4]], $tok['it_sc']);
check('second start of same fixture refused (409)', $c === 409, "HTTP $c");

// ---- 6. Ball by ball saves ----
$save = function ($tag, $v, $t) use (&$S, $mid) {
    $x = $S[$tag];
    // The server replaced names, keep ours consistent with the server copy: names are not compared for fixture matches beyond player ids.
    return req('PUT', "scoring/matches/$mid", ['state' => $x['state'], 'summary' => $x['summary'], 'version' => $v], $t);
};
[$c, $j] = $save('mid1', $ver, $tok['it_sc']);
check('save after 3 balls', $c === 200, "HTTP $c " . json_encode($j));
$v2 = $j['data']['version'] ?? null;
[$c, $j] = $save('end1', $ver, $tok['it_sc']);
check('stale version save refused (409 conflict)', $c === 409 && ($j['code'] ?? '') === 'conflict', "HTTP $c " . json_encode($j));
[$c] = $save('end1', $v2, $tok['it_sc2']);
check('another scorer cannot save this match (403)', $c === 403, "HTTP $c");
[$c, $j] = req('GET', "public/live/$mid");
check('public live view while live', $c === 200 && ($j['data']['status'] ?? '') === 'live' && !empty($j['data']['current']) && !isset($j['data']['ownerName']) && !isset($j['data']['state']), "HTTP $c " . substr(json_encode($j), 0, 300));
[$c, $j] = $save('end1', $v2, $tok['it_sc']);
$v3 = $j['data']['version'] ?? null;
check('save end of innings 1', $c === 200, "HTTP $c " . json_encode($j));
[$c, $j] = req('POST', 'saveFixture', ['id' => $fx, 'match_no' => 901, 'team_a_id' => 4, 'team_b_id' => 3, 'match_date' => '2026-12-12 10:00:00'], $tok['it_tm']);
check('teams of a scored fixture cannot be changed', $c >= 400, "HTTP $c");
[$c, $j] = req('POST', 'deleteFixture', ['id' => $fx], $tok['it_tm']);
check('a scored fixture cannot be deleted', $c >= 400, "HTTP $c");
[$c, $j] = $save('final', $v3, $tok['it_sc']);
check('save final ball', $c === 200, "HTTP $c " . json_encode($j));

// ---- 7. Result, scorecard, standings ----
$f = db("select status, result_text, winner_team_id from fixtures where id=$fx")[0];
check('fixture completed with result and winner', $f === "completed\tT3 won by 21 runs\t3", $f);
$inn = db("select innings_no, runs, wickets, legal_balls from score_innings i join score_matches m on m.id=i.match_id where m.public_id='$mid' order by innings_no");
check('server scorecard innings 22/1 (12) and 1/2 (4)', $inn === ["1\t22\t1\t12", "2\t1\t2\t4"], json_encode($inn));
$bat = db("select sum(runs) from score_batting b join score_matches m on m.id=b.match_id where m.public_id='$mid'");
check('batting runs = 22 + 1 - 1 wide = 22', $bat[0] === '22', json_encode($bat));
[$c, $j] = req('GET', 'public/points-table');
$rows = []; foreach ($j['data'] ?? [] as $r) $rows[$r['team_id']] = $r;
check('points table: team 3 won 2 pts', ($rows[3]['won'] ?? null) === 1 && ($rows[3]['points'] ?? null) === 2, json_encode($rows[3] ?? null));
check('points table: team 4 lost 0 pts', ($rows[4]['lost'] ?? null) === 1 && ($rows[4]['points'] ?? null) === 0, json_encode($rows[4] ?? null));
check('NRR team 3 = 22/2 - 1/2 = +10.5 (all out counts full 2 overs)', abs(($rows[3]['nrr'] ?? 0) - 10.5) < 0.001, json_encode($rows[3]['nrr'] ?? null));
check('NRR team 4 = -10.5', abs(($rows[4]['nrr'] ?? 0) + 10.5) < 0.001, json_encode($rows[4]['nrr'] ?? null));
[$c, $j] = req('GET', 'public/stats/players');
$ps = []; foreach ($j['data'] ?? [] as $p) $ps[$p['player_id']] = $p;
$runs = array_sum(array_map(fn ($p) => $p['batting']['runs'], array_intersect_key($ps, array_flip(array_merge($sq[0], $sq[1])))));
$wk = array_sum(array_map(fn ($p) => $p['bowling']['wickets'], array_intersect_key($ps, array_flip(array_merge($sq[0], $sq[1])))));
check('player stats: 22 runs, 3 bowler wickets', $c === 200 && $runs === 22 && $wk === 3, "runs $runs wk $wk");
[$c, $j] = req('GET', "public/live/$mid");
check('public scorecard after finish', $c === 200 && ($j['data']['status'] ?? '') === 'finished' && count($j['data']['scorecard'] ?? []) === 2, "HTTP $c");
[$c] = req('PUT', "scoring/matches/$mid", ['state' => $S['final']['state'], 'summary' => $S['final']['summary'], 'version' => $v3 + 1], $tok['it_org']);
check('organiser may save any match', $c === 200, "HTTP $c");

// IT_KEEP_MATCH=1: stop here and keep the finished match (for browser testing). it_reset.sql removes it.
if (getenv('IT_KEEP_MATCH')) { exit; }

// ---- 7b. Registration v2 (needs the finished match above) ----
require __DIR__ . '/it_registration.php';

// ---- 8. Delete (organiser only) ----
[$c] = req('DELETE', "scoring/matches/$mid", null, $tok['it_tm']);
check('tournament manager cannot delete a match (403)', $c === 403, "HTTP $c");
[$c] = req('DELETE', "scoring/matches/$mid", null, $tok['it_org']);
check('organiser deletes the match', $c === 200, "HTTP $c");
check('fixture back to scheduled, child rows removed', db("select status, ifnull(runcount_match_id,'NULL'), ifnull(winner_team_id,'NULL') from fixtures where id=$fx")[0] === "scheduled\tNULL\tNULL" && db("select count(*) from score_innings i left join score_matches m on m.id=i.match_id where m.id is null")[0] === '0', json_encode(db("select status,runcount_match_id from fixtures where id=$fx")));
[$c] = req('POST', 'deleteFixture', ['id' => $fx], $tok['it_tm']);
check('fixture deletable again once match removed', $c === 200, "HTTP $c");

// ---- 9. Existing NPL endpoints still work ----
foreach (['public/players', 'public/teams', 'public/fixtures', 'public/settings'] as $p) { [$c] = req('GET', $p); check("existing GET $p", $c === 200, "HTTP $c"); }
foreach (['allplyer', 'viewTeam', 'getSettings', 'me'] as $p) { [$c] = req('POST', $p, [], $tok['it_org']); check("existing POST $p (organiser)", $c === 200, "HTTP $c"); }
[$c] = req('POST', 'getPlayingXi', [], $tok['it_owner3']); check('existing team owner getPlayingXi', $c === 200, "HTTP $c");

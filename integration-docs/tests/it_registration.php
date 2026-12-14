<?php
// Registration v2 API tests. Included by it_api.php after the test match is finished (needs $sq, req(), check(), db()).
// Runs only against cricket_integration_test. Everything it creates is removed at the end.

$png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
$n = 0;
$player = function (array $over = []) use ($png, &$n) {
    $n++;
    return array_merge([
        'name' => 'Reg Test ' . chr(64 + $n), 'dob' => '2000-01-15', 'gender' => 'Male',
        'mobile_no' => '81000000' . sprintf('%02d', $n), 'whatsapp_no' => '81000000' . sprintf('%02d', $n),
        'email' => "regtest$n@example.test", 'address' => '12 Test Street, Test Town 751001', 'district' => 'Khordha', 'state' => 'Odisha',
        'photo' => $png, 'type_of_player' => 'Batsman', 'batting_style' => 'Right-Hand Bat', 'bowling_style' => null,
        'password' => 'TestPass123', 'password_confirmation' => 'TestPass123', 'terms_accepted' => true,
    ], $over);
};
$row = fn ($regNo) => db("select type_of_player, ifnull(batting_style,'NULL'), ifnull(bowling_style,'NULL'), season_year, ifnull(previous_tournament,'NULL'), ifnull(prev_runs,'NULL'), ifnull(prev_wickets,'NULL'), ifnull(availability,'NULL'), ifnull(emergency_contact,'NULL') from player_registration where registration_no='$regNo'")[0] ?? '';

// Setup: next season is 2027.
db("update settings set value='2027' where `key`='season_year'");

[$c] = req('POST', 'registration/previous-performance', ['registration_no' => 'IT-002', 'mobile_no' => '9000000012']);
check('old previous-performance lookup endpoint removed (404)', $c === 404, "HTTP $c");

// ---- Conditional styles ----
$reg = fn ($p) => req('POST', 'registration', $p);
[$c, $j] = $reg($player(['type_of_player' => 'Batsman', 'bowling_style' => 'Right-Arm Fast']));
$r1 = $j['registration_no'] ?? '';
check('Batsman: no bowling style needed; a sent one is discarded', $c === 201 && str_starts_with($r1, 'NPL27-') && $row($r1) === "Batsman\tRight-Hand Bat\tNULL\t2027\tNULL\tNULL\tNULL\tNULL\tNULL", "HTTP $c " . json_encode($j) . ' ' . $row($r1));
[$c, $j] = $reg($player(['type_of_player' => 'Bowler', 'batting_style' => null, 'bowling_style' => 'Left-Arm Orthodox Spin']));
$r2 = $j['registration_no'] ?? '';
check('Bowler: no batting style needed, bowling stored', $c === 201 && $row($r2) === "Bowler\tNULL\tLeft-Arm Orthodox Spin\t2027\tNULL\tNULL\tNULL\tNULL\tNULL", "HTTP $c " . $row($r2));
[$c, $j] = $reg($player(['type_of_player' => 'Bowler', 'batting_style' => 'Left-Hand Bat', 'bowling_style' => null]));
check('Bowler without bowling style refused (422 on bowling_style)', $c === 422 && isset($j['errors']['bowling_style']), "HTTP $c " . json_encode($j['errors'] ?? $j));
[$c, $j] = $reg($player(['type_of_player' => 'All-Rounder', 'bowling_style' => null]));
check('All-Rounder without bowling style refused (422)', $c === 422 && isset($j['errors']['bowling_style']), "HTTP $c");
[$c, $j] = $reg($player(['type_of_player' => 'All-Rounder', 'batting_style' => 'Left-Hand Bat', 'bowling_style' => 'Right-Arm Medium Fast']));
$r3 = $j['registration_no'] ?? '';
check('All-Rounder with both styles stored', $c === 201 && $row($r3) === "All-Rounder\tLeft-Hand Bat\tRight-Arm Medium Fast\t2027\tNULL\tNULL\tNULL\tNULL\tNULL", "HTTP $c " . $row($r3));
[$c, $j] = $reg($player(['type_of_player' => 'Wicketkeeper-Batsman', 'batting_style' => null]));
check('Wicketkeeper-Batsman without batting style refused (422)', $c === 422 && isset($j['errors']['batting_style']), "HTTP $c");
[$c, $j] = $reg($player(['type_of_player' => 'Wicketkeeper-Batsman', 'bowling_style' => 'Right-Arm Off Spin']));
$r4 = $j['registration_no'] ?? '';
check('Wicketkeeper-Batsman stored, bowling discarded', $c === 201 && $row($r4) === "Wicketkeeper-Batsman\tRight-Hand Bat\tNULL\t2027\tNULL\tNULL\tNULL\tNULL\tNULL", "HTTP $c " . $row($r4));
[$c] = $reg($player(['type_of_player' => 'Wicket Keeper']));
check('old type label "Wicket Keeper" refused for new registrations (422)', $c === 422, "HTTP $c");
[$c] = $reg($player(['batting_style' => 'Right Handed']));
check('old batting label "Right Handed" refused (422)', $c === 422, "HTTP $c");
[$c] = $reg($player(['type_of_player' => 'Bowler', 'bowling_style' => 'Right Arm Spin']));
check('old bowling label "Right Arm Spin" refused (422)', $c === 422, "HTTP $c");

// ---- Per-season duplicates ----
[$c, $j] = $reg($player(['mobile_no' => '8100000001', 'whatsapp_no' => '8100000001']));
check('same mobile twice in season 2027 refused (409)', $c === 409 && isset($j['errors']['mobile_no']), "HTTP $c");
[$c, $j] = $reg($player(['email' => 'REGTEST1@example.test']));
check('same email (any case) twice in season 2027 refused (409)', $c === 409 && isset($j['errors']['email']), "HTTP $c");
[$c, $j] = $reg($player(['mobile_no' => '7205579189', 'whatsapp_no' => '7205579189']));
$r5 = $j['registration_no'] ?? '';
check('mobile used in season 2026 may register for 2027 (201)', $c === 201, "HTTP $c " . json_encode($j));

// ---- Previous season: optional self-reported totals ----
[$c, $j] = $reg($player(['played_previous' => true, 'previous_tournament' => 'NPL 2026', 'prev_runs' => 245, 'prev_wickets' => 12]));
$r6 = $j['registration_no'] ?? '';
check('played NPL 2026: runs and wickets stored', $c === 201 && $row($r6) === "Batsman	Right-Hand Bat	NULL	2027	NPL 2026	245	12	NULL	NULL", "HTTP $c " . $row($r6));
[$c, $j] = $reg($player(['played_previous' => true, 'previous_tournament' => 'NPL 2026']));
$r7 = $j['registration_no'] ?? '';
check('played NPL 2026 with totals left blank is accepted', $c === 201 && $row($r7) === "Batsman	Right-Hand Bat	NULL	2027	NPL 2026	NULL	NULL	NULL	NULL", "HTTP $c " . $row($r7));
[$c, $j] = $reg($player(['played_previous' => false, 'previous_tournament' => 'NPL 2026', 'prev_runs' => 99, 'prev_wickets' => 3]));
$r8 = $j['registration_no'] ?? '';
check('answered No: totals sent anyway are discarded', $c === 201 && $row($r8) === "Batsman	Right-Hand Bat	NULL	2027	NULL	NULL	NULL	NULL	NULL", "HTTP $c " . $row($r8));
[$c, $j] = $reg($player(['played_previous' => true, 'prev_runs' => -5]));
check('negative runs refused (422)', $c === 422 && isset($j['errors']['prev_runs']), "HTTP $c");
[$c, $j] = $reg($player(['played_previous' => true, 'prev_wickets' => 2.5]));
check('fractional wickets refused (422)', $c === 422 && isset($j['errors']['prev_wickets']), "HTTP $c");

// ---- Login still works with the new registration ----
[$c, $j] = req('POST', 'player/login', ['login' => $r6, 'password' => 'TestPass123']);
check('player login with new registration ID', $c === 200 && !empty($j['token'] ?? $j['data']['token'] ?? null), "HTTP $c " . substr(json_encode($j), 0, 200));

// ---- Public stats still served, now with fielding ----
[$c, $j] = req('GET', 'public/stats/players');
$p12 = array_values(array_filter($j['data'] ?? [], fn ($p) => $p['player_id'] === 12))[0] ?? null;
check('public player stats include fielding', $c === 200 && ($p12['fielding']['catches'] ?? null) === 1, "HTTP $c " . json_encode($p12['fielding'] ?? null));

// ---- Cleanup (test database only) ----
$files = db("select photo from player_registration where season_year=2027 and left(registration_no, 6) = 'NPL27-'");
foreach ($files as $file) {
    if ($file !== '' && basename($file) === $file) @unlink(__DIR__ . '/../../nplbackend/storage/uploads/playerimage/' . $file);
}
db("delete from player_registration where season_year=2027 and left(registration_no, 6) = 'NPL27-'");
db("update settings set value='2026' where `key`='season_year'");
check('cleanup: test registrations removed, season back to 2026', db("select count(*) from player_registration where season_year=2027")[0] === '0' && db("select value from settings where `key`='season_year'")[0] === '2026');

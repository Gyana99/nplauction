<?php

/** @var \Laravel\Lumen\Routing\Router $router */

/*
|--------------------------------------------------------------------------
| NPL API routes
|--------------------------------------------------------------------------
| Existing endpoints keep their URLs and request shapes. Since Phase 4 every
| non-public route needs "Authorization: Bearer <token>" from /login or /player/login.
|
| Roles (admin.rollid): 0 viewer, 1 organiser (super admin / admin), 2 team owner, 3 scorer,
| 4 auction manager, 5 tournament manager; "player" = registered player.
| For staff tokens the server fills adminid / teamid / admin / created_by from the token.
*/

$router->get('/', function () use ($router) {
    return $router->app->version();
});

// ---------------- Public (no login) ----------------
$router->get('/storage/uploads/{folder}/{file}', 'MediaController@show');

$router->group(['prefix' => 'public'], function () use ($router) {
    $router->get('/players', 'PublicController@players');
    $router->get('/players/{key}', 'PublicController@player');
    $router->get('/teams', 'PublicController@teams');
    $router->get('/teams/{id:[0-9]+}/playing-xi', 'PublicController@playingXi');
    $router->get('/settings', 'PublicController@settings');
    $router->get('/fixtures', 'PublicController@fixtures');

    // Auction audience display (read-only, public player fields only)
    $router->get('/auction/live', 'AuctionLiveController@show');
    $router->get('/auction/stream', 'AuctionLiveController@stream');

    // Branding and the auction presentation (read-only)
    $router->get('/branding', 'BrandingController@show');
    $router->get('/presentation', 'PresentationController@show');
    $router->get('/presentation/stream', 'PresentationController@stream');

    // Live scores, scorecards and standings (Run Count integration)
    $router->get('/live', 'ScoringController@publicList');
    $router->get('/live/{id:[A-Za-z0-9_-]{1,16}}', 'ScoringController@publicShow');
    $router->get('/results', 'ScoringController@publicResults');
    $router->get('/tournaments', 'TournamentController@index');
    $router->get('/points-table', 'StatsController@pointsTable');
    $router->get('/stats/players', 'StatsController@players');
    $router->get('/stats/teams', 'StatsController@teams');
});

$router->group(['middleware' => 'cors'], function () use ($router) {
    $router->post('/registration', 'RegistrationController@registration');
    $router->post('/login', 'LoginController@login');
    $router->post('/player/login', 'PlayerAuthController@login');

    // ---------------- Any staff member ----------------
    $router->group(['middleware' => 'jwt:0,1,2,3,4,5'], function () use ($router) {
        $router->post('/me', 'LoginController@me');
        $router->post('/allplyer', 'RegistrationController@allPlayer');
        $router->post('/viewTeam', 'TeamController@viewTeam');
        $router->post('/bidHistory', 'TeamController@bidHistory');
        $router->post('/getSettings', 'LeagueAdminController@getSettings');
        $router->get('/organisers', 'OrganiserController@index');

        // Scoring, tournaments and statistics (read)
        $router->get('/scoring/matches', 'ScoringController@index');
        $router->get('/scoring/matches/{id:[A-Za-z0-9_-]{1,16}}', 'ScoringController@show');
        $router->get('/tournaments', 'TournamentController@index');
        $router->get('/stats/points-table', 'StatsController@pointsTable');
        $router->get('/stats/players', 'StatsController@players');
        $router->get('/stats/teams', 'StatsController@teams');
    });

    // ---------------- Live scoring: organiser, scorer, tournament manager ----------------
    $router->group(['middleware' => 'jwt:1,3,5'], function () use ($router) {
        $router->get('/scoring/fixtures/{id:[0-9]+}/setup', 'ScoringController@fixtureSetup');
        $router->post('/scoring/matches', 'ScoringController@store');
        $router->put('/scoring/matches/{id:[A-Za-z0-9_-]{1,16}}', 'ScoringController@update');
    });

    // ---------------- Auction: organiser, auction manager ----------------
    $router->group(['middleware' => 'jwt:1,4'], function () use ($router) {
        $router->post('/updateBiding', 'TeamController@updateBiding');
        $router->post('/markUnsold', 'TeamController@markUnsold');
        $router->post('/undoSale', 'TeamController@undoSale');
        $router->post('/auction/live', 'AuctionLiveController@update');
        $router->get('/presentation', 'PresentationController@admin');
        $router->post('/presentation/control', 'PresentationController@control');
        $router->post('/presentation/settings', 'PresentationController@settings');

        // Pre-auction management: categories, categorisation, player pool
        $router->get('/auction-categories', 'AuctionPoolController@categories');
        $router->post('/auction-categories/save', 'AuctionPoolController@saveCategory');
        $router->post('/auction-categories/status', 'AuctionPoolController@categoryStatus');
        $router->post('/auction-categories/reorder', 'AuctionPoolController@reorderCategories');
        $router->post('/auction-categories/delete', 'AuctionPoolController@deleteCategory');
        $router->get('/auction-pool/players', 'AuctionPoolController@players');
        $router->get('/auction-pool/players/{id:[0-9]+}/history', 'AuctionPoolController@history');
        $router->post('/auction-pool/assign', 'AuctionPoolController@assign');
        $router->post('/auction-pool/unassign', 'AuctionPoolController@unassign');
        $router->post('/auction-pool/base-price', 'AuctionPoolController@basePrice');
        $router->post('/auction-pool/eligibility', 'AuctionPoolController@eligibility');
        $router->post('/auction-pool/include', 'AuctionPoolController@include');
        $router->get('/auction-pool/selector', 'AuctionPoolController@selector');
        $router->post('/auction-pool/start', 'AuctionPoolController@start');
    });

    // ---------------- Fixtures and tournaments: organiser, tournament manager ----------------
    $router->group(['middleware' => 'jwt:1,5'], function () use ($router) {
        $router->post('/saveFixture', 'LeagueAdminController@saveFixture');
        $router->post('/deleteFixture', 'LeagueAdminController@deleteFixture');
        $router->post('/saveTournament', 'TournamentController@save');
        $router->post('/staff/scorers', 'StaffController@scorers');
    });

    // ---------------- Organiser only ----------------
    $router->group(['middleware' => 'jwt:1'], function () use ($router) {
        $router->post('/accept', 'RegistrationController@accept');
        $router->post('/reject', 'RegistrationController@reject');
        $router->post('/updatePlayer', 'RegistrationController@updatePlayer');
        $router->post('/deletePlyer', 'TeamController@deletePlyer');
        $router->post('/admin/player-reset-password', 'PlayerAuthController@adminReset');

        $router->post('/addteam', 'TeamController@addteam');
        $router->post('/updateTeam', 'TeamController@updateTeam');
        $router->post('/giveAmount', 'TeamController@giveAmount');

        $router->post('/updateSettings', 'LeagueAdminController@updateSettings');
        $router->post('/branding', 'BrandingController@save');
        $router->post('/organisers/save', 'OrganiserController@save');
        $router->post('/organisers/status', 'OrganiserController@status');
        $router->post('/organisers/reorder', 'OrganiserController@reorder');
        $router->post('/organisers/delete', 'OrganiserController@delete');

        $router->delete('/scoring/matches/{id:[A-Za-z0-9_-]{1,16}}', 'ScoringController@destroy');
        $router->post('/staff/list', 'StaffController@index');
        $router->post('/staff/save', 'StaffController@save');
        $router->post('/staff/delete', 'StaffController@delete');
    });

    // ---------------- Team owner only (acts on the owner's own team) ----------------
    $router->group(['middleware' => 'jwt:2'], function () use ($router) {
        $router->post('/mypointandhistry', 'TeamController@mypointandhistry');
        $router->post('/assignRole', 'TeamController@assignRole');
        $router->post('/getPlayingXi', 'LeagueAdminController@getPlayingXi');
        $router->post('/savePlayingXi', 'LeagueAdminController@savePlayingXi');
    });

    // ---------------- Registered player ----------------
    $router->group(['middleware' => 'jwt:player'], function () use ($router) {
        $router->get('/player/me', 'PlayerAuthController@me');
        $router->post('/player/change-password', 'PlayerAuthController@changePassword');
    });
});

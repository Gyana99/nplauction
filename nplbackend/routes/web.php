<?php

/** @var \Laravel\Lumen\Routing\Router $router */

/*
|--------------------------------------------------------------------------
| NPL API routes
|--------------------------------------------------------------------------
| Existing endpoints keep their URLs and request shapes. Since Phase 4 every
| non-public route needs "Authorization: Bearer <token>" from /login or /player/login.
|
| Roles (admin.rollid): 1 = organiser, 2 = team owner, 0 = viewer; "player" = registered player.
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
});

$router->group(['middleware' => 'cors'], function () use ($router) {
    $router->post('/registration', 'RegistrationController@registration');
    $router->post('/login', 'LoginController@login');
    $router->post('/player/login', 'PlayerAuthController@login');

    // ---------------- Any staff member (viewer, organiser, team owner) ----------------
    $router->group(['middleware' => 'jwt:0,1,2'], function () use ($router) {
        $router->post('/me', 'LoginController@me');
        $router->post('/allplyer', 'RegistrationController@allPlayer');
        $router->post('/viewTeam', 'TeamController@viewTeam');
        $router->post('/bidHistory', 'TeamController@bidHistory');
        $router->post('/getSettings', 'LeagueAdminController@getSettings');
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

        $router->post('/updateBiding', 'TeamController@updateBiding');
        $router->post('/markUnsold', 'TeamController@markUnsold');
        $router->post('/undoSale', 'TeamController@undoSale');

        $router->post('/saveFixture', 'LeagueAdminController@saveFixture');
        $router->post('/deleteFixture', 'LeagueAdminController@deleteFixture');
        $router->post('/updateSettings', 'LeagueAdminController@updateSettings');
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

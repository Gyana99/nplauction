<?php

/** @var \Laravel\Lumen\Routing\Router $router */

/*
|--------------------------------------------------------------------------
| NPL API routes
|--------------------------------------------------------------------------
| Existing endpoints keep their URLs and request shapes.
| Phase 3 additions are marked. Admin/team routes are NOT protected yet —
| Phase 4 adds JWT auth + role middleware.
*/

$router->get('/', function () use ($router) {
    return $router->app->version();
});

// Uploaded images, at the URL the Angular apps already use (Phase 3).
$router->get('/storage/uploads/{folder}/{file}', 'MediaController@show');

// Public website, read-only (Phase 3).
$router->group(['prefix' => 'public'], function () use ($router) {
    $router->get('/players', 'PublicController@players');
    $router->get('/players/{key}', 'PublicController@player');
    $router->get('/teams', 'PublicController@teams');
    $router->get('/teams/{id:[0-9]+}/playing-xi', 'PublicController@playingXi');
    $router->get('/settings', 'PublicController@settings');
    $router->get('/fixtures', 'PublicController@fixtures');
});

$router->group(['middleware' => 'cors'], function () use ($router) {
    // Registration + login
    $router->post('/registration', 'RegistrationController@registration');
    $router->post('/login', 'LoginController@login');

    // Players (admin)
    $router->post('/allplyer', 'RegistrationController@allPlayer');
    $router->post('/accept', 'RegistrationController@accept');
    $router->post('/reject', 'RegistrationController@reject');                 // Phase 3
    $router->post('/updatePlayer', 'RegistrationController@updatePlayer');
    $router->post('/deletePlyer', 'TeamController@deletePlyer');

    // Teams
    $router->post('/addteam', 'TeamController@addteam');
    $router->post('/viewTeam', 'TeamController@viewTeam');
    $router->post('/updateTeam', 'TeamController@updateTeam');
    $router->post('/giveAmount', 'TeamController@giveAmount');
    $router->post('/mypointandhistry', 'TeamController@mypointandhistry');
    $router->post('/assignRole', 'TeamController@assignRole');

    // Auction
    $router->post('/updateBiding', 'TeamController@updateBiding');
    $router->post('/markUnsold', 'TeamController@markUnsold');                   // Phase 3
    $router->post('/undoSale', 'TeamController@undoSale');                       // Phase 3
    $router->post('/bidHistory', 'TeamController@bidHistory');                   // Phase 3

    // Fixtures, Playing XI, settings (Phase 3)
    $router->post('/saveFixture', 'LeagueAdminController@saveFixture');
    $router->post('/deleteFixture', 'LeagueAdminController@deleteFixture');
    $router->post('/getPlayingXi', 'LeagueAdminController@getPlayingXi');
    $router->post('/savePlayingXi', 'LeagueAdminController@savePlayingXi');
    $router->post('/getSettings', 'LeagueAdminController@getSettings');
    $router->post('/updateSettings', 'LeagueAdminController@updateSettings');
});

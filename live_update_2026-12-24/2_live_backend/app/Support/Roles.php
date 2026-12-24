<?php

namespace App\Support;

/**
 * Staff roles (admin.rollid). 0-2 are the original NPL roles; 3-5 were added with the
 * Run Count integration. Super Admin / Admin = Organiser; Team Manager = Team owner.
 * Players log in separately (role "player").
 */
class Roles
{
    public const VIEWER = 0;
    public const ORGANISER = 1;
    public const TEAM_OWNER = 2;
    public const SCORER = 3;
    public const AUCTION_MANAGER = 4;
    public const TOURNAMENT_MANAGER = 5;

    public const LABELS = [
        0 => 'Viewer',
        1 => 'Organiser',
        2 => 'Team owner',
        3 => 'Scorer',
        4 => 'Auction manager',
        5 => 'Tournament manager',
    ];
}

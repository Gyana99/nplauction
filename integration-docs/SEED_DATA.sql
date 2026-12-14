-- =============================================================================
-- NPL + Run Count integration — required SEED data. Run after DATABASE_MIGRATION.sql.
-- Only inserts missing rows / fills NULLs. Safe to run more than once.
-- =============================================================================

SET NAMES utf8mb4;

-- Scoring defaults (organiser can change them on the Settings page).
INSERT IGNORE INTO `settings` (`key`, `value`) VALUES
  ('default_overs', '20'),
  ('default_players_per_side', '11');

-- The current NPL season becomes tournament "NPL <season_year>".
INSERT IGNORE INTO `tournaments` (`name`, `season_year`, `format`, `overs_per_innings`, `players_per_side`, `status`)
SELECT CONCAT('NPL ', COALESCE((SELECT `value` FROM `settings` WHERE `key` = 'season_year'), YEAR(CURDATE()))),
       COALESCE((SELECT `value` FROM `settings` WHERE `key` = 'season_year'), YEAR(CURDATE())),
       'T20', 20, 11, 'active';

-- Existing fixtures without a tournament belong to the current season's tournament.
UPDATE `fixtures` f
  JOIN `tournaments` t
    ON t.`season_year` = COALESCE((SELECT `value` FROM `settings` WHERE `key` = 'season_year'), YEAR(CURDATE()))
   AND t.`name` = CONCAT('NPL ', t.`season_year`)
   SET f.`tournament_id` = t.`id`
 WHERE f.`tournament_id` IS NULL;

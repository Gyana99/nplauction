-- =============================================================================
-- Season 6 is played in 2027: moves everything of season 2026 to 2027 together.
-- Run AFTER 2026_12_24_branding_presentation.sql and 2026_12_25_auction_player_pool.sql.
-- HOW TO RUN: phpMyAdmin > select the database > Export (backup) > SQL tab > paste > Go.
--
-- Changes only the year (and "2026" in the tournament name). No row is added to or removed
-- from players, teams, bids or matches. Registration numbers (NPL26-0001) and match dates stay.
-- Run it once, before anyone registers for a later season. A second run finds nothing to change.
-- =============================================================================

START TRANSACTION;

UPDATE `tournaments` SET `name` = REPLACE(`name`, '2026', '2027'), `season_year` = 2027 WHERE `season_year` = 2026;
UPDATE `player_registration` SET `season_year` = 2027 WHERE `season_year` = 2026;
UPDATE `organisers` SET `season_year` = 2027 WHERE `season_year` = 2026;
UPDATE `auction_categories` SET `season_year` = 2027 WHERE `season_year` = 2026;
UPDATE `player_auction_categories` SET `season_year` = 2027 WHERE `season_year` = 2026;
UPDATE `auction_player_pool` SET `season_year` = 2027 WHERE `season_year` = 2026;
UPDATE `auction_audit_log` SET `season_year` = 2027 WHERE `season_year` = 2026;
UPDATE IGNORE `auction_presentation_settings` SET `season_year` = 2027 WHERE `season_year` = 2026;
UPDATE `settings` SET `value` = '2027' WHERE `key` = 'season_year' AND `value` = '2026';

COMMIT;

-- =============================================================================
-- NPL + Run Count integration — ROLLBACK
-- Removes ONLY what the integration added. Existing NPL tables and rows are kept.
-- WARNING: this deletes every scored match, scorecard, tournament and migrated
-- scorer account. Take a backup first. Requires explicit approval to run on `cricket`.
-- The source database `runcount` is never touched.
-- =============================================================================

SET NAMES utf8mb4;

-- 1. Accounts created by the integration (migrated scorers). Staff created later by
--    an organiser with roles 3/4/5 are NOT removed; downgrade them by hand if needed.
--    Steps 1 and 2 only run while the integration tables still exist, so the script can be re-run safely.
SET @has_map := (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'migration_id_map');
SET @sql := IF(@has_map > 0,
  'DELETE a FROM `admin` a JOIN `migration_id_map` m ON m.`source_db` = "runcount" AND m.`source_table` = "users" AND m.`target_table` = "admin" AND m.`target_id` = a.`id`',
  'DO 0');
PREPARE st FROM @sql; EXECUTE st; DEALLOCATE PREPARE st;

-- 2. Fixture links written by scoring (fixture rows themselves are kept).
SET @has_sm := (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'score_matches');
SET @sql := IF(@has_sm > 0,
  'UPDATE `fixtures` f JOIN `score_matches` s ON s.`fixture_id` = f.`id` SET f.`runcount_match_id` = NULL',
  'DO 0');
PREPARE st FROM @sql; EXECUTE st; DEALLOCATE PREPARE st;

-- 3. New tables (children first).
DROP TABLE IF EXISTS `score_batting`;
DROP TABLE IF EXISTS `score_bowling`;
DROP TABLE IF EXISTS `score_innings`;
DROP TABLE IF EXISTS `score_matches`;
DROP TABLE IF EXISTS `migration_id_map`;
DROP TABLE IF EXISTS `tournaments`;

-- 4. New columns and indexes.
DROP INDEX IF EXISTS `idx_fixture_tournament` ON `fixtures`;
DROP INDEX IF EXISTS `idx_fixture_scorer` ON `fixtures`;
ALTER TABLE `fixtures` DROP COLUMN IF EXISTS `tournament_id`, DROP COLUMN IF EXISTS `scorer_admin_id`;
ALTER TABLE `admin` DROP COLUMN IF EXISTS `password_scheme`;

-- 5. New settings keys.
DELETE FROM `settings` WHERE `key` IN ('default_overs', 'default_players_per_side');

-- Note: fixtures.status / result_text / winner_team_id values written by live scoring
-- are left as they are (they are valid NPL data).

-- =============================================================================
-- Player registration v2: per-season duplicates and returning players.
-- Additive only: two nullable columns, indexes and one self-referencing FK.
-- No existing column or row is dropped; existing rows only get season_year filled.
-- Idempotent: safe to run more than once. Undo: 2026_12_10_registration_seasons_rollback.sql
-- =============================================================================

SET NAMES utf8mb4;

-- Season the registration belongs to. Duplicate mobile/email checks now apply per season.
ALTER TABLE `player_registration`
  ADD COLUMN IF NOT EXISTS `season_year` SMALLINT UNSIGNED NULL AFTER `registration_no`,
  ADD COLUMN IF NOT EXISTS `previous_registration_id` INT(11) NULL AFTER `season_year`;

ALTER TABLE `player_registration`
  ADD INDEX IF NOT EXISTS `idx_player_season_mobile` (`season_year`, `mobile_no`),
  ADD INDEX IF NOT EXISTS `idx_player_season_email` (`season_year`, `email`),
  ADD INDEX IF NOT EXISTS `idx_player_previous` (`previous_registration_id`);

-- Link from a returning player's new registration to their verified earlier record.
SET @has_fk := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
                 WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_player_previous');
SET @sql := IF(@has_fk = 0,
  'ALTER TABLE `player_registration` ADD CONSTRAINT `fk_player_previous` FOREIGN KEY (`previous_registration_id`) REFERENCES `player_registration` (`id`) ON DELETE SET NULL',
  'DO 0');
PREPARE st FROM @sql; EXECUTE st; DEALLOCATE PREPARE st;

-- Backfill season_year for existing rows (only where it is still empty):
--   1. from the registration number, e.g. NPL26-0004 -> 2026
--   2. otherwise from the season_year setting
--   3. otherwise from the year the row was created
UPDATE `player_registration`
   SET `season_year` = 2000 + CAST(SUBSTRING(`registration_no`, 4, 2) AS UNSIGNED)
 WHERE `season_year` IS NULL AND `registration_no` REGEXP '^NPL[0-9]{2}-[0-9]+$';

UPDATE `player_registration`
   SET `season_year` = (SELECT CAST(`value` AS UNSIGNED) FROM `settings` WHERE `key` = 'season_year')
 WHERE `season_year` IS NULL AND EXISTS (SELECT 1 FROM `settings` WHERE `key` = 'season_year');

UPDATE `player_registration`
   SET `season_year` = YEAR(`created_at`)
 WHERE `season_year` IS NULL AND `created_at` IS NOT NULL;

-- Undo 2026_12_10_registration_seasons.sql. Removes only the two new columns, their indexes and the FK.
-- The links from returning players to their earlier records are lost. Take a backup first.
SET NAMES utf8mb4;

SET @has_fk := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
                 WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_player_previous');
SET @sql := IF(@has_fk > 0, 'ALTER TABLE `player_registration` DROP FOREIGN KEY `fk_player_previous`', 'DO 0');
PREPARE st FROM @sql; EXECUTE st; DEALLOCATE PREPARE st;

DROP INDEX IF EXISTS `idx_player_previous` ON `player_registration`;
DROP INDEX IF EXISTS `idx_player_season_email` ON `player_registration`;
DROP INDEX IF EXISTS `idx_player_season_mobile` ON `player_registration`;
ALTER TABLE `player_registration` DROP COLUMN IF EXISTS `previous_registration_id`, DROP COLUMN IF EXISTS `season_year`;

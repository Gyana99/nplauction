-- =============================================================================
-- Player registration closes by itself at 12 midnight (Indian time) when 24 December 2026 ends.
-- Needs the updated backend. Change or clear the time later in Admin > Settings > Registration.
-- Undo: DELETE FROM `settings` WHERE `key` = 'registration_closes_at';
-- =============================================================================
INSERT INTO `settings` (`key`, `value`) VALUES ('registration_closes_at', '2026-12-25T00:00')
ON DUPLICATE KEY UPDATE `value` = VALUES(`value`);

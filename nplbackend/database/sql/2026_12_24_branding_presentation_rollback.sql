-- Undo 2026_12_24_branding_presentation.sql.
-- WARNING: deletes the branding, organisers, team owner extras and presentation settings that were entered.
-- Put the previous version of the backend back first. Uploaded image files are not deleted.
DROP TABLE IF EXISTS `auction_presentation_state`;
DROP TABLE IF EXISTS `auction_presentation_settings`;
DROP TABLE IF EXISTS `organisers`;
DROP TABLE IF EXISTS `branding_settings`;
ALTER TABLE `team`
  DROP COLUMN IF EXISTS `show_in_presentation`,
  DROP COLUMN IF EXISTS `display_order`,
  DROP COLUMN IF EXISTS `theme_color`,
  DROP COLUMN IF EXISTS `tagline`,
  DROP COLUMN IF EXISTS `owner_designation`;

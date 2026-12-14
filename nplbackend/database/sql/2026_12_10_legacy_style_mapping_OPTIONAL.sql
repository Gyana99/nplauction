-- OPTIONAL — NOT RUN. Needs the owner's approval because it rewrites values in existing rows.
-- Renames the old player type / batting / bowling labels to the new ones. Old labels keep working
-- without it: they are still displayed as stored, and only NEW registrations must use the new lists.
-- 'Right Arm Spin', 'Left Arm Spin' and 'Not Applicable' are left alone: they have no exact new equivalent.
SET NAMES utf8mb4;

UPDATE `player_registration` SET `type_of_player` = 'Wicketkeeper-Batsman' WHERE `type_of_player` = 'Wicket Keeper';
UPDATE `player_registration` SET `type_of_player` = 'All-Rounder' WHERE `type_of_player` = 'All-rounder';

UPDATE `player_registration` SET `batting_style` = 'Right-Hand Bat' WHERE `batting_style` = 'Right Handed';
UPDATE `player_registration` SET `batting_style` = 'Left-Hand Bat'  WHERE `batting_style` = 'Left Handed';

UPDATE `player_registration` SET `bowling_style` = 'Right-Arm Fast'   WHERE `bowling_style` = 'Right Arm Fast';
UPDATE `player_registration` SET `bowling_style` = 'Left-Arm Fast'    WHERE `bowling_style` = 'Left Arm Fast';
UPDATE `player_registration` SET `bowling_style` = 'Right-Arm Medium' WHERE `bowling_style` = 'Right Arm Medium';
UPDATE `player_registration` SET `bowling_style` = 'Left-Arm Medium'  WHERE `bowling_style` = 'Left Arm Medium';

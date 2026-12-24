-- =============================================================================
-- Branding, organisers, team owner details and the auction presentation.
-- Database: `cricket` (MariaDB 10.4+, as shipped with XAMPP).
--
-- HOW TO RUN: phpMyAdmin > select the `cricket` database > SQL tab > paste this file > Go.
--
-- Additive only: 4 new tables and 5 new columns on `team`. No existing column or row is
-- removed and no existing value is changed. Safe to run more than once.
-- Undo: 2026_12_24_branding_presentation_rollback.sql
-- =============================================================================

SET NAMES utf8mb4;

-- -----------------------------------------------------------------------------
-- 1. branding_settings: one row (id = 1). NULL = use the built-in NPL branding.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `branding_settings` (
  `id`         TINYINT      NOT NULL,                 -- always 1
  `brand_name` VARCHAR(100) NULL,
  `tagline`    VARCHAR(200) NULL,
  `logo`       VARCHAR(100) NULL,                     -- file in storage/uploads/branding
  `favicon`    VARCHAR(100) NULL,                     -- file in storage/uploads/branding
  `updated_by` INT(11)      NULL,
  `created_at` TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_branding_admin` FOREIGN KEY (`updated_by`) REFERENCES `admin` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT IGNORE INTO `branding_settings` (`id`) VALUES (1);

-- -----------------------------------------------------------------------------
-- 2. organisers: the organising committee. season_year NULL = every season.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `organisers` (
  `id`                   INT(11)           NOT NULL AUTO_INCREMENT,
  `season_year`          SMALLINT UNSIGNED NULL,
  `name`                 VARCHAR(120)      NOT NULL,
  `designation`          VARCHAR(80)       NOT NULL,
  `phone`                VARCHAR(20)       NULL,      -- staff only, never sent to public pages
  `photo`                VARCHAR(100)      NULL,      -- file in storage/uploads/organiser
  `display_order`        INT               NOT NULL DEFAULT 0,
  `is_active`            TINYINT(1)        NOT NULL DEFAULT 1,
  `show_in_presentation` TINYINT(1)        NOT NULL DEFAULT 1,
  `created_by`           INT(11)           NULL,
  `updated_by`           INT(11)           NULL,
  `created_at`           TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`           TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at`           TIMESTAMP         NULL DEFAULT NULL, -- set = deleted
  PRIMARY KEY (`id`),
  KEY `idx_organiser_list` (`deleted_at`, `season_year`, `display_order`),
  CONSTRAINT `fk_organiser_created` FOREIGN KEY (`created_by`) REFERENCES `admin` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_organiser_updated` FOREIGN KEY (`updated_by`) REFERENCES `admin` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- The committee that used to be written into the admin dashboard code, now editable in Settings.
-- Only added while the table has never been used.
INSERT INTO `organisers` (`name`, `designation`, `phone`, `photo`, `display_order`)
SELECT s.* FROM (
  SELECT 'Pradeep Pati' AS n, 'Organiser' AS d, '8118081551' AS ph, 'committee_1.jpg' AS f, 1 AS o
  UNION ALL SELECT 'Chita Chandan Chinmay Ranjan Pati', 'Organiser', '6370190172', 'committee_2.jpg', 2
  UNION ALL SELECT 'Deepak Majhi', 'Organiser', '8118081551', 'committee_3.jpg', 3
) AS s
WHERE NOT EXISTS (SELECT 1 FROM `organisers`);

-- -----------------------------------------------------------------------------
-- 3. team: owner details and presentation options (name, logo, owner name and
--    owner photo already exist as team_name, logo, woner_name, woner_image)
-- -----------------------------------------------------------------------------
ALTER TABLE `team`
  ADD COLUMN IF NOT EXISTS `owner_designation`    VARCHAR(80)  NULL AFTER `woner_image`,
  ADD COLUMN IF NOT EXISTS `tagline`              VARCHAR(160) NULL AFTER `owner_designation`,
  ADD COLUMN IF NOT EXISTS `theme_color`          CHAR(7)      NULL AFTER `tagline`,          -- '#rrggbb'
  ADD COLUMN IF NOT EXISTS `display_order`        INT          NOT NULL DEFAULT 0 AFTER `theme_color`,
  ADD COLUMN IF NOT EXISTS `show_in_presentation` TINYINT(1)   NOT NULL DEFAULT 1 AFTER `display_order`;

-- Start from today's order (by id); skipped once any team has an order.
UPDATE `team` AS t
  JOIN (SELECT COALESCE(MAX(`display_order`), 0) AS m FROM `team`) AS x
   SET t.`display_order` = t.`id`
 WHERE x.m = 0;

-- -----------------------------------------------------------------------------
-- 4. auction_presentation_settings: texts, visibility and auto play, one row per season
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `auction_presentation_settings` (
  `id`                   INT(11)           NOT NULL AUTO_INCREMENT,
  `season_year`          SMALLINT UNSIGNED NOT NULL,
  `auction_title`        VARCHAR(80)       NOT NULL DEFAULT 'Player Auction',
  `welcome_message`      VARCHAR(250)      NOT NULL DEFAULT 'Welcome to the auction',
  `announcement_heading` VARCHAR(100)      NOT NULL DEFAULT 'Let the auction begin!',
  `announcement_message` VARCHAR(500)      NOT NULL DEFAULT 'Welcome to the Player Auction.\nGet ready to build your dream team.',
  `background_image`     VARCHAR(100)      NULL,      -- file in storage/uploads/presentation
  `show_welcome`         TINYINT(1)        NOT NULL DEFAULT 1,
  `show_organisers`      TINYINT(1)        NOT NULL DEFAULT 1,
  `show_teams`           TINYINT(1)        NOT NULL DEFAULT 1,
  `show_announcement`    TINYINT(1)        NOT NULL DEFAULT 1,
  `announce_organisers`  TINYINT(1)        NOT NULL DEFAULT 1,
  `announce_teams`       TINYINT(1)        NOT NULL DEFAULT 1,
  `auto_play`            TINYINT(1)        NOT NULL DEFAULT 0,
  `slide_seconds`        SMALLINT UNSIGNED NOT NULL DEFAULT 10,
  `updated_by`           INT(11)           NULL,
  `created_at`           TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`           TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_presentation_season` (`season_year`),
  CONSTRAINT `fk_presentation_settings_admin` FOREIGN KEY (`updated_by`) REFERENCES `admin` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT IGNORE INTO `auction_presentation_settings` (`season_year`)
SELECT CAST(`value` AS UNSIGNED) FROM `settings` WHERE `key` = 'season_year';

-- -----------------------------------------------------------------------------
-- 5. auction_presentation_state: which slide is on screen (one row, like auction_live)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `auction_presentation_state` (
  `id`               TINYINT         NOT NULL,        -- always 1
  `version`          INT UNSIGNED    NOT NULL DEFAULT 0, -- +1 on every change; screens compare it
  `slide_key`        VARCHAR(30)     NOT NULL DEFAULT 'welcome',
  `paused`           TINYINT(1)      NOT NULL DEFAULT 0,
  `slide_started_ms` BIGINT UNSIGNED NOT NULL DEFAULT 0, -- when the slide went up (auto play)
  `updated_by`       INT(11)         NULL,
  `created_at`       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_presentation_state_admin` FOREIGN KEY (`updated_by`) REFERENCES `admin` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT IGNORE INTO `auction_presentation_state` (`id`) VALUES (1);

-- =============================================================================
-- NPL live database update (branding, organisers, presentation, player categories, auction pool)
-- phpMyAdmin: select your LIVE database > Import > choose this file > Go. Take a backup (Export) first.
-- Only adds tables and columns. Nothing existing is deleted. Safe to run again.
-- Needs MariaDB. It does not contain your local players, teams or categories.
-- =============================================================================

SET NAMES utf8mb4;

-- PART 1: live auction row (skipped if you already have it)
CREATE TABLE IF NOT EXISTS `auction_live` (
  `id`         TINYINT      NOT NULL,                       -- always 1
  `version`    INT UNSIGNED NOT NULL DEFAULT 0,             -- +1 on every change; displays compare it
  `session`    VARCHAR(12)  NOT NULL DEFAULT 'not_started', -- not_started | live | completed
  `phase`      VARCHAR(10)  NOT NULL DEFAULT 'idle',        -- idle | bidding | sold | unsold
  `player_id`  INT          NULL,
  `bid`        INT          NULL,                           -- current bid (bidding) or final price (sold)
  `team_id`    INT          NULL,                           -- highest bidder (bidding) or buyer (sold)
  `paused`     TINYINT(1)   NOT NULL DEFAULT 0,
  `updated_by` INT          NULL,
  `updated_at` TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO `auction_live` (`id`, `version`, `phase`) VALUES (1, 0, 'idle');

ALTER TABLE `auction_live` ADD COLUMN IF NOT EXISTS `session` VARCHAR(12) NOT NULL DEFAULT 'not_started' AFTER `version`;

-- PART 2: branding, organisers, team owner details, presentation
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

-- PART 3: player categories and auction pool
-- -----------------------------------------------------------------------------
-- 1. auction_categories: the categories of each season, in auction order
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `auction_categories` (
  `id`                 INT(11)           NOT NULL AUTO_INCREMENT,
  `season_year`        SMALLINT UNSIGNED NOT NULL,
  `name`               VARCHAR(60)       NOT NULL,
  `description`        VARCHAR(255)      NULL,
  `color`              CHAR(7)           NOT NULL DEFAULT '#1b3766',   -- '#rrggbb'
  `default_base_price` INT               NOT NULL DEFAULT 50,
  `display_order`      INT               NOT NULL DEFAULT 0,          -- auction priority, lowest first
  `is_active`          TINYINT(1)        NOT NULL DEFAULT 1,
  `created_by`         INT(11)           NULL,
  `updated_by`         INT(11)           NULL,
  `created_at`         TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`         TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at`         TIMESTAMP         NULL DEFAULT NULL,           -- set = deleted
  PRIMARY KEY (`id`),
  KEY `idx_category_list` (`season_year`, `deleted_at`, `display_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -----------------------------------------------------------------------------
-- 2. player_auction_categories: one category per player per season
--    (the player's auction base price stays in player_registration.base_price)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `player_auction_categories` (
  `id`          INT(11)           NOT NULL AUTO_INCREMENT,
  `season_year` SMALLINT UNSIGNED NOT NULL,
  `player_id`   INT(11)           NOT NULL,
  `category_id` INT(11)           NOT NULL,
  `assigned_by` INT(11)           NULL,
  `created_at`  TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_player_season` (`season_year`, `player_id`),
  KEY `idx_pac_category` (`category_id`),
  CONSTRAINT `fk_pac_player` FOREIGN KEY (`player_id`) REFERENCES `player_registration` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pac_category` FOREIGN KEY (`category_id`) REFERENCES `auction_categories` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -----------------------------------------------------------------------------
-- 3. auction_player_pool: per player and season, eligible for the season and
--    included in the auction. No row = eligible and included.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `auction_player_pool` (
  `id`          INT(11)           NOT NULL AUTO_INCREMENT,
  `season_year` SMALLINT UNSIGNED NOT NULL,
  `player_id`   INT(11)           NOT NULL,
  `is_eligible` TINYINT(1)        NOT NULL DEFAULT 1,
  `is_enabled`  TINYINT(1)        NOT NULL DEFAULT 1,
  `updated_by`  INT(11)           NULL,
  `created_at`  TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pool_player_season` (`season_year`, `player_id`),
  KEY `idx_pool_player` (`player_id`),
  CONSTRAINT `fk_pool_player` FOREIGN KEY (`player_id`) REFERENCES `player_registration` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -----------------------------------------------------------------------------
-- 4. auction_audit_log: who changed what (categories, assignment, prices, pool,
--    player put up, cancelled). Kept even if the player is deleted.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `auction_audit_log` (
  `id`          INT(11)           NOT NULL AUTO_INCREMENT,
  `season_year` SMALLINT UNSIGNED NOT NULL,
  `action`      VARCHAR(30)       NOT NULL,
  `player_id`   INT(11)           NULL,
  `category_id` INT(11)           NULL,
  `details`     TEXT              NULL,                               -- JSON
  `created_by`  INT(11)           NULL,
  `created_at`  TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_player` (`player_id`),
  KEY `idx_audit_season` (`season_year`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -----------------------------------------------------------------------------
-- 5. bid_history already keeps every auction result (attempt history). New results
--    also remember the category and base price of that attempt.
-- -----------------------------------------------------------------------------
ALTER TABLE `bid_history`
  ADD COLUMN IF NOT EXISTS `category_id` INT(11) NULL AFTER `action`,
  ADD COLUMN IF NOT EXISTS `base_price`  INT(11) NULL AFTER `category_id`;

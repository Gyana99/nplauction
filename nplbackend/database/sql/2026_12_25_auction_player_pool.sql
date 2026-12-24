-- =============================================================================
-- Pre-auction management: player categories, categorisation and the auction pool.
-- Database: `cricket` (MariaDB 10.4+, as shipped with XAMPP).
--
-- HOW TO RUN: phpMyAdmin > select the `cricket` database > SQL tab > paste this file > Go.
--
-- Additive only: 4 new tables and 2 new (empty) columns on `bid_history`. No existing column
-- or row is removed and no existing value is changed. Safe to run more than once.
-- No categories are created here: add them in Admin > Pre-Auction Management > Player Categories.
-- Undo: 2026_12_25_auction_player_pool_rollback.sql
-- =============================================================================

SET NAMES utf8mb4;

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

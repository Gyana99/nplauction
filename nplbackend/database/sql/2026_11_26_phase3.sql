-- NPL Phase 3 schema changes for database `cricket` (MariaDB 10.4+ / MySQL 8).
-- Additive only: existing columns, rows and meanings are unchanged. Safe to run more than once.
-- Apply:  mysql -u root cricket < database/sql/2026_11_26_phase3.sql

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------------
-- 1. player_registration: full registration profile, Player ID, auction state
--    status keeps its meaning: 0 = pending, 1 = approved; 2 = rejected is new.
-- ---------------------------------------------------------------------------
ALTER TABLE `player_registration`
  ADD COLUMN IF NOT EXISTS `registration_no`     VARCHAR(20)  NULL AFTER `id`,
  ADD COLUMN IF NOT EXISTS `dob`                 DATE         NULL AFTER `age`,
  ADD COLUMN IF NOT EXISTS `gender`              VARCHAR(10)  NULL AFTER `dob`,
  ADD COLUMN IF NOT EXISTS `whatsapp_no`         VARCHAR(15)  NULL AFTER `mobile_no`,
  ADD COLUMN IF NOT EXISTS `email`               VARCHAR(150) NULL AFTER `whatsapp_no`,
  ADD COLUMN IF NOT EXISTS `address`             VARCHAR(300) NULL AFTER `email`,
  ADD COLUMN IF NOT EXISTS `district`            VARCHAR(80)  NULL AFTER `address`,
  ADD COLUMN IF NOT EXISTS `state`               VARCHAR(80)  NULL AFTER `district`,
  ADD COLUMN IF NOT EXISTS `batting_style`       VARCHAR(30)  NULL AFTER `type_of_player`,
  ADD COLUMN IF NOT EXISTS `bowling_style`       VARCHAR(30)  NULL AFTER `batting_style`,
  ADD COLUMN IF NOT EXISTS `previous_team`       VARCHAR(100) NULL AFTER `bowling_style`,
  ADD COLUMN IF NOT EXISTS `previous_tournament` VARCHAR(150) NULL AFTER `previous_team`,
  ADD COLUMN IF NOT EXISTS `prev_matches`        INT UNSIGNED NULL AFTER `previous_tournament`,
  ADD COLUMN IF NOT EXISTS `prev_runs`           INT UNSIGNED NULL AFTER `prev_matches`,
  ADD COLUMN IF NOT EXISTS `highest_score`       VARCHAR(10)  NULL AFTER `prev_runs`,
  ADD COLUMN IF NOT EXISTS `batting_avg`         DECIMAL(6,2) NULL AFTER `highest_score`,
  ADD COLUMN IF NOT EXISTS `prev_wickets`        INT UNSIGNED NULL AFTER `batting_avg`,
  ADD COLUMN IF NOT EXISTS `best_bowling`        VARCHAR(10)  NULL AFTER `prev_wickets`,
  ADD COLUMN IF NOT EXISTS `bowling_avg`         DECIMAL(6,2) NULL AFTER `best_bowling`,
  ADD COLUMN IF NOT EXISTS `experience`          TEXT         NULL AFTER `bowling_avg`,
  ADD COLUMN IF NOT EXISTS `category`            VARCHAR(30)  NULL AFTER `experience`,
  ADD COLUMN IF NOT EXISTS `availability`        VARCHAR(30)  NULL AFTER `category`,
  ADD COLUMN IF NOT EXISTS `preferred_position`  VARCHAR(40)  NULL AFTER `availability`,
  ADD COLUMN IF NOT EXISTS `emergency_contact`   VARCHAR(15)  NULL AFTER `preferred_position`,
  ADD COLUMN IF NOT EXISTS `password_hash`       VARCHAR(255) NULL AFTER `emergency_contact`,
  ADD COLUMN IF NOT EXISTS `terms_accepted_at`   DATETIME     NULL AFTER `password_hash`,
  ADD COLUMN IF NOT EXISTS `reject_reason`       VARCHAR(255) NULL AFTER `status`,
  -- NULL = not yet auctioned, 'sold', 'unsold' (went to auction, no buyer)
  ADD COLUMN IF NOT EXISTS `auction_status`      VARCHAR(10)  NULL AFTER `occupied_price`;

-- Give every existing player a Player ID (NPL26-0001 style, based on id).
UPDATE `player_registration`
   SET `registration_no` = CONCAT('NPL26-', LPAD(`id`, 4, '0'))
 WHERE `registration_no` IS NULL;

-- Mark already-sold rows so the new auction state agrees with occupied_price.
UPDATE `player_registration` SET `auction_status` = 'sold'
 WHERE `occupied_price` > 0 AND `auction_status` IS NULL;

-- Indexes. registration_no is unique. mobile_no/email are NOT made unique at DB level because the
-- existing data already has repeated mobile numbers; new registrations are checked in the API.
CREATE UNIQUE INDEX IF NOT EXISTS `uq_player_registration_no` ON `player_registration` (`registration_no`);
CREATE INDEX IF NOT EXISTS `idx_player_mobile` ON `player_registration` (`mobile_no`);
CREATE INDEX IF NOT EXISTS `idx_player_email` ON `player_registration` (`email`);
CREATE INDEX IF NOT EXISTS `idx_player_status` ON `player_registration` (`status`, `team`);

-- ---------------------------------------------------------------------------
-- 2. settings: league rules that were hard-coded (purse 5000, +100 bids, 15 squad)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `settings` (
  `key`        VARCHAR(50)  NOT NULL,
  `value`      VARCHAR(255) NOT NULL,
  `updated_at` TIMESTAMP    NULL DEFAULT NULL,
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT IGNORE INTO `settings` (`key`, `value`) VALUES
  ('season_year', '2026'),
  ('registration_open', '1'),
  ('min_age', '15'),
  ('max_age', '60'),
  ('max_photo_mb', '5'),
  ('team_purse', '5000'),
  ('bid_increment', '100'),
  ('squad_min', '11'),
  ('squad_max', '15'),
  ('default_base_price', '50');

-- ---------------------------------------------------------------------------
-- 3. bid_history: every auction outcome (sold / unsold / undo), for audit and undo
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `bid_history` (
  `id`         INT          NOT NULL AUTO_INCREMENT,
  `player_id`  INT          NOT NULL,
  `team_id`    INT          NULL,
  `amount`     INT          NOT NULL DEFAULT 0,
  `action`     VARCHAR(10)  NOT NULL,           -- 'sold' | 'unsold' | 'undo'
  `created_by` INT          NULL,               -- admin.id
  `created_at` TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_bid_player` (`player_id`),
  KEY `idx_bid_team` (`team_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------------
-- 4. playing_xi: a team owner's saved Playing XI (and 12th–15th men) in batting order
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `playing_xi` (
  `id`          INT       NOT NULL AUTO_INCREMENT,
  `team_id`     INT       NOT NULL,
  `player_id`   INT       NOT NULL,
  `order_no`    TINYINT   NOT NULL,
  `updated_by`  INT       NULL,
  `updated_at`  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_xi_team_player` (`team_id`, `player_id`),
  KEY `idx_xi_team` (`team_id`, `order_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------------
-- 5. fixtures: NPL schedule; results/live scores come from Run Count via runcount_match_id
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `fixtures` (
  `id`                INT          NOT NULL AUTO_INCREMENT,
  `match_no`          INT          NOT NULL,
  `stage`             VARCHAR(30)  NOT NULL DEFAULT 'League',
  `team_a_id`         INT          NOT NULL,
  `team_b_id`         INT          NOT NULL,
  `venue`             VARCHAR(150) NULL,
  `match_date`        DATETIME     NOT NULL,
  `status`            VARCHAR(12)  NOT NULL DEFAULT 'scheduled', -- scheduled | live | completed | abandoned
  `result_text`       VARCHAR(200) NULL,
  `winner_team_id`    INT          NULL,
  `runcount_match_id` VARCHAR(16)  NULL,
  `created_at`        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`        TIMESTAMP    NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_fixture_match_no` (`match_no`),
  KEY `idx_fixture_date` (`match_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- =============================================================================
-- NPL + Run Count integration — SCHEMA migration for the NPL database (`cricket`)
-- MariaDB 10.4+ / MySQL 8. Additive only: no existing table, column or row is
-- dropped, truncated or changed. Safe to run more than once.
--
-- Apply (test copy first):  mysql -u root cricket_integration_test < DATABASE_MIGRATION.sql
-- Same content as nplbackend/database/sql/2026_12_09_runcount_integration.sql
-- =============================================================================

SET NAMES utf8mb4;

-- -----------------------------------------------------------------------------
-- 1. Tournaments (new). Teams and squads stay global (auction is per team).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `tournaments` (
  `id`                INT          NOT NULL AUTO_INCREMENT,
  `name`              VARCHAR(150) NOT NULL,
  `season_year`       SMALLINT     NOT NULL,
  `format`            VARCHAR(10)  NOT NULL DEFAULT 'T20',     -- T20 | ODI | TEST | CUSTOM
  `overs_per_innings` SMALLINT     NULL DEFAULT 20,
  `players_per_side`  TINYINT      NOT NULL DEFAULT 11,
  `points_win`        TINYINT      NOT NULL DEFAULT 2,
  `points_tie`        TINYINT      NOT NULL DEFAULT 1,
  `points_nr`         TINYINT      NOT NULL DEFAULT 1,
  `points_loss`       TINYINT      NOT NULL DEFAULT 0,
  `status`            VARCHAR(12)  NOT NULL DEFAULT 'active',  -- upcoming | active | completed
  `start_date`        DATE         NULL,
  `end_date`          DATE         NULL,
  `created_by`        INT          NULL,
  `created_at`        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`        TIMESTAMP    NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tournament_name_season` (`name`, `season_year`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -----------------------------------------------------------------------------
-- 2. Scored matches (from runcount.matches). The whole match (every delivery)
--    is kept as JSON exactly as Run Count stores it; list columns are derived.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `score_matches` (
  `id`                  INT          NOT NULL AUTO_INCREMENT,
  `public_id`           VARCHAR(16)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `tournament_id`       INT          NULL,
  `fixture_id`          INT          NULL,
  `team_a_id`           INT          NULL,
  `team_b_id`           INT          NULL,
  `scorer_admin_id`     INT          NOT NULL,
  `title`               VARCHAR(200) NOT NULL,
  `venue`               VARCHAR(200) NOT NULL DEFAULT '',
  `match_date`          VARCHAR(40)  NOT NULL,
  `format`              VARCHAR(40)  NOT NULL,
  `status`              ENUM('live','finished') NOT NULL,
  `result`              VARCHAR(300) NULL,
  `winner_team_id`      INT          NULL,
  `toss_winner_team_id` INT          NULL,
  `toss_decision`       VARCHAR(4)   NULL,
  `summary_json`        MEDIUMTEXT   NOT NULL,
  `state_json`          LONGTEXT     NOT NULL,
  `version`             INT UNSIGNED NOT NULL DEFAULT 1,
  `created_at`          DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`          DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_score_public_id` (`public_id`),
  UNIQUE KEY `uq_score_fixture` (`fixture_id`),            -- one scored match per fixture
  KEY `idx_score_status_updated` (`status`, `updated_at`),
  KEY `idx_score_tournament` (`tournament_id`),
  KEY `idx_score_scorer` (`scorer_admin_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -----------------------------------------------------------------------------
-- 3. Derived scorecards (rebuilt by the API from the deliveries on every save).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `score_innings` (
  `id`              INT          NOT NULL AUTO_INCREMENT,
  `match_id`        INT          NOT NULL,
  `innings_no`      TINYINT      NOT NULL,
  `label`           VARCHAR(60)  NOT NULL DEFAULT '',
  `kind`            VARCHAR(8)   NOT NULL DEFAULT 'normal',  -- normal | super
  `batting_side`    TINYINT      NOT NULL,                   -- 0 / 1 (setup.teams index)
  `batting_team_id` INT          NULL,
  `bowling_team_id` INT          NULL,
  `runs`            INT          NOT NULL DEFAULT 0,
  `wickets`         TINYINT      NOT NULL DEFAULT 0,
  `legal_balls`     INT          NOT NULL DEFAULT 0,
  `overs_limit`     SMALLINT     NULL,
  `max_wickets`     TINYINT      NOT NULL DEFAULT 10,
  `all_out`         TINYINT      NOT NULL DEFAULT 0,
  `extras_wides`    SMALLINT     NOT NULL DEFAULT 0,
  `extras_noballs`  SMALLINT     NOT NULL DEFAULT 0,
  `extras_byes`     SMALLINT     NOT NULL DEFAULT 0,
  `extras_legbyes`  SMALLINT     NOT NULL DEFAULT 0,
  `extras_penalty`  SMALLINT     NOT NULL DEFAULT 0,
  `target`          INT          NULL,
  `closed`          TINYINT      NOT NULL DEFAULT 0,
  `close_reason`    VARCHAR(60)  NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_innings_match_no` (`match_id`, `innings_no`),
  KEY `idx_innings_batting_team` (`batting_team_id`),
  CONSTRAINT `fk_innings_match` FOREIGN KEY (`match_id`) REFERENCES `score_matches` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `score_batting` (
  `id`               INT          NOT NULL AUTO_INCREMENT,
  `innings_id`       INT          NOT NULL,
  `match_id`         INT          NOT NULL,
  `team_id`          INT          NULL,
  `engine_player_id` VARCHAR(50)  NOT NULL,
  `player_id`        INT          NULL,      -- player_registration.id when engine id is "p<id>"
  `name`             VARCHAR(100) NOT NULL,
  `position`         TINYINT      NOT NULL,
  `runs`             SMALLINT     NOT NULL DEFAULT 0,
  `balls`            SMALLINT     NOT NULL DEFAULT 0,
  `fours`            SMALLINT     NOT NULL DEFAULT 0,
  `sixes`            SMALLINT     NOT NULL DEFAULT 0,
  `is_out`           TINYINT      NOT NULL DEFAULT 0,
  `how_out`          VARCHAR(120) NOT NULL DEFAULT '',
  `retired_hurt`     TINYINT      NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_bat_innings_player` (`innings_id`, `engine_player_id`),
  KEY `idx_bat_player` (`player_id`),
  KEY `idx_bat_match` (`match_id`),
  CONSTRAINT `fk_bat_innings` FOREIGN KEY (`innings_id`) REFERENCES `score_innings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `score_bowling` (
  `id`               INT          NOT NULL AUTO_INCREMENT,
  `innings_id`       INT          NOT NULL,
  `match_id`         INT          NOT NULL,
  `team_id`          INT          NULL,
  `engine_player_id` VARCHAR(50)  NOT NULL,
  `player_id`        INT          NULL,
  `name`             VARCHAR(100) NOT NULL,
  `balls`            SMALLINT     NOT NULL DEFAULT 0,
  `maidens`          SMALLINT     NOT NULL DEFAULT 0,
  `runs`             SMALLINT     NOT NULL DEFAULT 0,
  `wickets`          TINYINT      NOT NULL DEFAULT 0,
  `wides`            SMALLINT     NOT NULL DEFAULT 0,
  `noballs`          SMALLINT     NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_bowl_innings_player` (`innings_id`, `engine_player_id`),
  KEY `idx_bowl_player` (`player_id`),
  KEY `idx_bowl_match` (`match_id`),
  CONSTRAINT `fk_bowl_innings` FOREIGN KEY (`innings_id`) REFERENCES `score_innings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -----------------------------------------------------------------------------
-- 4. Id map for migrated records (makes DATA_MIGRATION.sql repeatable).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `migration_id_map` (
  `id`           INT          NOT NULL AUTO_INCREMENT,
  `source_db`    VARCHAR(64)  NOT NULL,
  `source_table` VARCHAR(64)  NOT NULL,
  `source_id`    VARCHAR(32)  NOT NULL,
  `target_table` VARCHAR(64)  NOT NULL,
  `target_id`    VARCHAR(32)  NOT NULL,
  `note`         VARCHAR(255) NULL,
  `created_at`   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_map_source` (`source_db`, `source_table`, `source_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -----------------------------------------------------------------------------
-- 5. New nullable columns on existing tables (existing values untouched).
--    admin.rollid gains values 3 = Scorer, 4 = Auction Manager, 5 = Tournament Manager.
-- -----------------------------------------------------------------------------
ALTER TABLE `admin`
  ADD COLUMN IF NOT EXISTS `password_scheme` VARCHAR(20) NULL DEFAULT NULL AFTER `password`;

ALTER TABLE `fixtures`
  ADD COLUMN IF NOT EXISTS `tournament_id`   INT NULL AFTER `id`,
  ADD COLUMN IF NOT EXISTS `scorer_admin_id` INT NULL AFTER `runcount_match_id`;

CREATE INDEX IF NOT EXISTS `idx_fixture_tournament` ON `fixtures` (`tournament_id`);
CREATE INDEX IF NOT EXISTS `idx_fixture_scorer` ON `fixtures` (`scorer_admin_id`);

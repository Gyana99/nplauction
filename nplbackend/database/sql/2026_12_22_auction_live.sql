-- =============================================================================
-- Live auction display: what is on the block right now (one row).
-- Additive only, safe to run more than once. The API also creates this table on
-- first use (App\Support\AuctionLive::ensureTable), so running it by hand is optional.
--
-- Rollback: DROP TABLE IF EXISTS `auction_live`;   (no other table is touched)
-- =============================================================================

SET NAMES utf8mb4;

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

-- -----------------------------------------------------------------------------
-- 2. Auction session: not_started | live | completed (public header and display).
--    Run once; the API also adds it automatically. Rollback: ALTER TABLE auction_live DROP COLUMN session;
-- -----------------------------------------------------------------------------
ALTER TABLE `auction_live` ADD COLUMN IF NOT EXISTS `session` VARCHAR(12) NOT NULL DEFAULT 'not_started' AFTER `version`;
UPDATE `auction_live` SET `session` = 'live' WHERE `version` > 0 AND `session` = 'not_started';

-- =============================================================================
-- NPL + Run Count integration — EXISTING DATA migration  runcount  ->  cricket
-- Run after DATABASE_MIGRATION.sql and SEED_DATA.sql, connected to the target DB:
--     mysql -u root cricket_integration_test < DATA_MIGRATION.sql
-- Reads the source database `runcount` (never writes to it).
-- Repeatable: every migrated row is recorded in migration_id_map and skipped next time.
-- Ids are never assumed equal: users are matched by case-insensitive username,
-- matches by public id.
-- After this script run:  php artisan npl:rebuild-scorecards   (fills score_innings/batting/bowling)
-- =============================================================================

SET NAMES utf8mb4;
START TRANSACTION;

-- -----------------------------------------------------------------------------
-- 1. Run Count users -> admin (role 3 = Scorer).
--    Passwords are copied unchanged and flagged password_scheme = 'runcount'
--    (bcrypt of base64(sha256(password))); the API rehashes them on first login.
--    Name clash with an existing admin.userId -> "<name>_rc".
-- -----------------------------------------------------------------------------
INSERT INTO `admin` (`userId`, `password`, `password_scheme`, `rollid`, `team_id`)
SELECT CASE WHEN EXISTS (SELECT 1 FROM `admin` a WHERE LOWER(a.`userId`) = LOWER(u.`username` COLLATE utf8mb4_general_ci))
            THEN CONCAT(u.`username`, '_rc') ELSE u.`username` END,
       u.`password_hash`, 'runcount', 3, 0
  FROM `runcount`.`users` u
 WHERE NOT EXISTS (SELECT 1 FROM `migration_id_map` m
                    WHERE m.`source_db` = 'runcount' AND m.`source_table` = 'users' AND m.`source_id` = u.`id`)
 ORDER BY u.`id`;

INSERT IGNORE INTO `migration_id_map` (`source_db`, `source_table`, `source_id`, `target_table`, `target_id`, `note`)
SELECT 'runcount', 'users', u.`id`, 'admin', a.`id`,
       CONCAT('username ', u.`username`, ' -> ', a.`userId`)
  FROM `runcount`.`users` u
  JOIN `admin` a ON a.`password_scheme` = 'runcount'
               AND a.`userId` IN (u.`username` COLLATE utf8mb4_general_ci, CONCAT(u.`username`, '_rc') COLLATE utf8mb4_general_ci)
               AND a.`password` = u.`password_hash` COLLATE utf8mb4_general_ci;

-- -----------------------------------------------------------------------------
-- 2. Run Count matches -> score_matches. Teams in Run Count are free text, so
--    imported matches are not linked to NPL teams, players or fixtures.
--    Public id kept so old viewer links keep working (new id if it already exists).
-- -----------------------------------------------------------------------------
INSERT INTO `score_matches`
  (`public_id`, `tournament_id`, `fixture_id`, `team_a_id`, `team_b_id`, `scorer_admin_id`, `title`, `venue`,
   `match_date`, `format`, `status`, `result`, `winner_team_id`, `toss_winner_team_id`, `toss_decision`,
   `summary_json`, `state_json`, `version`, `created_at`, `updated_at`)
SELECT CASE WHEN EXISTS (SELECT 1 FROM `score_matches` s WHERE s.`public_id` = CONVERT(rm.`id` USING ascii))
            THEN CONCAT('rc', LEFT(rm.`id`, 14)) ELSE rm.`id` END,
       NULL, NULL, NULL, NULL, CAST(um.`target_id` AS SIGNED),
       rm.`title`, rm.`venue`, rm.`match_date`, rm.`format`, rm.`status`, rm.`result`,
       NULL, NULL, JSON_UNQUOTE(JSON_EXTRACT(rm.`state_json`, '$.setup.tossDecision')),
       rm.`summary_json`, rm.`state_json`, rm.`version`, rm.`created_at`, rm.`updated_at`
  FROM `runcount`.`matches` rm
  JOIN `migration_id_map` um ON um.`source_db` = 'runcount' AND um.`source_table` = 'users' AND um.`source_id` = rm.`owner_id`
 WHERE NOT EXISTS (SELECT 1 FROM `migration_id_map` m
                    WHERE m.`source_db` = 'runcount' AND m.`source_table` = 'matches' AND m.`source_id` = rm.`seq`)
 ORDER BY rm.`seq`;

INSERT IGNORE INTO `migration_id_map` (`source_db`, `source_table`, `source_id`, `target_table`, `target_id`, `note`)
SELECT 'runcount', 'matches', rm.`seq`, 'score_matches', s.`id`, CONCAT('public id ', rm.`id`, ' -> ', s.`public_id`)
  FROM `runcount`.`matches` rm
  JOIN `score_matches` s ON s.`public_id` IN (CONVERT(rm.`id` USING ascii), CONCAT('rc', LEFT(CONVERT(rm.`id` USING ascii), 14)))
                        AND s.`created_at` = rm.`created_at`;

COMMIT;

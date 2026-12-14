-- =============================================================================
-- NPL + Run Count integration — VERIFICATION queries (read-only).
-- Run against the migrated database. Every "problem" query should return 0 rows / 0.
-- =============================================================================

-- 1. New objects exist
SELECT TABLE_NAME FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME IN ('tournaments','score_matches','score_innings','score_batting','score_bowling','migration_id_map');

SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND ((TABLE_NAME = 'admin' AND COLUMN_NAME = 'password_scheme')
     OR (TABLE_NAME = 'fixtures' AND COLUMN_NAME IN ('tournament_id','scorer_admin_id')));

-- 2. Existing NPL data preserved (compare with the counts in the backup)
SELECT 'admin' t, COUNT(*) n FROM admin UNION ALL
SELECT 'admin (pre-existing roles 0-2)', COUNT(*) FROM admin WHERE password_scheme IS NULL AND rollid IN (0,1,2) UNION ALL
SELECT 'player_registration', COUNT(*) FROM player_registration UNION ALL
SELECT 'team', COUNT(*) FROM team UNION ALL
SELECT 'bid_history', COUNT(*) FROM bid_history UNION ALL
SELECT 'fixtures', COUNT(*) FROM fixtures UNION ALL
SELECT 'playing_xi', COUNT(*) FROM playing_xi UNION ALL
SELECT 'settings', COUNT(*) FROM settings;

-- 3. Migration completeness: source rows vs mapped rows
SELECT 'users'   AS src, (SELECT COUNT(*) FROM runcount.users)   AS source_rows,
       (SELECT COUNT(*) FROM migration_id_map WHERE source_db='runcount' AND source_table='users')   AS mapped
UNION ALL
SELECT 'matches', (SELECT COUNT(*) FROM runcount.matches),
       (SELECT COUNT(*) FROM migration_id_map WHERE source_db='runcount' AND source_table='matches');

-- 4. Content check: migrated match JSON identical to the source
SELECT m.source_id, rm.id AS source_public_id, s.public_id,
       (s.state_json = rm.state_json COLLATE utf8mb4_general_ci) AS state_equal, (s.version = rm.version) AS version_equal
  FROM migration_id_map m
  JOIN runcount.matches rm ON rm.seq = m.source_id
  JOIN score_matches s ON s.id = m.target_id
 WHERE m.source_table = 'matches';

-- 5. Integrity problems (all should be 0)
SELECT 'score_matches without scorer' AS problem, COUNT(*) AS n FROM score_matches s LEFT JOIN admin a ON a.id = s.scorer_admin_id WHERE a.id IS NULL
UNION ALL SELECT 'score_matches with unknown team', COUNT(*) FROM score_matches s
  LEFT JOIN team ta ON ta.id = s.team_a_id LEFT JOIN team tb ON tb.id = s.team_b_id
 WHERE (s.team_a_id IS NOT NULL AND ta.id IS NULL) OR (s.team_b_id IS NOT NULL AND tb.id IS NULL)
UNION ALL SELECT 'score_matches with unknown fixture', COUNT(*) FROM score_matches s LEFT JOIN fixtures f ON f.id = s.fixture_id WHERE s.fixture_id IS NOT NULL AND f.id IS NULL
UNION ALL SELECT 'fixtures with unknown tournament', COUNT(*) FROM fixtures f LEFT JOIN tournaments t ON t.id = f.tournament_id WHERE f.tournament_id IS NOT NULL AND t.id IS NULL
UNION ALL SELECT 'fixtures without tournament', COUNT(*) FROM fixtures WHERE tournament_id IS NULL
UNION ALL SELECT 'fixture link not matching score match', COUNT(*) FROM score_matches s JOIN fixtures f ON f.id = s.fixture_id
 WHERE COALESCE(f.runcount_match_id,'') <> CONVERT(s.public_id USING utf8mb4) COLLATE utf8mb4_general_ci
UNION ALL SELECT 'batting rows with unknown player', COUNT(*) FROM score_batting b LEFT JOIN player_registration p ON p.id = b.player_id WHERE b.player_id IS NOT NULL AND p.id IS NULL
UNION ALL SELECT 'bowling rows with unknown player', COUNT(*) FROM score_bowling b LEFT JOIN player_registration p ON p.id = b.player_id WHERE b.player_id IS NOT NULL AND p.id IS NULL
UNION ALL SELECT 'innings runs <> batting + extras', COUNT(*) FROM score_innings i
  JOIN (SELECT innings_id, SUM(runs) r FROM score_batting GROUP BY innings_id) b ON b.innings_id = i.id
 WHERE i.runs <> b.r + i.extras_wides + i.extras_noballs + i.extras_byes + i.extras_legbyes + i.extras_penalty
UNION ALL SELECT 'scored matches missing innings rows', COUNT(*) FROM score_matches s
 WHERE JSON_LENGTH(s.state_json, '$.innings') <> (SELECT COUNT(*) FROM score_innings i WHERE i.match_id = s.id)
UNION ALL SELECT 'duplicate usernames (case-insensitive)', COUNT(*) FROM (SELECT LOWER(userId) u FROM admin GROUP BY LOWER(userId) HAVING COUNT(*) > 1) d;

-- 6. Auto-increment sanity (next id must be above max id)
SELECT TABLE_NAME, AUTO_INCREMENT FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('admin','score_matches','tournaments','fixtures');

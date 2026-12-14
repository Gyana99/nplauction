-- Reset test-only rows created by it_api.php (cricket_integration_test only)
DELETE m FROM score_matches m JOIN fixtures f ON f.id = m.fixture_id WHERE f.match_no IN (901, 902);
DELETE FROM fixtures WHERE match_no IN (901, 902);
DELETE FROM bid_history WHERE player_id BETWEEN 11 AND 16;
UPDATE player_registration SET team = 0, auction_status = NULL, occupied_price = 0 WHERE registration_no LIKE 'IT-%';
UPDATE team SET amount = 5000 WHERE id IN (3, 4);
-- Restore it_rc to the Run Count password format (hash generated locally, never committed):
-- UPDATE admin SET password_scheme = 'runcount', password = '<bcrypt(base64(sha256(test password)))>' WHERE userId = 'it_rc';

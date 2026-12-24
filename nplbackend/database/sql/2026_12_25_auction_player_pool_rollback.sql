-- Undo 2026_12_25_auction_player_pool.sql.
-- WARNING: deletes the player categories, who is in which category, the pool choices and the audit log.
-- Sales, purses, base prices and the auction history are kept. The auction page then works from the
-- full player list again, as before.
ALTER TABLE `bid_history` DROP COLUMN IF EXISTS `base_price`, DROP COLUMN IF EXISTS `category_id`;
DROP TABLE IF EXISTS `auction_audit_log`;
DROP TABLE IF EXISTS `auction_player_pool`;
DROP TABLE IF EXISTS `player_auction_categories`;
DROP TABLE IF EXISTS `auction_categories`;

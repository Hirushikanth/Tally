-- ============================================================
-- Migration: Remove obsolete BalanceSnapshot cache table (D2)
-- ============================================================
--
-- Member balances are always derived live from Posting rows. No code path
-- writes or reads this table anymore. IF EXISTS keeps the migration safe if
-- the table was already removed manually.
-- ============================================================

DROP TABLE IF EXISTS "BalanceSnapshot";

-- ============================================================
-- Migration: Conditionally revoke append-only privileges (D1)
-- ============================================================
--
-- The append-only triggers installed by 20260730110000_enforce_invariants
-- remain the guaranteed enforcement mechanism, including for table-owner and
-- superuser connections (privileges do not restrict those roles).
--
-- When a restricted runtime role named `app_runtime` exists, additionally
-- revoke UPDATE/DELETE on "Posting" and "BusinessEvent" as defense in depth.
-- If the role is absent this migration is a clean no-op. REVOKE is naturally
-- idempotent, so re-running this migration is safe.
--
-- D1 operating check against Neon (owner connection):
--   \du
--   \dp "Posting"
--   \dp "BusinessEvent"
-- Confirm the runtime DATABASE_URL uses app_runtime, not the owner role.
-- ============================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    REVOKE UPDATE, DELETE ON TABLE "Posting" FROM app_runtime;
    REVOKE UPDATE, DELETE ON TABLE "BusinessEvent" FROM app_runtime;
    RAISE NOTICE 'Revoked UPDATE/DELETE on "Posting" and "BusinessEvent" from app_runtime.';
  ELSE
    RAISE NOTICE 'Role app_runtime not found; skipping append-only privilege revoke. Append-only triggers remain in effect.';
  END IF;
END
$$;

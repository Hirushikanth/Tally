-- ============================================================
-- Migration: Remove TripStatus.SETTLED (D4)
-- ============================================================
--
-- Postgres cannot drop a single enum value, so verify no Trip rows use
-- SETTLED, recreate the enum with only ACTIVE/ARCHIVED, and cast the column
-- safely.
--
-- Audit query (same predicate as the precheck):
--   SELECT id, name, status FROM "Trip" WHERE status = 'SETTLED';
DO $$
DECLARE
  v_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM "Trip"
  WHERE "status"::text = 'SETTLED';

  IF v_count > 0 THEN
    RAISE EXCEPTION 'Cannot drop TripStatus.SETTLED: % trip(s) still use SETTLED. Reconcile them to ACTIVE or ARCHIVED before applying this migration.', v_count;
  END IF;
END $$;

ALTER TYPE "TripStatus" RENAME TO "TripStatus_old";
CREATE TYPE "TripStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

ALTER TABLE "Trip" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Trip"
  ALTER COLUMN "status" TYPE "TripStatus"
  USING ("status"::text::"TripStatus");
ALTER TABLE "Trip"
  ALTER COLUMN "status" SET DEFAULT 'ACTIVE'::"TripStatus";

DROP TYPE "TripStatus_old";

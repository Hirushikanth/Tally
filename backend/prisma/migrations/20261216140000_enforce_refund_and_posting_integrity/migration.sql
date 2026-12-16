-- ============================================================
-- Migration: Enforce refund integrity (D5) and same-trip postings
-- ============================================================
--
-- Prechecks abort the migration with offending rows if historical data
-- violates any of the new invariants. Reconciliation is intentionally an
-- operator step (correct via new ledger events or documented resolution),
-- never automatically invented by a schema migration.
--
-- Audit queries (same predicates as the prechecks below):
--
-- 1. Cross-trip postings:
--   SELECT p.id, p."businessEventId", e."tripId" AS event_trip,
--          p."memberId", m."tripId" AS member_trip
--   FROM "Posting" p
--   JOIN "BusinessEvent" e ON e.id = p."businessEventId"
--   JOIN "Member" m ON m.id = p."memberId"
--   WHERE e."tripId" <> m."tripId";
--
-- 2. Missing, cross-trip, or disallowed refund sources:
--   SELECT r.id AS refund_id, r."tripId" AS refund_trip,
--          r."refundOfId" AS source_id, s."tripId" AS source_trip,
--          s.type AS source_type
--   FROM "BusinessEvent" r
--   LEFT JOIN "BusinessEvent" s ON s.id = r."refundOfId"
--   WHERE r.type = 'REFUND'
--     AND r."refundOfId" IS NOT NULL
--     AND (
--       s.id IS NULL
--       OR s."tripId" <> r."tripId"
--       OR s.type NOT IN ('SHARED_EXPENSE', 'LOAN')
--     );
--
-- 3. Cumulative refunds exceeding the source event amount:
--   SELECT s.id AS source_id, s."tripId", s.amount AS original_amount,
--          COALESCE(SUM(r.amount), 0) AS refunded_total
--   FROM "BusinessEvent" s
--   JOIN "BusinessEvent" r
--     ON r."refundOfId" = s.id AND r.type = 'REFUND'
--   GROUP BY s.id, s."tripId", s.amount
--   HAVING COALESCE(SUM(r.amount), 0) > s.amount;
--

-- 1. Precheck: every Posting.memberId must belong to the event's trip.
DO $$
DECLARE
  v_count INTEGER;
  v_details TEXT;
BEGIN
  SELECT COUNT(*), string_agg(
    format(
      'posting=%s event=%s eventTrip=%s member=%s memberTrip=%s',
      t.id, t."businessEventId", t.event_trip, t."memberId", t.member_trip
    ),
    '; '
  )
  INTO v_count, v_details
  FROM (
    SELECT p.id, p."businessEventId", e."tripId" AS event_trip,
           p."memberId", m."tripId" AS member_trip
    FROM "Posting" p
    JOIN "BusinessEvent" e ON e.id = p."businessEventId"
    JOIN "Member" m ON m.id = p."memberId"
    WHERE e."tripId" <> m."tripId"
  ) t;

  IF v_count > 0 THEN
    RAISE EXCEPTION 'Posting trip invariant precheck failed: % posting(s) reference a member from a different trip than their event (%). Reconcile these rows before applying this migration.', v_count, v_details;
  END IF;
END $$;

-- 2. Precheck: refunds must reference an allowed source event in the same trip.
DO $$
DECLARE
  v_count INTEGER;
  v_details TEXT;
BEGIN
  SELECT COUNT(*), string_agg(
    format(
      'refund=%s refundTrip=%s source=%s sourceTrip=%s sourceType=%s',
      t.id, t.refund_trip, t."refundOfId", t.source_trip, t.source_type
    ),
    '; '
  )
  INTO v_count, v_details
  FROM (
    SELECT r.id, r."tripId" AS refund_trip, r."refundOfId",
           s."tripId" AS source_trip, s.type AS source_type
    FROM "BusinessEvent" r
    LEFT JOIN "BusinessEvent" s ON s.id = r."refundOfId"
    WHERE r.type = 'REFUND'
      AND r."refundOfId" IS NOT NULL
      AND (
        s.id IS NULL
        OR s."tripId" <> r."tripId"
        OR s.type NOT IN ('SHARED_EXPENSE', 'LOAN')
      )
  ) t;

  IF v_count > 0 THEN
    RAISE EXCEPTION 'Refund source invariant precheck failed: % refund(s) reference a missing, cross-trip, or disallowed source event (%). Refunds are only allowed for SHARED_EXPENSE or LOAN events in the same trip.', v_count, v_details;
  END IF;
END $$;

-- 3. Precheck: cumulative refunds for a source event cannot exceed its amount.
DO $$
DECLARE
  v_count INTEGER;
  v_details TEXT;
BEGIN
  SELECT COUNT(*), string_agg(
    format(
      'source=%s trip=%s original=%s refunded=%s',
      t.id, t."tripId", t.original_amount, t.refunded_total
    ),
    '; '
  )
  INTO v_count, v_details
  FROM (
    SELECT s.id, s."tripId", s.amount AS original_amount,
           COALESCE(SUM(r.amount), 0) AS refunded_total
    FROM "BusinessEvent" s
    JOIN "BusinessEvent" r
      ON r."refundOfId" = s.id AND r.type = 'REFUND'
    GROUP BY s.id, s."tripId", s.amount
    HAVING COALESCE(SUM(r.amount), 0) > s.amount
  ) t;

  IF v_count > 0 THEN
    RAISE EXCEPTION 'Refund cumulative cap precheck failed: % source event(s) have cumulative refunds exceeding the original amount (%). Reconcile these historical refunds before applying this migration.', v_count, v_details;
  END IF;
END $$;

-- 4. Database enforcement: Posting.memberId must belong to the event's trip.
CREATE OR REPLACE FUNCTION enforce_posting_member_same_trip()
RETURNS trigger AS $$
DECLARE
  v_event_trip TEXT;
  v_member_trip TEXT;
BEGIN
  SELECT "tripId" INTO v_event_trip
  FROM "BusinessEvent"
  WHERE id = NEW."businessEventId";

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Accounting invariant violation: BusinessEvent % does not exist for Posting %.', NEW."businessEventId", NEW.id;
  END IF;

  SELECT "tripId" INTO v_member_trip
  FROM "Member"
  WHERE id = NEW."memberId";

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Accounting invariant violation: Member % does not exist for Posting %.', NEW."memberId", NEW.id;
  END IF;

  IF v_event_trip <> v_member_trip THEN
    RAISE EXCEPTION 'Accounting invariant violation: Posting % references member % in trip %, but BusinessEvent % belongs to trip %.', NEW.id, NEW."memberId", v_member_trip, NEW."businessEventId", v_event_trip;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_posting_member_same_trip ON "Posting";
CREATE TRIGGER trigger_posting_member_same_trip
BEFORE INSERT OR UPDATE ON "Posting"
FOR EACH ROW EXECUTE FUNCTION enforce_posting_member_same_trip();

-- Protect the same invariant when a Member is moved between trips directly:
-- existing Postings cannot end up pointing at another trip's event.
CREATE OR REPLACE FUNCTION enforce_member_trip_matches_postings()
RETURNS trigger AS $$
BEGIN
  IF NEW."tripId" IS DISTINCT FROM OLD."tripId" THEN
    IF EXISTS (
      SELECT 1
      FROM "Posting" p
      JOIN "BusinessEvent" e ON e.id = p."businessEventId"
      WHERE p."memberId" = NEW.id
        AND e."tripId" <> NEW."tripId"
    ) THEN
      RAISE EXCEPTION 'Accounting invariant violation: Member % cannot move to trip % because existing Postings belong to another trip.', NEW.id, NEW."tripId";
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_member_trip_matches_postings ON "Member";
CREATE TRIGGER trigger_member_trip_matches_postings
BEFORE UPDATE OF "tripId" ON "Member"
FOR EACH ROW EXECUTE FUNCTION enforce_member_trip_matches_postings();

-- 5. Database enforcement: refund source trip/type and cumulative cap.
-- Lock the source BusinessEvent row FOR UPDATE before summing refunds so
-- concurrent refund inserts for the same source serialize. After waiting on
-- that lock, the VOLATILE function takes a fresh statement snapshot and sees
-- the prior refund transaction's committed row.
CREATE OR REPLACE FUNCTION enforce_refund_integrity()
RETURNS trigger AS $$
DECLARE
  v_source RECORD;
  v_refunded_total BIGINT;
BEGIN
  IF NEW.type <> 'REFUND' THEN
    RETURN NEW;
  END IF;

  -- Leave a NULL refundOfId for the existing check_refund_has_refundof
  -- constraint to reject with its canonical error.
  IF NEW."refundOfId" IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT id, "tripId", type, amount
  INTO v_source
  FROM "BusinessEvent"
  WHERE id = NEW."refundOfId"
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Accounting invariant violation: refund source BusinessEvent % does not exist.', NEW."refundOfId";
  END IF;

  IF v_source."tripId" <> NEW."tripId" THEN
    RAISE EXCEPTION 'Accounting invariant violation: refund % belongs to trip %, but source BusinessEvent % belongs to trip %.', NEW.id, NEW."tripId", v_source.id, v_source."tripId";
  END IF;

  IF v_source.type NOT IN ('SHARED_EXPENSE', 'LOAN') THEN
    RAISE EXCEPTION 'Accounting invariant violation: refund source BusinessEvent % has type %, but refunds are only allowed for SHARED_EXPENSE or LOAN events.', v_source.id, v_source.type;
  END IF;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_refunded_total
  FROM "BusinessEvent"
  WHERE "refundOfId" = NEW."refundOfId"
    AND type = 'REFUND';

  IF v_refunded_total + NEW.amount > v_source.amount THEN
    RAISE EXCEPTION 'Accounting invariant violation: cumulative refunds (% including this refund) for source BusinessEvent % exceed its amount (%).', v_refunded_total + NEW.amount, v_source.id, v_source.amount;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_enforce_refund_integrity ON "BusinessEvent";
CREATE TRIGGER trigger_enforce_refund_integrity
BEFORE INSERT OR UPDATE ON "BusinessEvent"
FOR EACH ROW EXECUTE FUNCTION enforce_refund_integrity();

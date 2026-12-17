-- ============================================================
-- Migration: Serialize refund cap with transaction-scoped advisory locks
-- ============================================================
--
-- D1 least privilege revokes UPDATE/DELETE on "BusinessEvent" from the
-- restricted runtime role `app_runtime`. The refund integrity trigger installed
-- by 20261216140000_enforce_refund_and_posting_integrity serialized concurrent
-- refunds with a row-level lock (`SELECT ... FOR UPDATE`) on the source event
-- row, which requires UPDATE privilege on "BusinessEvent" and therefore failed
-- with 42501 (`permission denied for table BusinessEvent`) under app_runtime.
--
-- Replace the row lock with a transaction-scoped advisory lock keyed by the
-- source event id, then re-read the source event and re-evaluate all refund
-- checks after acquiring the lock. This preserves both the cumulative-cap race
-- safety and D1 least privilege: no UPDATE grant is restored.
--
-- `CREATE OR REPLACE FUNCTION` and `DROP TRIGGER IF EXISTS` / `CREATE TRIGGER`
-- keep this migration safe to re-run, matching 20261216140000.
-- ============================================================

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

  -- Serialize concurrent refunds for the same source event with a
  -- transaction-scoped advisory lock. The two-key form namespaces Tally's
  -- refund-cap locks with hashtext('refund_cap') and keys the second slot on
  -- the source event id; a hash collision can only make unrelated refunds
  -- wait on each other, never let two refunds of the same source skip the cap.
  -- Built-in advisory locks require no table privilege. The lock is held until
  -- transaction end, so after waiting the plain SELECT below takes a fresh
  -- statement snapshot (under READ COMMITTED) and sees any prior holder's
  -- committed refund row.
  PERFORM pg_advisory_xact_lock(hashtext('refund_cap'), hashtext(NEW."refundOfId"));

  SELECT id, "tripId", type, amount
  INTO v_source
  FROM "BusinessEvent"
  WHERE id = NEW."refundOfId";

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

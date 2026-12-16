-- ============================================================
-- Migration: Enforce zero balance when a member leaves a trip
-- ============================================================
--
-- Precheck: members who already have leftAt set must have a zero balance
-- derived from Postings. Abort with the offending rows if any exist so they
-- can be settled/reconciled before the guard is enabled rather than leaving
-- broken historical state.
--
-- Audit query (same predicate as the precheck):
--   SELECT m.id, m."tripId", m."leftAt", COALESCE(SUM(p.amount), 0) AS balance
--   FROM "Member" m
--   LEFT JOIN "Posting" p ON p."memberId" = m.id
--   WHERE m."leftAt" IS NOT NULL
--   GROUP BY m.id
--   HAVING COALESCE(SUM(p.amount), 0) <> 0;
--
-- Reconciliation is intentionally an operator step (settle via events or
-- reactivate the member before applying this migration), not an automatic
-- ledger entry invented by a schema migration.
DO $$
DECLARE
  v_count INTEGER;
  v_details TEXT;
BEGIN
  SELECT COUNT(*), string_agg(
    format('member=%s trip=%s balance=%s', t.id, t."tripId", t.balance),
    '; '
  )
  INTO v_count, v_details
  FROM (
    SELECT m.id, m."tripId", COALESCE(SUM(p.amount), 0) AS balance
    FROM "Member" m
    LEFT JOIN "Posting" p ON p."memberId" = m.id
    WHERE m."leftAt" IS NOT NULL
    GROUP BY m.id
    HAVING COALESCE(SUM(p.amount), 0) <> 0
  ) t;

  IF v_count > 0 THEN
    RAISE EXCEPTION 'Member leave invariant precheck failed: % member(s) already left with non-zero balances (%). Reconcile or settle them before enabling the guard.', v_count, v_details;
  END IF;
END $$;

-- Backstop for direct writes: a Member cannot transition to a left state
-- while the sum of their Postings is non-zero. The service layer gives a
-- clean 400; this trigger protects the invariant at the database level.
CREATE OR REPLACE FUNCTION enforce_member_leave_zero_balance()
RETURNS trigger AS $$
DECLARE
  v_balance BIGINT;
BEGIN
  IF NEW."leftAt" IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_balance
  FROM "Posting"
  WHERE "memberId" = NEW.id;

  IF v_balance <> 0 THEN
    RAISE EXCEPTION 'Accounting invariant violation: member % cannot leave trip % with non-zero balance (balance: %).', NEW.id, NEW."tripId", v_balance;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_member_leave_zero_balance ON "Member";
CREATE TRIGGER trigger_member_leave_zero_balance
BEFORE INSERT OR UPDATE ON "Member"
FOR EACH ROW EXECUTE FUNCTION enforce_member_leave_zero_balance();

# Phase 5 Manual Verification — Fix Plan

**Source:** [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) and live verification
in Phase 5 WP3–WP4.
**Build tested:** deployed v1.1.0 stack (pending release); WP0 baseline local
on `feat/phase5-launch-readiness` from `Dev` at `1507279`.
**Branch:** `feat/phase5-release-verify` (launch verification follow-up).
**Status:** 1 finding logged (production demo seeding / live refunds), fixed
locally on `feat/phase5-release-verify` with a DB migration and restricted-role
integration test; live re-deploy and re-test remain pending.

## Findings

| ID | Severity | Related case | Finding | Owner | Status |
|---|---|---|---|---|---|
| 1 | P0 (launch) | Demo seeding — production; live REFUND writes | REFUND inserts fail with `42501 permission denied for table BusinessEvent` under restricted `app_runtime` because `trigger_enforce_refund_integrity` uses `SELECT ... FOR UPDATE` on `BusinessEvent` (requires UPDATE, revoked by D1) | backend/data | **Fixed locally 2026-12-17** — migration `20261218000000_refund_trigger_advisory_lock` + `backend/tests/restricted-role-refund.integration-spec.ts`; live re-test pending deploy |

### Finding 1 — refund trigger requires UPDATE privilege under `app_runtime` (FIXED)

**Evidence trail**

- **Discovery:** [README.md](README.md) "Demo seeding — production (2026-12-17)".
  Production demo seed under `app_runtime` rolled back at a `BusinessEvent`
  insert with `42501 permission denied for table BusinessEvent`. Root cause:
  `enforce_refund_integrity` in
  `20261216140000_enforce_refund_and_posting_integrity` runs
  `SELECT ... FOR UPDATE` on the source `BusinessEvent` row for `REFUND`
  inserts, which requires UPDATE privilege; migration
  `20261216160000_conditional_revoke_append_only_privileges` revoked UPDATE
  from `app_runtime`. Demo seeding succeeded only via the owner connection;
  live API refunds under `app_runtime` had the same failure.
- **Fix:** migration `20261218000000_refund_trigger_advisory_lock` replaces the
  row lock inside `enforce_refund_integrity` with a transaction-scoped advisory
  lock keyed on the source event id
  (`pg_advisory_xact_lock(hashtext('refund_cap'), hashtext("refundOfId"))`),
  then re-reads the source event and re-evaluates all existing checks after
  acquiring the lock. No UPDATE/DELETE grants were restored (D1 least
  privilege preserved).
- **Regression coverage:** new
  `backend/tests/restricted-role-refund.integration-spec.ts` creates a test
  role with SELECT + INSERT only on `BusinessEvent`/`Posting` (mirroring
  `app_runtime`) and proves: (a) REFUND insert succeeds through the trigger,
  (b) concurrent REFUND inserts serialize so the cumulative cap cannot be raced,
  (c) direct UPDATE/DELETE on `BusinessEvent` and `Posting` fail with
  permission errors, (d) non-refund event inserts succeed.
- **Local re-test (2026-12-17, Node 24.22.1, local PostgreSQL 16):**
  `pnpm lint` pass; `pnpm --filter backend test` pass — posting-engine 7
  suites/104 tests, integration 6 suites/95 tests (was 5/88; new
  restricted-role spec 7 tests), e2e 5 suites/59 tests (backend total 18
  suites/258 tests); `pnpm --filter backend build` pass; `prisma migrate dev`
  applied `20261218000000_refund_trigger_advisory_lock` cleanly to `tally_dev`
  and `prisma migrate status` reports 14 migrations, schema up to date;
  migration SQL re-applied twice to `tally_dev` cleanly (idempotent);
  `pnpm --filter frontend test` 54 files/402 tests pass (frontend untouched).
  Frontend Playwright e2e skipped (no frontend change).
- **Live re-test:** PENDING — requires deploying this change through
  `deploy.yml` with the owner migration then repeating a REFUND write as
  `app_runtime` (and the production demo seed if desired) on the deployed
  v1.1.0 stack. No production mutation or deploy was performed by this fix.

## Decisions recorded

_None yet._ Record any accepted trade-off or deferral here with a reason and
owner.

## Deferred / follow-ups

Post-release dependency advisories deferred by the pre-deploy Stage A patch
(2026-12-17; see [README.md](README.md) for the audit evidence):

1. **`zod` v4 migration — GHSA-mrhx-c7xc-m3w5** (high; `backend>zod`, currently
   `3.25.76`, fixed in `>=4.6.6`). Deferred because zod v4 is a breaking major
   migration across backend startup config validation and frontend form
   schemas. Not runtime-reachable as an attack vector: backend validates
   trusted env vars at startup and frontend validation is client-side.
   **Long-term fix:** migrate backend and frontend to zod v4 in a dedicated
   change, verify schemas/error handling, then bump to `>=4.6.6`.
2. **`deepmerge-ts` — GHSA-ggr8-5vv4-36mx** (high; `backend>prisma>@prisma/config>deepmerge-ts`,
   currently `7.1.5`, fixed in `>=8.0.0`). Deferred because it is exact-pinned
   by Prisma under `@prisma/config` (CLI/config-time only, never loaded by the
   server runtime). **Long-term fix:** revisit when Prisma updates its
   `@prisma/config` pins (or on the next Prisma upgrade); do not force a major
   override.
3. **`effect` — GHSA-7589-6fvf-x4pw** (high; `backend>prisma>@prisma/config>effect`,
   currently `3.21.0`, fixed in `>=3.22.1`). Deferred because it is
   exact-pinned by Prisma under `@prisma/config` (CLI/config-time only, never
   loaded by the server runtime). **Long-term fix:** revisit when Prisma
   updates its `@prisma/config` pins (or on the next Prisma upgrade); do not
   force an override.

## Re-test criteria

For each finding fixed: state the commit, the exact re-test performed against
the appropriate stack (local for local cases, deployed v1.1.0 for live cases),
the date, and the evidence. Blockers must be fixed and re-deployed through
`deploy.yml` before the `v1.1.0` tag.

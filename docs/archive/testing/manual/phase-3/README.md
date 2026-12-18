# Manual Testing — Tally v1.1 Phase 3

Artifacts for the Phase 3 product-surface manual verification (role and
archived read-only UI, archive/leave flows, refund and adjustment creation,
deterministic ordering/indexes, trip-summary endpoint and dashboard adoption,
shared share-resolution vectors). All cases were designed for a local dev stack
and local `tally_dev` database — never for a shared, staging, or production
database.

## Status

- **Plan:** executed on 2026-12-17; result **PASS — Ready for Phase 3**
  (local manual verification).
- **Result:** all 19 cases pass. The initial run was 12 Pass / 7 Fail (T4,
  T6–T10, T19), all caused by one pre-existing modal-overlay positioning
  defect; `Modal` was portaled to `document.body` and the failed cases were
  re-tested (66/66 geometry/interaction assertions plus T19 keyboard check).
- **Build under test:** `feat/phase3-product-surface`, commit `2eb0dab`
  (13 migrations, no seed script) + working-tree modal portal fix.
- **Automated evidence:** frontend 41 files / 271 tests, lint, build, and
  bundle check passed after the fix (total JS 534 kB raw, initial-load
  103.4 kB gzip); backend suites from the initial Phase 3 verification remain
  passing. Live/deployed checks remain unchecked in the release checklist.

## Artifacts

| File | Purpose |
|---|---|
| [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) | 19-case test plan (T1–T19; T17–T19 optional), account and lab-trip setup, expected results, coverage map, and report table |
| [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) | Execution results for T1–T19, setup/fixture records, resolved modal-overlay defect analysis with before/after measurements, and evidence screenshots |
| [evidence/](evidence/) | Viewport screenshots of the modal-overlay defect and after-fix verification from T4/T6–T10/T19 |

## Related

- [Phase 3 Product Surface Plan](../../../planning/PHASE3_PRODUCT_SURFACE_PLAN.md) — scope, implementation record, and remaining manual/live checks
- [Release Checklist](../../../../operations/RELEASE_CHECKLIST.md) — v1.1.0 release gates including manual browser smoke
- [Manual Testing — Phase 1](../phase-1/README.md) — prior phase plan and report

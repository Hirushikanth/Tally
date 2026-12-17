# Manual Testing — Tally Phase 4 (Frontend Finish)

Artifacts for the Phase 4 frontend finish: manual accessibility and visual
audit of the Paper & Copper / Night Teal design system across both themes,
keyboard and screen-reader flows, responsive widths, reduced motion, and the
fix/re-test record. All cases use the local dev stack and local `tally_dev`
database — never a shared, staging, or production database.

## Status

- **Plan:** created 2026-12-17 (WP1).
- **Execution:** automated browser/axe/keyboard/responsive audit complete
  2026-12-17 — 5 failing keyboard cases (KB-01, KB-05, KB-10, KB-11, KB-12),
  one new serious contrast defect (F-16), F-15 PASS; fixes queued in WP2.
  Maintainer screen-reader, real-device and real-phone cases remain pending.
- **Build under test:** `feat/phase4-frontend-finish` (branched from `Dev` at
  `5db76a2`).
- **Automated baseline (Node 24):** frontend 41 files / 271 tests, lint,
  build and bundle check pass (total JS 534 kB raw, initial-load 103.4 kB
  gzip); coverage 94.82% statements / 91.45% branches / 95.38% functions /
  96.38% lines.

## Artifacts

| File | Purpose |
|---|---|
| [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) | Setup/seed procedure and the 29 Appendix A cases (KB-01–KB-12, SR-01–SR-05, VC-01–VC-12) |
| [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) | Results, environment, automated evidence notes, pending human cases, and re-test log |
| [FIX_PLAN.md](FIX_PLAN.md) | Prioritised defects mapped to WP2/WP3 fixes and decisions |

## Related

- [Phase 4 Frontend Finish Plan](../../../planning/PHASE4_FRONTEND_FINISH_PLAN.md)
- [Phase 3 Manual Testing](../phase-3/README.md)
- [Phase 1 Manual Testing](../phase-1/README.md)
- [Testing conventions](../../README.md)

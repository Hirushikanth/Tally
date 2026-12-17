# Manual Testing — Tally Phase 4 (Frontend Finish)

Artifacts for the Phase 4 frontend finish: manual accessibility and visual
audit of the Paper & Copper / Night Teal design system across both themes,
keyboard and screen-reader flows, responsive widths, reduced motion, and the
fix/re-test record. All cases use the local dev stack and local `tally_dev`
database — never a shared, staging, or production database.

## Status

- **Plan:** created 2026-12-17 (WP1).
- **Execution:** automated browser/axe/keyboard/responsive audit complete
  2026-12-17 — initial audit found 5 failing keyboard cases (KB-01, KB-05,
  KB-10, KB-11, KB-12), one new serious contrast defect (F-16), and branding
  failure (F-01); F-15 PASS. WP2 fixed the failing items and re-tests now pass
  (see re-test log). Maintainer screen-reader, real-device and real-phone cases
  remain pending.
- **WP2 re-test evidence:** frontend 46 files / 289 tests; coverage 94.8%
  statements / 90.7% branches / 95.77% functions / 96.86% lines; bundle
  536 kB raw / 103.4 kB gzip; real-browser axe 0 violations across 14 views +
  11 dialog/sheet states in both themes.
- **Post-audit fixes + fresh full re-test:** a fresh execution found KB-03/04
  (modal Shift+Tab escape), VC-01 dark event-details contrast, SR-02 background
  not inert, SR-03 row metadata, and N-02/N-04/N-05/N-06/N-08; all fixed in
  signed commits `07be6b3`–`617f544` and re-tested. Final automated verdict:
  **PASS — 28/29 cases pass, 0 FAIL, 0 PARTIAL**; 86 axe scans 0 violations;
  gates: 48 files / 311 tests, coverage 94.61% / 90.9% / 96.55% / 96.78%,
  bundle 539 kB raw / 103.4 kB gzip. N-07 (844×390 desktop rail) accepted
  pending real-device review. Only VC-09 (real iOS Safari) plus real
  screen-reader/device checks remain pending maintainer.
- **Build under test:** `feat/phase4-frontend-finish` (branched from `Dev` at
  `5db76a2`; latest verified HEAD `617f544`).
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

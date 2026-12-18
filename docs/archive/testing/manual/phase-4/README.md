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
- **Status (2026-12-17, WP0–WP6 complete on `feat/phase4-frontend-finish`,
  HEAD `eac917f` + docs commit):** automated audit, WP2 fixes, post-audit fixes
  (N-01–N-06, N-08, SR-02), WP3 design-system consistency, WP4 expanded axe
  coverage, and WP5 Tier 1 Playwright visual/real-browser axe regression are
  complete. Automated verdict remains **PASS — 28/29 cases pass, 0 FAIL,
  0 PARTIAL**; WP5 real-browser axe passes **64 Tier 1 view states with
  0 critical/serious** in both themes; Playwright full suite **128 passed /
  16 skipped** on macOS and in the Playwright Linux container. Maintainer
  screen-reader (SR-01–SR-05), real-phone (VC-07), notched-landscape (VC-08 /
  F-09), and real iOS Safari (VC-09) cases remain pending; N-07 accepted
  pending real-device review.
- **WP5/close-out gates (Node 24):** frontend **53 files / 391 tests**;
  coverage **94.19% statements / 89.82% branches / 97.16% functions / 96.6%
  lines**; build pass; bundle **549 kB raw / 103.4 kB gzip** (warn thresholds
  550 kB raw / 130 kB gzip); `pnpm lint` pass. Playwright baselines committed
  for Linux (`linux/`, canonical CI) and macOS (`darwin/`) — 64 view states per
  platform; `.github/workflows/visual.yml` is manual-only and not yet
  dispatched on GitHub (requires workflow on `main`).
- **Post-close-out real-user walkthrough (2026-12-17):** live local stack with
  a throwaway account/trip (cleaned up) plus Alice's seed; most journeys,
  keyboard, mobile/touch, landscape, and theme checks passed. Found **N-09**
  (Add expense modal stale state: newly added member unselected in the split;
  cancelled/submitted draft persists on reopen) and **N-10** (`1 people`
  copy); both since **fixed + re-tested** on this branch (`b9d04ee`,
  `a98cf09`; full frontend suite 397 tests pass, lint and `tsc -b` clean).
  Recorded in [FIX_PLAN.md](FIX_PLAN.md); no live-stack re-run.
- **Build under test:** `feat/phase4-frontend-finish` (branched from `Dev` at
  `5db76a2`; latest verified HEAD `eac917f`, plus WP6 docs commit(s)).
- **Automated baseline (WP0, Node 24):** frontend 41 files / 271 tests, lint,
  build and bundle check pass (total JS 534 kB raw, initial-load 103.4 kB
  gzip); coverage 94.82% statements / 91.45% branches / 95.38% functions /
  96.38% lines.

## Artifacts

| File | Purpose |
|---|---|
| [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) | Setup/seed procedure and the 29 Appendix A cases (KB-01–KB-12, SR-01–SR-05, VC-01–VC-12) |
| [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) | Results, environment, automated evidence notes, pending human cases, and re-test log |
| [FIX_PLAN.md](FIX_PLAN.md) | Prioritised defects mapped to WP2–WP5 fixes and recorded decisions |

## Related

- [Phase 4 Frontend Finish Plan](../../../planning/PHASE4_FRONTEND_FINISH_PLAN.md)
- [Phase 3 Manual Testing](../phase-3/README.md)
- [Phase 1 Manual Testing](../phase-1/README.md)
- [Testing conventions](../../../../testing/README.md)

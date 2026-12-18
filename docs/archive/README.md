# Tally Documentation Archive

Completed planning and QA records kept unchanged for history and provenance.
Active references live in [docs/README.md](../README.md); this archive is not a
description of current behaviour.

Archived 2026-12-18 during v1.1.1 documentation cleanup. Links inside archived
documents were adjusted to remain valid from their new location; the content is
otherwise unchanged.

## Planning

| Document | Purpose |
|---|---|
| [Development Timeline](planning/DEVELOPMENT_TIMELINE.md) | Historical record — phase-by-phase implementation schedule and critical path |
| [Production Hardening](planning/PRODUCTION_HARDENING.md) | Historical record — hardening phases H1–H11, audits, and verification records |
| [Frontend Redesign](planning/FRONTEND_REDESIGN.md) | Design system record — Paper & Copper / Night Teal decisions, accessibility coverage, and follow-up backlog |
| [v1.1 Readiness Remediation Plan](planning/FEATURE_READINESS_PLAN.md) | Phase 0 decisions and Phase 1–5 correctness, security, documentation, product-surface, and launch-readiness plan |
| [Phase 2 Documentation Reconciliation Plan](planning/PHASE2_DOCUMENTATION_PLAN.md) | Executed 2026-12-16 — baseline drift audit, work packages, verification, and acceptance mapping; merged into `Dev` (`554dad4`) |
| [Phase 3 Product Surface Plan](planning/PHASE3_PRODUCT_SURFACE_PLAN.md) | Executed 2026-12-16/17 — archive/leave UI, refund/adjustment UI, read-path indexes, trip summary, shared share-resolution vectors; merged into `Dev` (`5db76a2`); local verification passed, live checks pending |
| [Phase 4 Frontend Finish Plan](planning/PHASE4_FRONTEND_FINISH_PLAN.md) | Executed 2026-12-17 — manual a11y audit, audit fixes, design-system consistency, expanded axe coverage, Playwright Tier 1 visual/real-browser axe regression, WP6 docs close-out; merged into `Dev` via PR #34 (`1507279`); maintainer screen-reader/device checks pending (folded into Phase 5 sign-off) |
| [Phase 5 Launch Readiness Plan](planning/PHASE5_LAUNCH_READINESS_PLAN.md) | **COMPLETED 2026-12-18** — v1.1.0 released: cold-start notice (L-2), read-only demo seed (L-3), Sentry enabled (L-1), `Dev` → `main` deploy + live verification, WP4 Neon backup/restore drills, README/static coverage badge (L-4)/screenshots, tag `v1.1.0` @ `749e58a` + [GitHub release](https://github.com/Hirushikanth/Tally/releases/tag/v1.1.0); two launch defects fixed (F-1 refund advisory lock, F-2 SPA fallback); human SR/VC/N checks **DEFERRED** (L-5; owner: maintainer; before v1.1.1 planning), LQ-07/LQ-13/LQ-17 pending, 3 advisory exceptions accepted |

## Testing

| Phase | Status | Folder |
|---|---|---|
| v1.1 Phase 1 remediation (P1.1–P1.3) | PASS locally on 2026-12-16; fixes merged via PR #31 (`45bfe53`) | [manual/phase-1](testing/manual/phase-1/README.md) |
| v1.1 Phase 3 product surface | PASS on 2026-12-17 — 19/19 after modal portal fix; initial 12 pass / 7 fail from pre-existing modal-overlay clipping (build `feat/phase3-product-surface` @ `2eb0dab` + working-tree fix) | [manual/phase-3](testing/manual/phase-3/README.md) |
| Phase 4 frontend finish | Complete on `feat/phase4-frontend-finish` (not merged) 2026-12-17 — automated PASS 28/29 cases (0 fail/partial), 86 axe scans 0 violations, 391 unit tests, 64 real-browser axe states 0 critical/serious, Playwright Tier 1 128 passed / 16 skipped; post-close-out real-user walkthrough logged N-09/N-10, both since fixed + re-tested (`b9d04ee`, `a98cf09`); maintainer screen-reader/device cases pending | [manual/phase-4](testing/manual/phase-4/README.md) |
| Phase 5 launch readiness (v1.1.0) | **COMPLETED 2026-12-18** — v1.1.0 released (tag `v1.1.0` @ `749e58a`; [GitHub release](https://github.com/Hirushikanth/Tally/releases/tag/v1.1.0)); live cases LQ-01–06, LQ-08–12, LQ-14–16 PASS (LQ-08 deep-link re-verified after PR #47), LQ-07/LQ-13/LQ-17 pending, maintainer SR/VC/N checks **DEFERRED** (owner: maintainer; before v1.1.1 planning); WP4 Neon drills green; 3 advisory exceptions accepted; checklist signed off with exceptions | [manual/phase-5](testing/manual/phase-5/README.md) ([report](testing/manual/phase-5/MANUAL_TEST_REPORT.md), [fix plan](testing/manual/phase-5/FIX_PLAN.md)) |

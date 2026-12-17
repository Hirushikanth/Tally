# Tally Testing Documentation

Quality-assurance records for Tally, kept separate from the operations runbooks
and architecture references. Product behaviour is documented in the core
reference docs; these folders contain test plans, execution reports, and
follow-up fixes for specific remediation phases.

## Structure

```
docs/testing/
├── manual/
│   └── phase-<N>/
│       ├── README.md               # phase summary and artifact index
│       ├── MANUAL_TEST_PLAN.md     # test cases, fixtures, expected results
│       ├── MANUAL_TEST_REPORT.md   # results table, evidence, verdict
│       └── FIX_PLAN.md             # findings, fixes, re-test criteria
└── vectors/
    └── share-resolution.json       # shared backend/frontend share vectors
```

Add one `manual/phase-<N>/` folder per remediation or release phase rather than
mixing artifacts into `docs/operations/` or `docs/planning/`. Keep historical
reports as written; note later status changes in the phase `README.md`.

## Shared test vectors

- [vectors/share-resolution.json](vectors/share-resolution.json) — valid
  `EQUAL`, `PERCENTAGE`, `EXACT`, `CUSTOM`, and `SHARES` split cases consumed
  by both backend Jest (`backend/tests/posting-engine.spec.ts`) and frontend
  Vitest (`frontend/src/lib/shareResolution.vectors.test.ts`). Backend
  validation-error cases stay in the existing unit tests.

## Manual testing phases

| Phase | Status | Folder |
|---|---|---|
| v1.1 Phase 1 remediation (P1.1–P1.3) | PASS locally on 2026-12-16; fixes merged via PR #31 (`45bfe53`) | [manual/phase-1](manual/phase-1/README.md) |
| v1.1 Phase 3 product surface | PASS on 2026-12-17 — 19/19 after modal portal fix; initial 12 pass / 7 fail from pre-existing modal-overlay clipping (build `feat/phase3-product-surface` @ `2eb0dab` + working-tree fix) | [manual/phase-3](manual/phase-3/README.md) |
| Phase 4 frontend finish | Complete on `feat/phase4-frontend-finish` (not merged) 2026-12-17 — automated PASS 28/29 cases (0 fail/partial), 86 axe scans 0 violations, 391 unit tests, 64 real-browser axe states 0 critical/serious, Playwright Tier 1 128 passed / 16 skipped; post-close-out real-user walkthrough logged N-09/N-10, both since fixed + re-tested (`b9d04ee`, `a98cf09`); maintainer screen-reader/device cases pending | [manual/phase-4](manual/phase-4/README.md) |
| Phase 5 launch readiness (v1.1.0) | **COMPLETED 2026-12-18** — v1.1.0 released (tag `v1.1.0` @ `749e58a`; [GitHub release](https://github.com/Hirushikanth/Tally/releases/tag/v1.1.0)); live cases LQ-01–06, LQ-08–12, LQ-14–16 PASS (LQ-08 deep-link re-verified after PR #47), LQ-07/LQ-13/LQ-17 pending, maintainer SR/VC/N checks **DEFERRED** (owner: maintainer; before v1.1.1 planning); WP4 Neon drills green; 3 advisory exceptions accepted; checklist signed off with exceptions | [manual/phase-5](manual/phase-5/README.md) ([report](manual/phase-5/MANUAL_TEST_REPORT.md), [fix plan](manual/phase-5/FIX_PLAN.md)) |

## Related docs

- [v1.1 Readiness Remediation Plan](../planning/FEATURE_READINESS_PLAN.md) — phase scope and follow-up work
- [Phase 2 Documentation Reconciliation Plan](../planning/PHASE2_DOCUMENTATION_PLAN.md) — reconciled current-behavior docs and linked these QA artifacts
- [Release Checklist](../operations/RELEASE_CHECKLIST.md) — release gates and manual QA journey
- [Security Policy](../../SECURITY.md) — security hardening context referenced by test cases

# Tally Testing Documentation

Quality-assurance records for Tally, kept separate from the operations runbooks
and architecture references. Product behaviour is documented in the core
reference docs; these folders contain test plans, execution reports, and
follow-up fixes for specific remediation phases.

## Structure

```
docs/testing/
├── manual/
│   └── v1.1.1-live-simulation/     # active input record
└── vectors/
    └── share-resolution.json       # shared backend/frontend share vectors

docs/archive/testing/manual/
├── phase-1/
├── phase-3/
├── phase-4/
└── phase-5/                        # completed phases, archived 2026-12-18
```

Completed phase folders are archived under `docs/archive/testing/manual/` (see
[archive README](../archive/README.md#testing)). Add new artifacts under
`docs/testing/manual/` and avoid `docs/operations/` or `docs/planning/`. Keep
historical reports as written; note later status changes in the phase
`README.md`.

## Shared test vectors

- [vectors/share-resolution.json](vectors/share-resolution.json) — valid
  `EQUAL`, `PERCENTAGE`, `EXACT`, `CUSTOM`, and `SHARES` split cases consumed
  by both backend Jest (`backend/tests/posting-engine.spec.ts`) and frontend
  Vitest (`frontend/src/lib/shareResolution.vectors.test.ts`). Backend
  validation-error cases stay in the existing unit tests.

## Manual testing records

| Record | Status | Folder |
|---|---|---|
| v1.1.1 live multi-user simulation (input) | Recorded 2026-12-18 — 8 simulated users across 2 teams on production UI; no critical/high bugs; 8 minor findings documented for v1.1.1 (not fixed yet) | [manual/v1.1.1-live-simulation](manual/v1.1.1-live-simulation/README.md) |

## Archived manual testing phases

| Phase | Status | Folder |
|---|---|---|
| v1.1 Phase 1 remediation (P1.1–P1.3) | PASS locally on 2026-12-16; fixes merged via PR #31 (`45bfe53`) | [archive/manual/phase-1](../archive/testing/manual/phase-1/README.md) |
| v1.1 Phase 3 product surface | PASS on 2026-12-17 — 19/19 after modal portal fix; initial 12 pass / 7 fail from pre-existing modal-overlay clipping (build `feat/phase3-product-surface` @ `2eb0dab` + working-tree fix) | [archive/manual/phase-3](../archive/testing/manual/phase-3/README.md) |
| Phase 4 frontend finish | Complete on `feat/phase4-frontend-finish` (not merged) 2026-12-17 — automated PASS 28/29 cases (0 fail/partial), 86 axe scans 0 violations, 391 unit tests, 64 real-browser axe states 0 critical/serious, Playwright Tier 1 128 passed / 16 skipped; post-close-out real-user walkthrough logged N-09/N-10, both since fixed + re-tested (`b9d04ee`, `a98cf09`); maintainer screen-reader/device cases pending | [archive/manual/phase-4](../archive/testing/manual/phase-4/README.md) |
| Phase 5 launch readiness (v1.1.0) | **COMPLETED 2026-12-18** — v1.1.0 released (tag `v1.1.0` @ `749e58a`; [GitHub release](https://github.com/Hirushikanth/Tally/releases/tag/v1.1.0)); live cases LQ-01–06, LQ-08–12, LQ-14–16 PASS (LQ-08 deep-link re-verified after PR #47), LQ-07/LQ-13/LQ-17 pending, maintainer SR/VC/N checks **DEFERRED** (owner: maintainer; before v1.1.1 planning); WP4 Neon drills green; 3 advisory exceptions accepted; checklist signed off with exceptions | [archive/manual/phase-5](../archive/testing/manual/phase-5/README.md) ([report](../archive/testing/manual/phase-5/MANUAL_TEST_REPORT.md), [fix plan](../archive/testing/manual/phase-5/FIX_PLAN.md)) |

## Related docs

- [v1.1 Readiness Remediation Plan](../archive/planning/FEATURE_READINESS_PLAN.md) — archived phase scope and follow-up work
- [Phase 2 Documentation Reconciliation Plan](../archive/planning/PHASE2_DOCUMENTATION_PLAN.md) — archived reconciliation record
- [Release Checklist](../operations/RELEASE_CHECKLIST.md) — release gates and manual QA journey
- [Security Policy](../../SECURITY.md) — security hardening context referenced by test cases

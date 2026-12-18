# Tally Documentation

Index of Tally's project documentation. For setup, scripts, and an overview of
the app, start with the root [README](../README.md).

## Core references

| Document | Purpose |
|---|---|
| [Accounting Specification](accounting/ACCOUNTING.md) | Accounting constitution: business events, posting rules, ledger invariants |
| [System Architecture](architecture/ARCHITECTURE.md) | Layering, request flow, read paths, permissions, deployment topology |
| [Project Context](architecture/PROJECT_CONTEXT.md) | Full project brief, data model, product decisions, and definition of done |
| [Deployment Runbook](operations/DEPLOYMENT.md) | Production topology, provisioning, environment variables, backups, rollback |
| [Public Demo Runbook](operations/DEMO.md) | Public read-only demo account: seed script, additive reset, accepted trade-offs |
| [Release Checklist](operations/RELEASE_CHECKLIST.md) | Pre-release verification gates and manual QA journey |
| [Decisions](DECISIONS.md) | Architecture Decision Records and accepted trade-offs |

## Planning records

These documents record the implementation, hardening, redesign, and readiness
plans. Historical planning records intentionally retain earlier plans and
terminology; the core references above describe current behavior.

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

Status: Phase 0 decisions are resolved. The v1.1 Phase 1 remediation is
implemented (D1–D6; local manual verification passed on 2026-12-16, not live
production checks) and merged into `Dev` (`45bfe53`). Phase 2 documentation
reconciliation (`554dad4`) and Phase 3 product surface (`5db76a2`) are merged
into `Dev`; Phases 1–4 shipped in v1.1.0. Phase 4 frontend finish is complete
(WP0–WP6; local automated verification passed on 2026-12-17; its maintainer
screen-reader and real-device checks were folded into Phase 5 and remain
deferred). Phase 5 launch readiness is **COMPLETED 2026-12-18** — v1.1.0 was
deployed through the pipeline, tagged `v1.1.0` at `749e58a` (PR #47) and
published as a
[GitHub release](https://github.com/Hirushikanth/Tally/releases/tag/v1.1.0);
release bookkeeping lives on `Dev` while `main` @ `749e58a` stays the tagged
release commit. The
[Release Checklist](operations/RELEASE_CHECKLIST.md) records the full sign-off
with explicit exceptions: maintainer human checks SR-01–SR-05, VC-07/VC-09 and
VC-08/N-07 **DEFERRED** (owner: maintainer; complete before v1.1.1 planning
begins), LQ-07/LQ-13/LQ-17 pending, and three accepted non-runtime-reachable
advisory exceptions (`zod`, `deepmerge-ts`, `effect`).

## Testing & QA

| Document | Purpose |
|---|---|
| [Testing Documentation](testing/README.md) | Manual test plans, reports, fix plans, and phase-folder conventions |

## Repository docs

| Document | Purpose |
|---|---|
| [README](../README.md) | Project overview, repository layout, local setup, testing |
| [Contributing](../CONTRIBUTING.md) | Requirements, commands, workflow, and rules for `main` |
| [Security Policy](../SECURITY.md) | Vulnerability reporting and security hardening context |

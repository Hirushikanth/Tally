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
| [Phase 5 Launch Readiness Plan](planning/PHASE5_LAUNCH_READINESS_PLAN.md) | Planned 2026-12-17, not started — v1.1.0 release: cold-start notice, read-only demo seed, Sentry enablement, `Dev` → `main` merge/deploy, live QA + maintainer SR/device checks, Neon backup/restore drill, README/badges/screenshots, `v1.1.0` tag |

Status: Phase 0 decisions are resolved. The v1.1 Phase 1 remediation is
implemented (D1–D6; local manual verification passed on 2026-12-16, not live
production checks) and merged into `Dev` (`45bfe53`). Phase 2 documentation
reconciliation (`554dad4`) and Phase 3 product surface (`5db76a2`) are merged
into `Dev` and are not yet advanced to `main`. Phase 4 frontend finish is
complete on `feat/phase4-frontend-finish` (WP0–WP6; local automated verification
passed on 2026-12-17, not live checks; maintainer screen-reader and real-device
checks remain pending; not merged). Phase 5 launch readiness is planned
([PHASE5_LAUNCH_READINESS_PLAN.md](planning/PHASE5_LAUNCH_READINESS_PLAN.md)) —
it will merge `Dev` to `main`, deploy and verify v1.1.0 live, fold the pending
maintainer checks into its sign-off, and tag the release.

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

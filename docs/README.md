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
| [Phase 2 Documentation Reconciliation Plan](planning/PHASE2_DOCUMENTATION_PLAN.md) | Executed 2026-12-16 — baseline drift audit, work packages, verification, and acceptance mapping |
| [Phase 3 Product Surface Plan](planning/PHASE3_PRODUCT_SURFACE_PLAN.md) | Executed 2026-12-16 — archive/leave UI, refund/adjustment UI, read-path indexes, trip summary, shared share-resolution vectors; implemented and locally verified on `feat/phase3-product-surface` (uncommitted), manual smoke/live checks pending |

Status: Phase 0 decisions are resolved and the v1.1 Phase 1 remediation is
implemented in code (D1–D6; local manual verification passed on 2026-12-16,
not live production checks). Phase 2 documentation reconciliation is complete
on `docs/phase2-documentation-reconciliation` (pending merge). Phase 3 product
surface is implemented locally on `feat/phase3-product-surface` (uncommitted);
automated verification passed locally on 2026-12-16, while manual browser smoke
and live/release checks remain pending. Phases 4–5 remain open.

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

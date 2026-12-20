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

Active planning records for the current cycle. Completed plans and historical
records have been archived in [`docs/archive/`](archive/README.md); they
intentionally retain earlier plans and terminology, while the core references
above describe current behaviour.

| Document | Purpose |
|---|---|
| [v1.1.1 Scope and Backlog](planning/V1.1.1_SCOPE.md) | Docs archive complete 2026-12-18; live-simulation findings (V111-01–08) and security review register (SEC-01–18); implementation not started |
| [v1.1.1 Implementation Plan](planning/V1.1.1_PLAN.md) | Planned 2026-12-18; WP0–WP6 sequence, security evidence gates, finding traceability, estimates, and release definition of done |
| [v1.2 Performance Optimization Plan](v1.2-plan.md) | Planned 2026-12-20; query scaling, indexes, bounded reads, caching, frontend loading, and safe optimistic UI |

## Archived records

Completed implementation, hardening, redesign, readiness, and QA records are
kept unchanged under [`docs/archive/`](archive/README.md):

| Group | Contents |
|---|---|
| [Archived planning records](archive/README.md#planning) | Development timeline, production hardening H1–H11, frontend redesign, v1.1 readiness plan, Phase 2–5 plans |
| [Archived QA records](archive/README.md#testing) | Manual testing artifacts for phases 1, 3, 4, and 5 |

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
VC-08/N-07 plus LQ-07/LQ-13/LQ-17 are carried into v1.1.1 WP0 by maintainer
decision on 2026-12-18; three non-runtime-reachable advisory exceptions
(`zod`, `deepmerge-ts`, `effect`) must be re-triaged during the security review.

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

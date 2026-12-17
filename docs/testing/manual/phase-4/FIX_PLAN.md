# Phase 4 Manual Audit — Fix Plan

**Source:** [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) and the Phase 4
plan's candidate findings.
**Build tested:** `feat/phase4-frontend-finish` (from `Dev` at `5db76a2`).
**Branch:** `feat/phase4-frontend-finish`.
**Status:** started 2026-12-17 — audit results pending; candidate findings
pre-verified against source.

## Decisions to record after the audit

| Decision | Options | Current note |
|---|---|---|
| F-05 dialog unification | Shared `useDialogBehavior` hook used by `Modal` and More sheet; body scroll lock; drag-safe overlay close; optional `inert` | Confirm scope in audit |
| F-06 chained-modal focus | Restore focus to originating row/trigger instead of unmounted dialog button | Verify KB-05 in browser |
| F-08 icons / `StateMessage` | Inline SVG icon set + shared empty/error state component; remove emoji options and dead `categoryIcon` | Recommended before WP5 |
| F-10 action hierarchy | Keep Add expense primary; move secondary actions to accessible menu/sheet | Needs decision gate |
| F-14 theme System option | Third settings option that clears `tally-theme` and tracks OS | Recommended (small) |

## Prioritised defects and fixes

| Priority | Finding | Related case | Owner | Status |
|---|---|---|---|---|
| P1 Must | F-01 favicon/template asset/theme-color | VC-11 | WP2 | pending |
| P1 Must | F-02 currency-blind chart copy | VC-04 | WP2 | pending |
| P1 Must | F-03 dead CSS classes | — | WP2 | pending |
| P1 Must | F-07 skip-link target + route-change focus | KB-01, KB-11 | WP2 | pending |
| P1 Must | F-09 `viewport-fit=cover` + safe areas | VC-08, VC-09 | WP2 | pending |
| P1 Must | F-04 toast error role/duration/pause | KB-10 | WP2 | pending |
| P1 Must | F-06 chained-modal focus restore (if confirmed) | KB-05 | WP2 | pending browser verify |
| P1 Must | F-15 reduced-motion chart verification | VC-05 | WP2 (verify) | pending browser verify |
| P2 Should | F-05 shared dialog behaviour | KB-03/04/12 | WP3 | pending |
| P2 Should | F-08 icons/StateMessage + F-13 inline styles | VC-04/11 | WP3 | pending |
| P2 Should | F-10 dashboard/expenses action hierarchy | VC-04 | WP3 (decision) | pending |
| P2 Must | F-11 automated axe coverage expansion | — | WP4 | pending |
| P3 Could | F-12 skeleton loading states | VC-04 | WP3/Could | pending |
| P3 Could | F-14 System theme option | VC-06 | WP3/Could | pending |

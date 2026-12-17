# Manual Test Report — Tally Phase 4 (Frontend Finish)

**Plan:** [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md)
**Build under test:** `feat/phase4-frontend-finish` (branched from `Dev` at
`5db76a2`); initial baseline commit before code changes.
**Date started:** 2026-12-17.
**Tester:** agent (automated browser/axe/keyboard/responsive evidence) and
maintainer (screen-reader, real iOS, real-phone cases — pending).

## Environment

| Item | Value |
|---|---|
| OS | macOS (darwin) |
| Node | v24.22.1 (`.nvmrc` 24) |
| Browser | Chrome-family via in-app browser extension (automated audit) |
| Local stack | production frontend dev server + backend on :3000; local `tally_dev` PostgreSQL |
| Seed | `Phase 4 Audit` (4 members, all five event types) and `Phase 4 Archived` |

## Baseline (WP0)

| Gate | Result |
|---|---|
| `pnpm install --frozen-lockfile` | pass |
| `pnpm lint` | pass |
| `pnpm --filter frontend test` | 41 files / 271 tests pass |
| `pnpm --filter frontend test:coverage` | 94.82% stmts / 91.45% branch / 95.38% funcs / 96.38% lines (thresholds: statements 40 / functions 40 / lines 40 / branches 30) |
| `pnpm --filter frontend build` | pass |
| `pnpm --filter frontend check:bundle` | 534 kB raw / 103.4 kB gzip (warn/fail budgets 550/700 kB and 130/160 kB gzip) |

> Note: default system Node 25.8.2 fails 106/271 frontend tests with
> `storage.setItem is not a function`; all gates above were run under Node 24.

## Seed fixture

Seeded via the B3 procedure on 2026-12-17 into `tally_dev`:

- `Phase 4 Audit` id `cmxqss0y60005cz61fkp7j4d3`
- `Phase 4 Archived` id `cmxqss11w0013cz61sq48bo6c`
- Balances: Alice OWNER +3150.00, Bob MEMBER -1400.00, Charlie VIEWER
  -850.00, Dana ADMIN -900.00 (sum 0).
- Events: shared expense 4000.00, loan 1500.00, settlement 1000.00, refund
  400.00, adjustment 50.00.

## Results

### C.1 Keyboard

| ID | Result | Evidence / notes |
|---|---|---|
| KB-01 | pending | |
| KB-02 | pending | |
| KB-03 | pending | |
| KB-04 | pending | |
| KB-05 | pending | |
| KB-06 | pending | |
| KB-07 | pending | |
| KB-08 | pending | |
| KB-09 | pending | |
| KB-10 | pending | |
| KB-11 | pending | |
| KB-12 | pending | |

### C.2 Screen reader — maintainer pending

| ID | Result | Evidence / notes |
|---|---|---|
| SR-01 | pending (maintainer) | |
| SR-02 | pending (maintainer) | |
| SR-03 | pending (maintainer) | |
| SR-04 | pending (maintainer) | |
| SR-05 | pending (maintainer) | |

### C.3 Visual, responsive, and preference

| ID | Result | Evidence / notes |
|---|---|---|
| VC-01 | pending | |
| VC-02 | pending | |
| VC-03 | pending | |
| VC-04 | pending | |
| VC-05 | pending | |
| VC-06 | pending | |
| VC-07 | pending (maintainer) | real phone |
| VC-08 | pending | |
| VC-09 | pending (maintainer) | real iOS Safari |
| VC-10 | pending | |
| VC-11 | pending | |
| VC-12 | pending | optional |

## Code-inspection notes (pre-audit, 2026-12-17)

These are confirmed against the live source; browser verification is in
progress.

- **F-01** favicon is the purple Vite template; `public/icons.svg` has no
  references; no `theme-color` meta.
- **F-02** balance-chart net copy says "Every rupee owed is a rupee due."
- **F-03** dead CSS confirmed: `.trip-status--settled`, `.text-gold`,
  `.text-green`, `.text-red`, `.glass-panel`, `.mono-amount.gold`.
- **F-04** toasts: fixed 4000 ms timeout for all types, one polite
  `role="status"` container, no pause on hover/focus.
- **F-05** `Modal`: no body scroll lock, closes on overlay `click` regardless
  of drag origin, no `inert`; Sidebar More sheet has its own trap + lock.
- **F-06** Event details → Refund unmounts the details modal while its close
  effect tries to restore focus to its own Refund button.
- **F-07** `<main id="main-content">` has no `tabIndex`; route changes update
  the title only.
- **F-08** emoji used in empty/error states, both Add expense and Refund
  category options, and dead `categoryIcon`; inline styles in
  `QueryErrorState`, `ErrorBoundary`, `App` fallback and `Button` spinner.
- **F-09** `viewport-fit=cover` absent from `index.html`; safe-area CSS already
  present.
- **F-10** dashboard action bar has up to 6 buttons for OWNER/ADMIN, with
  Archive trip next to primary actions.
- **F-11** axe suite lacks Register, Forgot-password, Settings, New-trip,
  Loan/Record payment/Add member modals, EventDetailsModal, More sheet, empty
  and error states.
- **F-14** no "System" theme option; store/init script already track OS while
  no stored choice exists.
- **F-15** reduced-motion CSS zeroes transitions; still to confirm in browser.

## Re-test log

*(append dated entries here; do not overwrite earlier results)*

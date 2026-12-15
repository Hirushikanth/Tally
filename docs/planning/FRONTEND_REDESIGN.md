# Tally — Frontend Template Redesign Record

> Branch: `feat/template-redesign` (based on `main`). Reference design:
> *Tally, trip ledger* — Paper & Copper (light) and Night Teal (dark).
> This record captures the design decisions, completed phases, and the
> follow-up backlog for the frontend.

---

## Design system decisions

- **Themes:** Paper & Copper is the light base; Night Teal is applied through
  `document.documentElement.dataset.theme`. An explicit choice is stored in
  `localStorage` under `tally-theme`; first visits follow the OS preference via
  a prepaint script in `frontend/index.html` to avoid a flash.
- **Tokens:** Semantic CSS variables in `frontend/src/index.css` cover
  surfaces, ink, copper accent, owed/owe status colours, chart/category colours,
  radii, typography, focus rings, scrollbars and native `color-scheme`. Legacy
  Emerald/Night aliases were removed after migrating the last references
  (`ErrorBoundary`) to semantic tokens.
- **Typography & surfaces:** Bricolage Grotesque for UI copy, Spline Sans Mono
  for amounts, 22px-radius glass cards, and copper/teal semantics (copper =
  owes, teal = is owed). No new runtime dependencies or chart libraries were
  added.
- **Signed amounts:** `MonoAmount` with `asBalance` now formats via
  `formatSignedAmount(value, currency)` so non-LKR trips render the right
  currency prefix while keeping positive = owed, negative = owe, zero = neutral.
- **Categories:** Shared `categoryColor` / `normalizeCategoryLabel` helpers keep
  category labels and dots consistent; unknown categories keep their label with
  the neutral misc colour, and missing categories display **Other**.
- **Balances chart:** Reusable `BalanceChart` sorts members descending and shows
  a centred zero line (left owes in copper, right is owed in teal) with
  screen-reader sentences and reduced-motion support.
- **Settle up:** `/trips/:tripId/settle` is a dedicated page using only the
  backend settlement suggestions endpoint; no client-side debt simplification.
  Each suggested transfer is recorded through the existing cash-movement API
  with per-card pending state.
- **Ledger:** `/trips/:tripId/ledger` supports `?member=<memberId>` deep links
  from the Balances member rows, which also drive the selected member pill.
- **Navigation & states:** Existing routes, validation, accounting semantics and
  modal focus-trap / Escape / focus-restore behaviour were preserved. Sidebar
  rail and mobile bottom nav + More sheet remain route-driven.
- **Accessibility:** Skip link, visible focus rings, `aria-pressed` chips/tabs,
  labelled dialogs, toast live region, reduced-motion handling and axe scans
  for login, trips, overview, expenses, balances, settle up, ledger and the
  add-expense dialog are part of the test suite.

---

## Follow-up backlog

1. **Read-only backend summary endpoint**
   - Add a read-only aggregate endpoint for trip-list spend/count summaries and
     overview totals so the frontend no longer fetches all event pages or
     relies on `_count` for display totals.
   - Include per-trip shared spend, member count, event count and optionally
     last activity; keep balances/suggestions on the existing ledger endpoints.
2. **Visual regression and screenshot checks**
   - Add browser-level screenshot snapshots (for example Playwright) for both
     themes at ~360, 390, 768, 820, 1024 and 1440px, covering trip cards, chart,
     expenses, balances, settle up, ledger, auth and open modals.
   - Automated axe scans cover structural a11y; visual/manual checks are still
     needed for colour contrast and layout polish across themes.
3. **Known limitations**
   - Trip cards intentionally omit spend totals until the summary endpoint
     exists.
   - Category colours are decorative; the real palette values live in theme
     tokens / Settings swatches.
   - Safe-area insets are authored in CSS (`env(safe-area-inset-*)`); full
     edge-to-edge mobile support depends on adding `viewport-fit=cover` when
     the app is shipped as an installed/PWA experience.

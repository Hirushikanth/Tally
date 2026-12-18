# Tally — Frontend Template Redesign Record

> Branch: `feat/template-redesign` (based on `main`). Reference design:
> *Tally, trip ledger* — Paper & Copper (light) and Night Teal (dark).
> This record captures the design decisions, completed phases, and the
> follow-up backlog for the frontend.

---

## Design system decisions

- **Themes:** Paper & Copper is the light base; Night Teal is applied through
  `document.documentElement.dataset.theme`. The preference stored in
  `localStorage` under `tally-theme` is `light`, `dark`, or `system`; first
  visits (no stored key) and `system` follow the OS preference. The same-origin
  prepaint script `/theme-init.js` applies the resolved theme before first
  paint to avoid a flash, and a single `theme-color` meta is kept in sync with
  the resolved app theme (not the OS media query).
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
- **Shared UI primitives:** Dialogs and the mobile More sheet share the
  `useDialog` hook (focus trap, Escape for the topmost dialog, body scroll lock,
  drag-safe overlay dismissal, background `inert`, focus restore). Empty/error
  states use shared inline-SVG icons and `StateMessage` (no emoji as functional
  UI); `Skeleton`/`LoadingState` cover initial card/chart/list loading;
  `ActionMenu` provides progressive action menus with roving focus, Escape,
  and danger separation. Presentation styles use tokens rather than inline
  `style={{}}`; dynamic CSS custom properties remain where intentional.
- **Action hierarchy:** `Add expense` is the sole primary action on the
  dashboard and expenses page. Secondary actions live in the accessible
  **More actions** menu: on the dashboard, `Loan`, `Record payment`,
  `Add member`, and `Adjust balances`; on the expenses page, `Loan`,
  `Record payment`, and `Adjust balances` when permitted. Destructive
  `Archive trip`/`Leave trip` items are separated and styled as danger.
  `frontend/src/lib/permissions.ts` remains the sole client-side
  role/archived gate; the backend stays authoritative.
- **Accessibility:** Skip link (with focusable `main` target), visible focus
  rings, route-change focus/heading management, `aria-pressed` chips/tabs,
  labelled dialogs/sheets with background `inert`, pausable toast live regions,
  reduced-motion handling, and expanded jsdom axe scans are part of the test
  suite. WP5 adds API-mocked Playwright Chromium visual regression plus
  real-browser `@axe-core/playwright` scans (WCAG 2 A/AA) on Tier 1 views in
  both themes, covering colour contrast and dark-theme issues that jsdom cannot.

---

## Completed follow-up items (Phase 4, 2026-12-17)

- **Visual regression and real-browser a11y:** Tier 1 Playwright Chromium
  suite (`frontend/e2e/`) with API mocks, fixed clock, reduced motion, three
  widths (390/820/1440), both themes, and 64 captured view states; real-browser
  axe on the same states passes with 0 critical/serious violations in both
  themes. Platform-suffixed baselines (`linux/` for Ubuntu CI, `darwin/` for
  local macOS) are committed, and `.github/workflows/visual.yml` is a
  manual-only `workflow_dispatch` workflow that uploads artifacts without
  committing snapshots (D8).
- **Safe-area / edge-to-edge prerequisite:** `viewport-fit=cover` is set in
  `frontend/index.html` and safe-area insets are applied to app main, bottom
  nav, More sheet, modals, and toasts (F-09); real notched-device verification
  remains a maintainer check.
- **Icons, state components, dialogs, skeletons, and System theme:** removed
  emoji-as-icons and dead `categoryIcon`, replaced inline presentation styles,
  added the shared `useDialog`/`StateMessage`/`ActionMenu`/`Skeleton`
  primitives and the third `System` theme option (`light`/`dark`/`system`).
- **Dashboard overview summary endpoint:** Phase 3 added the read-only
  `GET /trips/:tripId/summary` endpoint and dashboard adoption, removing the
  dashboard event-page fan-out.

---

## Remaining backlog

1. **Trip-list spend/count summaries**
   - Optional extension of the read-only summary work: aggregate per-trip
     spend, member count, event count, and optionally last activity for trip
     cards so they no longer rely on `_count` or omit spend totals.
   - Keep balances/suggestions on the existing ledger endpoints.
2. **Visual regression Tier 2 (deferred, Could)**
   - Extend Playwright coverage to 360/768/1024 widths, empty/error/loading
     states, remaining modals, forgot-password steps, expenses page, and
     long-name fixtures.
   - `ExpensesPage` still uses the older `aria-label="View details for …"`
     pattern; it is not in the Tier 1 axe matrix and may hit
     `label-content-name-mismatch` if added under `wcag21a`.
   - Dispatch `.github/workflows/visual.yml` on GitHub after the workflow
     exists on the default branch (`main`) and confirm artifact upload; Linux
     baselines were generated and verified in the matching Playwright Ubuntu
     container locally (D8).
3. **Deferred polish**
   - Password visibility toggle exposes state via its changing name only (no
     `aria-pressed`); logged as a minor observation, not changed.
   - Maintainer real screen-reader, real-phone, notched-landscape, and real
     iOS Safari checks remain pending; Windows forced-colors was a quick-look
     pass only.
4. **Known limitations**
   - Trip cards intentionally omit spend totals until a trip-list summary
     endpoint exists.
   - Category colours are decorative; the real palette values live in theme
     tokens / Settings swatches.
   - PWA/installable-app work remains out of scope; only the
     `viewport-fit=cover` prerequisite and safe-area insets are in place.
   - Visual baselines are per-platform (Linux CI + macOS local) because font
     and anti-aliasing rasterization differs between operating systems.

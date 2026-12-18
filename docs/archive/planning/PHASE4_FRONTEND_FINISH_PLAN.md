# Tally — Phase 4 Plan: Frontend Finish

> **Repo path:** `docs/planning/PHASE4_FRONTEND_FINISH_PLAN.md`
> **Status:** Complete — WP0–WP6 executed 2026-12-17 on `feat/phase4-frontend-finish` (branched from `Dev` `5db76a2`; **not merged** to `Dev` or `main`). Docs closed out 2026-12-17; a post-close-out real-user walkthrough logged findings **N-09/N-10** in `FIX_PLAN.md`, both since **fixed + re-tested** on this branch (`b9d04ee`, `a98cf09`; full frontend suite 397 tests pass, lint and `tsc -b` clean). Maintainer real screen-reader/device checks remain pending. See the completion record at the bottom.
> **Parent plan:** [`FEATURE_READINESS_PLAN.md`](FEATURE_READINESS_PLAN.md) → "Phase 4 — Frontend finish"
> **Decisions in force:** D7 (keep Paper & Copper / Night Teal; correctness + security before UI breadth; <5 h/week, no fixed deadline); D8 (Playwright Chromium Tier 1, real-browser axe, per-platform baselines, manual-only non-committing workflow)
> **Audience:** the maintainer and any AI agent picking up a work package. Each WP is written to be executable on its own.

---

## 0. TL;DR for an agent

1. **This phase is frontend-only.** No backend, Prisma, migration or API-contract changes. If a task seems to need one, stop and raise it.
2. **Order matters:** baseline → manual accessibility audit → fix pass → design-system consistency → automated a11y coverage → Playwright visual regression → docs. The audit *drives* the fix list; do not skip it.
3. **Do not break the non-negotiables in §2** (strict CSP, accounting vocabulary, colour semantics, bundle budget, state split).
4. **Every change ships with tests** and must keep `pnpm lint`, `pnpm --filter frontend test`, `pnpm --filter frontend build` and `pnpm --filter frontend check:bundle` green.
5. **Verify before trusting this document.** It is derived from a packed snapshot that is missing some files (see §3.3). Re-confirm each finding in the live repo before fixing it.
6. Never claim live/deployed verification. Record local evidence honestly (as Phase 1 and Phase 3 did).

Suggested reading order: `docs/README.md` → `docs/accounting/ACCOUNTING.md` §3.8 → `docs/planning/FRONTEND_REDESIGN.md` → `docs/architecture/PROJECT_CONTEXT.md` §10.6 and §13 → `frontend/src/index.css` → this plan.

---

## 1. Goal and scope

### 1.1 Goal

Finish the Paper & Copper / Night Teal design system so every page, modal, and state looks and behaves consistently in both themes and at every supported width. Prove accessibility with a real manual pass, then lock the visual result in with Playwright regression tests.

### 1.2 Scope tiers (so work can stop at any tier boundary)

| Tier | Meaning | Work packages |
|---|---|---|
| **Must** | Required for a credible public launch. Do first. | WP0, WP1, WP2, WP4, WP6 |
| **Should** | Completes the design-system promise. | WP3 |
| **Could** | Valuable, defer if time is tight. | WP5 Tier 2 snapshots, skeleton loaders, theme "System" option, inline-style cleanup |
| **Minimal Playwright** | Cheapest useful visual safety net. | WP5 Tier 1 only |

### 1.3 Out of scope

- Any backend/API/DB change, new event types, new roles, new product features.
- New runtime dependencies for icons/animation/UI kits (see budget rules). Dev-only tooling (Playwright, `@axe-core/playwright`) is allowed.
- PWA/installable app work (only the `viewport-fit=cover` prerequisite is in scope).
- README/screenshots/demo account/backup drill — that is **Phase 5** (see §9).
- Replacing the Modal/BalanceChart architecture wholesale.

---

## 2. Non-negotiables (carry into every WP)

| Rule | Detail | Source |
|---|---|---|
| **Vocabulary** | UI never shows "debit", "credit", "posting", "journal", or ledger "account". Use: paid, owes, is owed, lent, borrowed, refunded, settled. ("Ledger" as a page name already exists and is fine.) | ACCOUNTING §3.8 |
| **Colour semantics** | Copper = **owes** (negative). Teal = **is owed** (positive). Never invert. Zero = neutral. | PROJECT_CONTEXT §13 |
| **Strict CSP** | `script-src 'self'` (no inline scripts), `style-src 'self'` (no `<style>` tags/inline style *elements*), `style-src-attr 'unsafe-inline'` (React `style={{}}` props are allowed), `img-src 'self' data:`, `font-src 'self'`. No CDN fonts/scripts. Any change to the policy must be made identically in `frontend/vercel.json` **and** `frontend/nginx/default.conf.template` (asserted by `frontend/src/lib/csp.test.ts`). | D-series / P1.3A |
| **State split** | Zustand = client/UI state. TanStack Query = server data. Never store fetched data in Zustand. | ARCHITECTURE §9 |
| **Write gating** | Role/archived gating lives in `frontend/src/lib/permissions.ts`; backend stays authoritative. Don't re-implement gating ad hoc. | ARCHITECTURE §7 |
| **Bundle budget** | `check:bundle`: total raw JS warn >550 kB / fail >700 kB; initial gzip warn >130 kB / fail >160 kB. Last recorded after WP5: 549 kB raw, 103.4 kB gzip. Icons = inline SVG components, no icon library. | `frontend/scripts/check-bundle-size.mjs` |
| **No design-token drift** | Use semantic tokens from `index.css` (`--tx`, `--tx2`, `--tx3`, `--acc`, `--owe`, `--owed`, `--glass`, `--line`, …). No hard-coded hex in components except the documented theme swatches in `SettingsPage.css`. | FRONTEND_REDESIGN |
| **Reduced motion** | Global `prefers-reduced-motion` rule in `index.css` must keep working; spinners are the only essential motion. | index.css |
| **Touch targets** | Interactive controls ≥ 44×44 px on mobile (existing convention). | Sidebar/Modal CSS |
| **Tests colocated** | Vitest + Testing Library, `vi.mock` for hooks, `renderWithProviders` from `@/test/testUtils`. Label/role changes must update the tests that query them. | existing suites |
| **Node 24** | Run gates with Node 24 (`.nvmrc`, e.g. `nvm use`). Node 25 overrides jsdom's `localStorage` and breaks 106/271 tests with `storage.setItem is not a function`. | verified 2026-12-17 |

---

## 3. Baseline

### 3.1 What already exists (don't rebuild)

- **Design system:** semantic tokens in `frontend/src/index.css` (light base + `:root[data-theme='dark']` override + `prefers-color-scheme` first-paint fallback); theme store `frontend/src/store/theme.store.ts` (`tally-theme` key) with external prepaint script `frontend/public/theme-init.js`.
- **Shared components:** `Avatar`, `BrandMark`, `Button`, `ErrorBoundary`, `GlassCard`, `Modal` (portal to `<body>`, focus trap, Escape, focus restore, CSS exit animation), `MonoAmount`, `PasswordInput`, `QueryErrorState`, `BalanceChart`, `ArchivedTripBanner`, `EventDetailsModal`, `ToastContainer`, `Sidebar` (desktop rail + mobile bottom nav + "More" sheet).
- **Pages:** auth (login/register/forgot), trips list, dashboard, expenses, balances, settle up, ledger, settings; modals for expense, loan, cash movement, member, archive, leave, refund, adjustment.
- **Tests:** Vitest suites per component/page; `frontend/src/a11y/axe.test.tsx` (axe-core, wcag2a/2aa, fails on critical/serious) for login, trips list, dashboard (+ archived banner, archive/leave/refund/adjust dialogs), expenses (+ add-expense dialog), balances, settle up, ledger.
- **Breakpoints used in CSS today:** 380, 400, 560, 820, 960 px (plus `clamp()`), per-page.
- **Gates:** `pnpm lint` (oxlint), `pnpm --filter frontend test`, `test:coverage` (thresholds 40/40/40/30 on `lib/` + `components/common/`), `build`, `check:bundle`.

### 3.2 Known limits of current automated a11y

`axe.test.tsx` runs in **jsdom**, which has no real layout or computed styles from our CSS files. Consequences:

- **Colour contrast is not meaningfully tested** (axe cannot compute it reliably in jsdom).
- Focus-visible styling, overflow/reflow, tap-target size, safe-area behaviour, and theme differences are **not tested**.
- Only the default theme's DOM is scanned; the dark theme is never exercised.

This is why a manual pass (WP1) and a real-browser axe run (WP5) are required.

### 3.3 Live-repo verification (re-checked 2026-12-17)

The packed snapshot this plan was written from was missing some files; all of the following exist in the live repo and were read on 2026-12-17:

- `frontend/src/lib/permissions.ts` (+ test)
- `frontend/src/components/trips/ArchivedTripBanner.tsx` (+ css/test)
- `frontend/src/pages/trips/modals/{ArchiveTripModal,LeaveTripModal,RefundModal,AdjustBalancesModal}.tsx`
- `frontend/src/lib/csp.test.ts`, `frontend/src/lib/shareResolution.vectors.test.ts`
- `frontend/public/theme-init.js`
- Backend: `trips/trip-summary.ts`, `events/event-payload.ts`, `config/throttling.ts`, several spec files.
- `docs/testing/` (manual test conventions) and `docs/planning/PHASE3_PRODUCT_SURFACE_PLAN.md`.

**Branch base correction:** Phase 3 (`feat/phase3-product-surface`, PR #33) is merged into **`Dev`** at `5db76a2`; `main` is behind `Dev` (`74f96f4`). Branch Phase 4 from `Dev` (`feat/phase4-frontend-finish`). Do not merge or advance `main` as part of this phase unless the maintainer asks.

---

## 4. Candidate findings (code-review backlog)

> These come from reading the source, **not from running the app**. Treat each as "verify, then fix". The WP1 audit may add more and may disprove some. Sizes: S ≤ 1 h, M ≈ 2–4 h, L > 4 h.

| ID | Finding | Evidence | Proposed fix | Size | Tier |
|---|---|---|---|---|---|
| **F-01** | **Favicon is still the Vite template** (purple lightning bolt); `public/icons.svg` is an unused template sprite (Bluesky/Discord/GitHub icons). Off-brand and dead weight. | `frontend/public/favicon.svg`, `frontend/public/icons.svg`, `index.html` | New SVG favicon from the `BrandMark` geometry (copper bar, teal bar, zero line), adapting via an embedded `prefers-color-scheme` media query; delete `icons.svg` after grepping for references; add `<meta name="theme-color">` for light and dark (media attributes). Keep within CSP (`img-src 'self' data:`). | S | Must |
| **F-02** | **Currency-blind copy** in the balance chart: "Every rupee owed is a rupee due." shows for USD/EUR/etc. trips. Unit test asserts the string. | `components/ledger/BalanceChart.tsx`, `BalanceChart.test.tsx`, `BalancesPage.test.tsx` | Currency-neutral wording (e.g. "Every amount owed is matched by an amount due."). Update tests. | S | Must |
| **F-03** | **Dead CSS for removed status.** `TripStatus.SETTLED` was removed (D4) but `.trip-status--settled` remains. Likely more orphans (`.text-gold`, `.text-green`, `.text-red`, `.mono-amount.gold`, `.glass-panel`, utility classes). | `pages/trips/TripsListPage.css`, `index.css` utilities | Grep each class across `src/`; delete only provably unused ones. | S | Must |
| **F-04** | **Toast behaviour.** Auto-dismiss after fixed 4 s, including errors; container is `role="status"` (polite) for all types; each toast is a `<button>`. Error messages can vanish before they are read; no pause on hover/focus. | `store/ui.store.ts`, `components/layout/ToastContainer.tsx` | Errors use `role="alert"` and a longer timeout (e.g. 8–10 s); pause timer on hover/focus; keep click-to-dismiss and add an explicit visible dismiss affordance if the audit finds the button-as-toast confusing. Keep the store API (`addToast({message,type})`) backward-compatible. | M | Should |
| **F-05** | **Two dialog implementations, inconsistent behaviour.** `Modal` has focus trap/Escape/restore but **no body scroll lock**; the Sidebar "More" sheet has its own trap + scroll lock. Overlay `onClick` closes even after a text-selection drag that ends on the overlay. Background content is not `inert`. | `components/common/Modal.tsx`, `components/layout/Sidebar.tsx` | Extract a shared `useDialogBehavior`/`useFocusTrap` hook (trap, Escape, scroll lock, restore); close-on-overlay only when both `mousedown` and `click` targets are the overlay; optionally set `inert` (React 19 supports it) on the app root while a modal is open. Keep Modal's public props. | M–L | Should |
| **F-06** | **Possible focus loss when one modal hands off to another.** `Modal` captures `document.activeElement` when opening; in "Event details → Refund" the active element is the Refund button *inside the closing details modal*, which unmounts ~280 ms later, so restoring focus on close targets a detached node and focus falls to `<body>`. | `Modal.tsx` + `ExpensesPage`/`TripDashboardPage` `onRefund` handlers | **Verify manually first (KB-05).** If confirmed: restore to the originating list row (store a ref/id on the parent) or fall back to `<main>`/the row's button. Add a regression test. | M | Should |
| **F-07** | **Skip link and route changes.** `#main-content` has no `tabIndex={-1}`, so the skip link may not move focus in all browsers. SPA route changes update the title but neither move focus nor announce. | `components/layout/AppShell.tsx`, `hooks/useDocumentTitle.ts` | `tabIndex={-1}` on `<main>`; on route change focus the page `<h1>` (or main) with `preventScroll` skipped on first load; test with Testing Library. | S–M | Should |
| **F-08** | **Emoji used as UI icons** (empty states 🗺️🧾🪙, `QueryErrorState` ⚠️, ErrorBoundary 😵, category `<option>`s in `AddExpenseModal` **and** `RefundModal`, and the now-unused `categoryIcon`). Renders differently per OS/font, looks off-brand, and **will make Playwright baselines unstable across machines** (Linux CI vs macOS). `QueryErrorState`/`ErrorBoundary` also use hard-coded inline styles instead of tokens/classes. | `QueryErrorState.tsx`, `ErrorBoundary.tsx`, `TripsListPage.tsx`, `ExpensesPage.tsx`, `LedgerPage.tsx`, `AddExpenseModal.tsx`, `RefundModal.tsx`, `lib/utils.ts` (`categoryIcon`) | Create a small inline-SVG icon set (`components/common/icons/*`, `aria-hidden`, `currentColor`) and a shared `StateMessage` component (icon, title, description, action) used by all empty/error states; remove dead `categoryIcon`. **Decide before WP5.** If skipped, CI must install an emoji font and baselines must be generated only in CI. | M–L | Should |
| **F-09** | **`viewport-fit=cover` missing** although CSS already uses `env(safe-area-inset-*)` (bottom nav, modals, toast). FRONTEND_REDESIGN lists this as a prerequisite for edge-to-edge mobile. | `frontend/index.html`, `AppShell.css`, `Sidebar.css`, `index.css` | Add `viewport-fit=cover`; verify top/side insets in landscape on a notched device/emulator; adjust `.app-main` padding if needed. | S | Should |
| **F-10** | **Dashboard action bar overload.** OWNER sees 6 buttons (Add member, Loan, Record payment, Adjust balances, Archive trip, Add expense); non-owner ADMIN sees Leave trip instead of Archive trip. Destructive "Archive trip" sits beside primary actions; on 360–390 px it wraps into a dense block. | `pages/trips/TripDashboardPage.tsx`, `.css` | **Design decision gate:** keep Add expense as the single primary; move secondary actions into an accessible "Trip actions" menu (or bottom sheet on mobile) and separate destructive actions. Needs a11y-correct menu pattern (`aria-haspopup`, roving focus, Escape). Mirror on Expenses page. | L | Should (decide in WP1) |
| **F-11** | **Axe coverage gaps:** Register, Forgot-password (all 3 steps), Settings, New-trip modal, Add loan / record payment / add member modals, `EventDetailsModal`, mobile More sheet, error/empty states, and the **dark theme** (not meaningful in jsdom anyway). | `a11y/axe.test.tsx` | Add scans for each (WP4); real contrast/theme coverage moves to Playwright axe (WP5). | M | Must |
| **F-12** | **Spinner-only loading states** cause layout shift (cards/charts pop in). | trips list, dashboard, balances, ledger | Optional skeletons for card/chart/list shapes using tokens; respect reduced motion. | M | Could |
| **F-13** | **Inline `style={{}}`** in `App.tsx` (`PageFallback`), `ErrorBoundary`, `QueryErrorState`, some modals/buttons. Allowed by CSP but bypasses tokens/themes and complicates consistency. Note: dynamic CSS-custom-property props (`--c`, `--w`, `animationDelay`) are intentional and should stay. | those files | Move hard-coded presentation styles to CSS classes while doing F-08. | S–M | Could |
| **F-14** | **Theme has no "System" option.** After the first toggle the choice is stored forever; users can't return to "follow OS". **Verified:** `theme-init.js`, `resolveInitialTheme()` and `initTheme()` already handle an absent stored key and track OS changes; only a preference model/clear + Settings UI is missing. | `theme.store.ts`, `SettingsPage.tsx`, `theme-init.js` | Third option "System" that removes `tally-theme` and follows the OS; update store/settings/tests (no `theme-init.js` change expected). | M | Could |
| **F-15** | Reduced-motion + `BalanceChart`: bars animate via `.balance-chart--go` width transition after an effect. Confirm bars render at final width and amounts are visible under `prefers-reduced-motion`. **Code inspection 2026-12-17:** the global reduced-motion rule zeroes transitions, and `.balance-chart--go` is set in an effect, so bars/amounts should appear at final state; still verify in browser. | `BalanceChart.css/tsx`, `index.css` | Verification only (VC-05); fix only if broken. | S | Must (verify) |

---

## 5. Work packages

Effort is focused hours. Total ≈ **45–55 h**. At the D7 pace (<5 h/week) that is a multi-month tail, so the tiers in §1.2 define stop points. Commit in small, reviewable slices on branch `feat/phase4-frontend-finish`.

### WP0 — Baseline and hygiene (≈ 2 h) · Must

**Tasks**
1. Confirm Phase 3 is on `Dev`; branch `feat/phase4-frontend-finish` from `Dev` (do not touch `main`).
2. Run and record the baseline under **Node 24** (`nvm use`): `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm --filter frontend test`, `pnpm --filter frontend test:coverage`, `pnpm --filter frontend build`, `pnpm --filter frontend check:bundle`. Record test counts and bundle numbers in the future report. Do not accept Node 25 test failures as baseline.
3. Run the app locally (backend + `pnpm --filter frontend dev`) with a seeded trip: ≥ 4 members, shared expense, loan, settlement, refund, adjustment, one archived trip, one non-zero-balance member. This seed is reused for manual QA and informs Playwright fixtures.
4. Resolve the §3.3 snapshot caveat (list missing files; read them).
5. Create `docs/testing/manual/phase-4/` following the layout used by `phase-1` and `phase-3` (check `docs/testing/README.md` for exact filenames).

**Acceptance:** baseline numbers recorded; seed procedure written down; branch exists; all gates green before any change.

---

### WP1 — Manual accessibility and visual audit (≈ 6 h) · Must · **do first**

**Deliverables** (in `docs/testing/manual/phase-4/`): `MANUAL_TEST_PLAN.md` (use Appendix A), `MANUAL_TEST_REPORT.md` (results, date, browser/OS, build/commit), `FIX_PLAN.md` (prioritised defects → feeds WP2/WP3). Match Phase 1/3 conventions: numbered cases, PASS/FAIL, evidence notes.

**Method** (maintainer performs the screen-reader, real-device and real-phone cases — KB/SR sampling, VC-07/VC-09 — after receiving the written plan; agent completes all automatable browser/axe/zoom/theme/keyboard evidence and records human cases as pending until the maintainer reports back)
- Browsers: Chrome desktop, Firefox desktop, Safari (macOS or real iOS) — Safari matters for `backdrop-filter`, `100dvh`, focus behaviour.
- Screen readers: at least VoiceOver (macOS/iOS) **or** NVDA + Firefox for the sampled flows in Appendix A.
- Tools: keyboard only, browser zoom 200 %/400 %, devtools device emulation at 360/390/768/820/1024/1440, OS reduced-motion toggle, OS light/dark toggle, `@axe-core/cli` or the axe devtools extension on the built app (real browser → contrast is checked).
- Both themes for every visual case. Use Appendix B for contrast measurements.
- Log every defect with: ID, page/route, theme, viewport, repro, severity (blocker/major/minor), related finding (F-xx).

**Decisions to make during the audit** (write them in `FIX_PLAN.md`): F-05 scope, F-06 confirmed?, F-08 icons yes/no, F-10 action-menu yes/no, F-14 yes/no.

**Acceptance:** every Appendix A case has a result; zero unlogged failures; FIX_PLAN lists each defect with an owner WP; no code changed in this WP.

---

### WP2 — Quick wins and audit fixes (≈ 8 h) · Must

Implement, in this order, each as its own commit with tests:

1. **F-01** favicon + theme-color + delete unused template asset.
2. **F-02** currency-neutral chart copy.
3. **F-03** dead CSS removal (grep-proof each class).
4. **F-07** skip-link target + route-change focus/announcement.
5. **F-09** `viewport-fit=cover` + inset verification.
6. **F-04** toast behaviour (alert role for errors, durations, pause on hover/focus).
7. **F-06** (if confirmed) focus-restore fix for chained modals.
8. All **blocker/major** defects from `FIX_PLAN.md`.

**Acceptance:** each fix has a Vitest assertion where testable (roles, tabindex, focus target, timing via fake timers, copy); lint/test/build/bundle green; WP1 cases that failed are re-run and recorded as PASS in the report (append a "re-test" section, don't overwrite history).

**Files likely touched:** `index.html`, `public/*`, `components/ledger/BalanceChart.tsx`, `pages/trips/TripsListPage.css`, `index.css`, `components/layout/AppShell.tsx`, `hooks/useDocumentTitle.ts` (or new `useRouteFocus`), `components/layout/ToastContainer.tsx`, `store/ui.store.ts`, `components/common/Modal.tsx`.

---

### WP3 — Design-system consistency (≈ 12 h) · Should

1. **Dialog unification (F-05):** shared hook used by `Modal` and the Sidebar More sheet; body scroll lock for both; safer overlay close; optional `inert` background. Keep all existing Modal/Sidebar tests passing; add tests for scroll lock and the drag-select close case.
2. **State components + icons (F-08, F-13):** `components/common/icons/` (inline SVG, `aria-hidden`, `currentColor`) and `StateMessage` (empty/error variants). Replace emoji and inline styles in `QueryErrorState`, `ErrorBoundary`, `App` `PageFallback`, empty states (trips, expenses, ledger, settle), and `categoryIcon` consumers. Category `<option>` labels become plain text (emoji inside `<option>` is not reliably styleable) — keep the category colour dots elsewhere.
3. **Dashboard/Expenses action hierarchy (F-10)** if approved in WP1: single primary, secondary actions in an accessible menu/sheet, destructive actions visually separated; keep `permissions.ts` as the only gating source; update `TripDashboardPage.test.tsx`/`ExpensesPage.test.tsx` role/visibility tests.
4. **Token sweep:** grep components/pages for hard-coded colours, sizes, radii, and shadows; replace with tokens. Confirm no component hides content or breaks at 320 px width (WCAG reflow).
5. **Loading states (F-12, Could):** skeletons only where layout shift was observed in WP1.
6. **Theme "System" option (F-14, Could).**

**Acceptance:** no emoji used as functional icons (decorative emoji, if any remain, are `aria-hidden`); empty/error/loading presentation is consistent across all pages; mobile (360/390) action areas are not cramped; bundle still under warn thresholds (±5 kB of baseline is the expected cost); all gates green.

---

### WP4 — Automated a11y coverage expansion (≈ 4 h) · Must

Extend `frontend/src/a11y/axe.test.tsx` (keep the "fail on critical/serious" rule) with scans for: Register, Forgot-password (email → answers → new password → done), Settings, New-trip modal, Add loan, Record payment, Add member, `EventDetailsModal`, Sidebar More sheet (mobile), empty states, error states, archived banner on each read page.

Add focused behaviour tests where the audit found issues: skip link target focusable, route-change focus, toast roles/timeouts, More-sheet trap/Escape/restore (already partly in `Sidebar.test.tsx`), chained-modal focus restoration (F-06).

**Acceptance:** all new scans pass with 0 critical/serious; coverage thresholds unchanged or higher; documented limitation that contrast is verified in WP5/manual.

---

### WP5 — Playwright visual regression (≈ 14 h) · Tier 1 = Must-minimal, Tier 2 = Could

#### 5.1 Principles

- **Deterministic, API-mocked.** Run against the production build served by `vite preview`; intercept `**/api/**` with `page.route` and fixed JSON fixtures. No backend or DB needed; no flakiness from data.
- **Chromium first.** Add WebKit later if iOS rendering bugs appear (it is the best proxy for Safari).
- **Baselines are per-platform** (D8): committed under `frontend/e2e/__screenshots__/{linux,darwin}` because font/anti-aliasing rasterization differs by OS. Linux matches the Ubuntu CI runner; macOS matches local development. Fonts are self-hosted (Fontsource); removing emoji (F-08) removed the other main cross-OS variance.
- **Non-blocking at first.** Visual checks must not gate deploys until they have been stable for several runs.

#### 5.2 Determinism checklist

| Concern | Technique |
|---|---|
| Auth | Seed `localStorage` key `tally-auth` with `{ state: { user, token, refreshToken, isAuthenticated: true }, version: 0 }` via `addInitScript`. |
| Theme | Seed `tally-theme` (`light`/`dark`) **and** set `colorScheme`; verify `document.documentElement.dataset.theme`. |
| Time | `page.clock.setFixedTime(new Date('2026-07-10T10:00:00Z'))` — `formatDate()` outputs "Today / 3 days ago", so fixture dates are relative to this instant. |
| Animation | `reducedMotion: 'reduce'` in context + `toHaveScreenshot({ animations: 'disabled' })`. Wait for `.balance-chart--go` before capturing chart pages. |
| Toasts / random IDs | Avoid capturing during toasts; mask if necessary. |
| Scrollbars | Hide via `--scroll-thumb` transparency or `scrollbar-width` in test CSS injected with `page.addStyleTag` (allowed — Playwright injects, CSP of preview does not apply). |
| Network | `page.route('**/api/**', handler)` with a typed fixture map keyed by method + path; fail the test on unmocked requests. |
| CSP | `vite preview` does not send our CSP header. Optionally add a small check job that serves with the same header and fails on CSP console violations. |

#### 5.3 Capture matrix

Full matrix is too large (≈ 12 views × 6 widths × 2 themes = 144+). Use tiers:

**Tier 1 (do this): 3 widths × 2 themes × core views ≈ 40–50 shots**

| Widths | Rationale |
|---|---|
| **390** | Modern phone; bottom nav + bottom-sheet modals |
| **820** | Tablet/mobile breakpoint boundary (`@media (max-width: 820px)`) |
| **1440** | Desktop rail layout |

Views (each in light + dark):
`/login`, `/register`, `/trips` (populated), `/trips/:id` dashboard (OWNER, populated), `/trips/:id/balances`, `/trips/:id/settle` (with suggestions), `/trips/:id/ledger`, `/settings`, archived trip dashboard (banner, no write controls), event-details modal, add-expense modal, mobile More sheet (390 only).

**Tier 2 (Could):** add 360, 768, 1024; empty/error/loading states; remaining modals (loan, payment, member, new trip, refund, adjust, archive, leave-blocked); forgot-password steps; expenses page; long-name stress fixture (Hirushikanth Manamperi / Alexandria Montgomery-Wellington).

#### 5.4 Real-browser accessibility in Playwright

Add `@axe-core/playwright` and run a scan (wcag2a, wcag2aa, wcag21aa; fail on critical/serious) on every Tier 1 view **in both themes**. This is what finally verifies **colour contrast** and dark-theme issues that jsdom cannot. Fix findings by adjusting tokens (never by disabling rules); any rule disabled must be documented with a reason.

#### 5.5 Suggested layout

```
frontend/
├── e2e/
│   ├── tsconfig.json              # separate; do not add to tsconfig.app.json
│   ├── playwright.config.ts       # webServer: build + preview on :4173; projects per theme/viewport
│   ├── fixtures/
│   │   ├── api.ts                 # route mocking helper, typed responses
│   │   ├── data.ts                # deterministic trips/events/balances/ledger
│   │   └── session.ts             # auth + theme seeding
│   ├── visual.spec.ts             # toHaveScreenshot matrix
│   └── a11y.spec.ts               # axe in real browser, both themes
└── package.json                   # scripts: e2e, e2e:update, e2e:a11y
```

Config highlights: `testDir: 'e2e'`, `retries: process.env.CI ? 1 : 0`, `expect.toHaveScreenshot: { maxDiffPixelRatio: 0.002 }`, `use: { reducedMotion: 'reduce', locale: 'en-GB', timezoneId: 'Asia/Colombo' }`, one project per `{theme × width}` generated programmatically. Vitest's `include` (`src/**/*.test.{ts,tsx}`) already avoids picking up `e2e/*.spec.ts`; confirm `oxlint` and `tsc -b` still pass after adding the folder.

#### 5.6 CI

CI today runs on pushes to `main` and manual dispatch (not PRs). Add `.github/workflows/visual.yml`:

- Triggers: keep CI merge-gated/on-demand per the maintainer's git preferences — `workflow_dispatch` (input `update_snapshots`) and `push` to `main` with `paths: ['frontend/**']` only if the maintainer approves; no `pull_request` trigger. (Confirm before editing workflows; feature work merges through `Dev`.)
- Steps: checkout → pnpm/Node 24 setup (match `ci.yml`) → `pnpm install --frozen-lockfile` → `pnpm --filter frontend exec playwright install --with-deps chromium` → `pnpm --filter frontend build` → `pnpm --filter frontend e2e` → upload `playwright-report` and diffs as artifacts.
- `update_snapshots: true` runs `e2e:update` and uploads the generated Linux baselines as an artifact for a human-signed commit; the workflow never commits or pushes snapshots (D8).
- Mark non-blocking (`continue-on-error: true` or not required by `deploy.yml`) until stable.
- Keep screenshot count/size in mind (Tier 1 ≈ 50 PNGs). If the repo grows too much, store baselines in Git LFS or reduce widths.

**Acceptance (Tier 1):** `pnpm --filter frontend e2e` passes locally against committed CI-generated baselines; a deliberate CSS change (e.g. alter `--owe`) produces a visible diff; real-browser axe finds 0 critical/serious on all Tier 1 views in both themes; CI workflow runs and uploads artifacts; docs updated (WP6).

---

### WP6 — Documentation and close-out (≈ 3 h) · Must

- Update `docs/planning/FRONTEND_REDESIGN.md`: move completed backlog items to done (visual regression, safe-area), keep leftover Could items listed.
- Update `docs/README.md` status line and planning index (add this plan; mark execution status).
- Update `docs/operations/RELEASE_CHECKLIST.md`: add a Phase 4 section with **local** evidence only (counts, bundle numbers, manual report link); leave live-stack items unchecked.
- Update `docs/architecture/PROJECT_CONTEXT.md` §13 and `ARCHITECTURE.md` §8/§9: add the Playwright row to the testing table, mention the shared dialog hook/`StateMessage`/icons, update the folder tree.
- Add `docs/DECISIONS.md` **D8 — Visual regression approach** (Playwright, Chromium, API-mocked, CI-generated baselines, non-blocking) and record any F-10 / F-14 decisions made.
- Update `CONTRIBUTING.md` with the new `e2e` commands and the "update snapshots only via CI workflow" rule.
- Write a short "Phase 4 completion record" at the bottom of this file (what shipped, what was deferred, evidence).

---

## 6. Definition of done

- [x] WP1 audit report complete; every Appendix A case has a recorded result; all blocker/major defects fixed and re-tested (automated/emulated 28/29 PASS, 0 FAIL/PARTIAL; maintainer SR/device cases pending).
- [x] Favicon/branding, copy, and dead-CSS fixes landed (F-01..F-03).
- [x] Skip link, route-change focus, toast behaviour, chained-modal focus verified/fixed (F-04, F-06, F-07).
- [x] Both themes pass real-browser axe with 0 critical/serious on Tier 1 views (64 view states).
- [x] Contrast pairs in Appendix B measured and recorded; failing tokens adjusted in **both** themes without breaking the owes/owed semantics.
- [x] Reduced-motion verified (no animation; chart bars and amounts visible).
- [x] Mobile widths 360/390 reviewed: no horizontal scroll, no clipped controls, modals usable with the on-screen keyboard (emulated; real-device checks pending maintainer).
- [x] Axe unit coverage extended per WP4; coverage thresholds not lowered.
- [ ] Playwright Tier 1 in repo + CI workflow (non-blocking), baselines generated in CI — repo/suite/64×2 per-platform baselines and manual-only workflow landed; Linux baselines generated and verified in the matching Playwright Ubuntu container locally, but the GitHub workflow has not been dispatched because it must exist on `main` (left untouched). See completion record.
- [x] `pnpm lint`, `pnpm --filter frontend test`, `test:coverage`, `build`, `check:bundle` green; bundle within budget (549 kB raw / 103.4 kB gzip).
- [x] Docs updated (WP6); no claims of live verification.

---

## 7. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Snapshot differences between machines/OS | Flaky visual tests | CI-only baselines; remove emoji (F-08); self-hosted fonts; fixed clock; reduced motion |
| Scope creep from "polish" | Phase never ends | Stick to tiers; every extra item needs an F-id and a tier |
| Contrast fixes shift the brand palette | Visual regressions everywhere | Adjust the smallest set of tokens (e.g. `--tx3`), re-baseline once, keep copper/teal hues recognisable |
| Dialog refactor regresses focus behaviour | A11y regressions | Keep existing Modal/Sidebar tests; add the new tests *before* refactoring |
| Action-menu redesign hides important actions | UX regression | Decision gate in WP1; keep Add expense visible; test per role in `TripDashboardPage.test.tsx` |
| Bundle growth from icons/skeletons | Budget breach | Inline SVG only; measure after each WP; fail-fast via `check:bundle` |
| Playwright adds CI time/repo size | Slower CI, bigger repo | Chromium only, Tier 1 matrix, separate workflow, non-blocking |
| Time budget (<5 h/week) | Long calendar duration | Ship in tier order; WP boundaries are safe stopping points |

---

## 8. Commands cheat-sheet

```bash
# Baseline / per-slice gates
pnpm install --frozen-lockfile
pnpm lint
pnpm --filter frontend test
pnpm --filter frontend test:coverage
pnpm --filter frontend build
pnpm --filter frontend check:bundle

# Local dev
pnpm --filter backend dev            # API on :3000
pnpm --filter frontend dev           # SPA on :5173 (proxies /api)

# Playwright (after WP5)
pnpm --filter frontend exec playwright install --with-deps chromium
pnpm --filter frontend e2e           # visual + real-browser axe
pnpm --filter frontend e2e:update    # regenerate baselines (prefer the CI workflow)
```

---

## 9. Sequencing note (read before starting)

`FEATURE_READINESS_PLAN.md` recommends **Phase 5 launch readiness before the Playwright part of Phase 4**, and the manual accessibility pass first. Because Tally targets public users (D7), keep these Phase 5 items from being starved: Neon backup/restore drill, README/demo/screenshots, cold-start messaging, release notes.

Recommended path under limited time:

1. WP0 → WP1 → WP2 → WP4 (accessibility is a public-launch concern).
2. Do the Phase 5 essentials.
3. WP3 and WP5 (Tier 1), then WP5 Tier 2 / Could items as time allows.

If the maintainer wants to proceed with Phase 4 in full now, that is fine — just keep Phase 5 on the calendar.

---

## 10. Agent working agreements

- Run every gate under **Node 24** (`nvm use`; `.nvmrc`). Do not merge or advance `main` during this phase.
- One finding or WP slice per commit; message style: `feat(frontend): …` / `fix(frontend): …` / `test(frontend): …` / `docs: …`. Commits stay SSH-signed and carry no tool attribution.
- Before editing a component, read its test file; after editing, run that test file, then the full frontend suite.
- Prefer small, token-driven CSS changes. Never add `<style>` elements, inline `<script>`, remote assets, or new runtime dependencies without a documented reason and a budget check.
- Don't change aria-labels or visible strings casually: many tests query them. If you change one, update every test that references it (`grep -R "<old string>" frontend/src`).
- Never touch `backend/`, `docs/accounting/ACCOUNTING.md`, or Prisma files in this phase.
- When uncertain whether a finding is real, reproduce it in the browser and record the result in the manual report before changing code.
- Record evidence honestly: local runs are "local"; do not tick live-deployment checklist items.

---

## Appendix A — Manual test case catalogue (for `MANUAL_TEST_PLAN.md`)

Run each visual case in **Paper & Copper** and **Night Teal**. Record browser/OS/viewport per result.

### A.1 Keyboard

| ID | Case | Expected |
|---|---|---|
| KB-01 | Load `/trips`, press Tab once | "Skip to content" appears; Enter moves focus to main content (F-07) |
| KB-02 | Tab through sidebar/bottom nav, both themes | Logical order; focus ring visible (2 px teal) on every control |
| KB-03 | Open **Add expense** with Enter | Focus enters dialog; Tab/Shift+Tab wrap inside; Escape closes; focus returns to the trigger |
| KB-04 | Repeat KB-03 for Loan, Record payment, Add member, New trip, Adjust balances, Archive, Leave | Same behaviour for each |
| KB-05 | Event details → **Refund** → close refund dialog | Focus lands somewhere sensible (originating row), not `<body>` (F-06) |
| KB-06 | Mobile width: open **More** sheet | Focus on Close; trap; Escape closes and restores focus to More; body scroll locked |
| KB-07 | Split-method tabs, payer toggles, participant chips, ledger member chips | Operable with Space/Enter; `aria-pressed` state announced |
| KB-08 | Submit invalid forms (login, register, add expense, adjust) | Errors visible and announced (`role="alert"`); focus moves to first invalid field |
| KB-09 | Password show/hide button | Reachable, named, state announced |
| KB-10 | Trigger a success and an error toast | Announced; error remains long enough to read; pausable (F-04) |
| KB-11 | Navigate between routes with keyboard | Focus/announcement reflects the new page (F-07) |
| KB-12 | Overlay interactions: press inside a text field, drag-select, release on the overlay | Dialog does not close unexpectedly (F-05) |

### A.2 Screen reader (VoiceOver or NVDA; sample flows)

| ID | Case | Expected |
|---|---|---|
| SR-01 | Dashboard figures and Balance chart | Each member read as "X is owed Rs N / owes Rs N / is square"; decorative bars/amounts not duplicated |
| SR-02 | Open each dialog | Role and accessible name announced; background not reachable (or announced as inert) |
| SR-03 | Expenses list | Each row announces "View details for …"; type/category/date readable |
| SR-04 | Archived trip | Read-only banner announced; write controls absent |
| SR-05 | Settle up cards | "X pays Y" region name; amount and action clear |

### A.3 Visual, responsive, and preference checks

| ID | Case | Expected |
|---|---|---|
| VC-01 | Measure contrast pairs (Appendix B) with real values | ≥ 4.5:1 body text, ≥ 3:1 large text/UI components, both themes |
| VC-02 | Browser zoom 200 % and 400 % (≈ 320 CSS px) | No loss of content/function; no horizontal page scroll |
| VC-03 | Text spacing override (WCAG 1.4.12 bookmarklet) | No clipping/overlap |
| VC-04 | Widths 360 / 390 / 768 / 820 / 1024 / 1440 on all pages | No overflow; action bars readable; cards align; modal bottom-sheet under 560 px |
| VC-05 | OS **Reduce motion** on | No entrance/exit animation; chart bars and amounts visible |
| VC-06 | First visit with OS dark vs light, cleared storage | Correct theme with no flash (`theme-init.js`); explicit choice persists |
| VC-07 | Touch targets on a real phone | All controls ≥ 44 px; no accidental taps in the bottom nav |
| VC-08 | Landscape phone | Modals scroll internally; bottom nav/toast respect safe areas (F-09) |
| VC-09 | iOS Safari real device | Glass blur, `100dvh`, keyboard overlay in modals, safe-area insets |
| VC-10 | Long names (≥ 30 chars) in trips, members, settle cards, chart | Wrap or truncate gracefully without breaking layout |
| VC-11 | Branding check | Favicon, tab title, theme-color bar match Paper & Copper / Night Teal (F-01) |
| VC-12 | Windows forced-colors (quick look, optional) | Controls still distinguishable |

---

## Appendix B — Contrast pairs to measure

Measure with real computed colours (browser devtools or a contrast tool); blend translucent colours against the actual backdrop.

| Foreground | Background(s) | Themes | Notes |
|---|---|---|---|
| `--tx`, `--tx2`, `--tx3` | `--bg`, `--panel`, `--glass` over gradient, `--acc-dim` | both | `--tx3` was already darkened for light mode; dark `--tx3` is translucent — verify |
| `--owe` text | `--bg`, `--panel`, `--glass`, `--owe-dim` | both | Used for negative amounts, error text |
| `--owed` text | `--bg`, `--panel`, `--glass`, `--owed-dim` | both | Positive amounts, success text |
| `--on` | `--acc`, `--acc-hover` | both | Primary buttons, selected chips |
| `--acc` text/links | `--bg`, `--panel` | both | `.auth-link`, `.sidebar-trip-chip.new-trip` |
| `--tx3` placeholder text | `--field-bg` | both | Inputs |
| Toast text `--bg` on `--tx` | toast surface | both | Inverted toast |
| Focus ring `--owed` | `--bg`, `--panel` | both | ≥ 3:1 non-text contrast |
| Category colours (`--cat-*`) | `--panel` | both | Decorative dots/segments; must not be the only carrier of meaning (legend text exists) |
| Chart bars `--owe`/`--owed` | `--panel`/`--glass` | both | ≥ 3:1 graphical contrast |

Fix policy: change the minimum number of tokens; keep hue families; re-run the full axe + visual baselines after each change.

---

## Appendix C — Effort summary

| WP | Hours | Tier |
|---|---|---|
| WP0 Baseline | 2 | Must |
| WP1 Manual audit | 6 | Must |
| WP2 Quick wins + fixes | 8 | Must |
| WP3 Design-system consistency | 12 | Should |
| WP4 Axe coverage | 4 | Must |
| WP5 Playwright (Tier 1 ≈ 10 h, Tier 2 ≈ 4 h) | 14 | Tier 1 minimal / Tier 2 Could |
| WP6 Docs | 3 | Must |
| **Total** | **≈ 49 h** | |

## Completion record (2026-12-17)

Executed on `feat/phase4-frontend-finish` from `Dev` at `5db76a2`; latest
verified code HEAD `eac917f` (plus this docs close-out commit). Not merged to
`Dev` or `main`; no live/deployed verification was performed.

### What shipped

- **WP0 — Baseline and hygiene:** baseline recorded under Node 24 (41 files /
  271 tests; 94.82/91.45/95.38/96.38 coverage; 534 kB raw / 103.4 kB gzip);
  manual-test artifacts created in `docs/testing/manual/phase-4/`; seed trips
  and accounts documented in the manual plan/report.
- **WP1 — Manual accessibility and visual audit:** automated Playwright
  Chromium/axe audit plus manual plan covering 29 Appendix A cases. Initial
  audit found KB-01/05/10/11/12 failures, VC-01 contrast defect F-16, VC-11
  branding failure, and confirmed F-01/F-04/F-05/F-06/F-07; F-15 reduced motion
  PASS. Logged in
  [MANUAL_TEST_REPORT.md](../testing/manual/phase-4/MANUAL_TEST_REPORT.md) and
  [FIX_PLAN.md](../testing/manual/phase-4/FIX_PLAN.md).
- **WP2 — Quick wins and audit fixes:** F-01 branded favicon + synced
  `theme-color` + removed `icons.svg`; F-02 currency-neutral chart copy; F-03
  dead CSS removal; F-04 alert toast role/8 s error duration/pause on
  hover/focus + explicit dismiss; F-05 minimal drag-safe overlay close + body
  scroll lock; F-06 chained-modal focus restore; F-07 focusable skip target +
  route-change focus/heading; F-09 `viewport-fit=cover` + safe-area insets;
  F-16 opaque avatar background token.
- **Post-audit fixes:** fresh full execution found and fixed N-01 (initial
  Shift+Tab modal escape), N-02 (focus loss after failed async submit), N-03
  (dark event-details amount contrast → 7.25:1), N-04 (expense row accessible
  description), N-05 (unique settle action names), N-06 (auth inline link
  44 px targets), N-08 (`theme-color` follows app theme), SR-02 (background
  `inert`/hidden from AX while dialogs open). N-07 (844×390 landscape desktop
  rail) accepted as observation pending real-device review. Final automated
  plan run: **28/29 PASS, 0 FAIL, 0 PARTIAL**, 86 axe scans 0 violations.
- **WP3 — Design-system consistency:** shared `useDialog` hook used by `Modal`
  and the Sidebar More sheet (`d6115b4`); inline SVG icon set + `StateMessage`
  replacing functional emoji and dead `categoryIcon`, category option labels
  plain text (`5f1805e`); accessible **More actions** `ActionMenu` with Add
  expense as sole primary, separated Archive/Leave danger items on the
  dashboard, and the available secondary actions on expenses (`4b9a228`);
  token sweep + `Skeleton`/`LoadingState` skeletons
  (`14eb95b`, heading width `3f1dde8`); `System` theme option (`cca7ba7`).
- **WP4 — Automated a11y coverage expansion:** expanded jsdom axe suite to 37
  axe cases/scans (+ focused behaviour tests) covering register,
  forgot-password steps, settings (incl. System), new-trip/loan/record-payment/
  add-member/event-details dialogs, action menus, More sheet, empty/error
  states, and archived banners (`7206701`).
- **WP5 — Playwright Tier 1 visual regression + real-browser axe:** added
  `@playwright/test@1.66.0` and `@axe-core/playwright@4.14.1`, scripts `e2e`,
  `e2e:update`, `e2e:a11y`; deterministic API-mocked fixtures, fixed clock,
  auth/theme seeding, 390/820/1440 × light/dark projects; 64 captured view
  states (9 pages, 2 modals, mobile More sheet); real-browser axe on the same
  64 states with WCAG 2.0/2.1/2.2 A/AA tags, 0 critical/serious, no disabled
  rules. Fixed real-axe findings in `77e3024` (`label-content-name-mismatch` on
  avatars/trip rows/balance cards accessible names; dark More-sheet active-trip
  meta contrast). Committed 64 Linux + 64 macOS baselines (~18 MB) under
  `frontend/e2e/__screenshots__/{linux,darwin}` and added manual-only
  `.github/workflows/visual.yml` (`workflow_dispatch`, `update_snapshots`,
  `contents: read`, uploads artifacts, never commits). Recorded as
  [D8](../../DECISIONS.md).
- **WP6 — Documentation close-out:** updated
  [FRONTEND_REDESIGN.md](FRONTEND_REDESIGN.md),
  [docs/README.md](../../README.md), [PROJECT_CONTEXT.md](../../architecture/PROJECT_CONTEXT.md),
  [ARCHITECTURE.md](../../architecture/ARCHITECTURE.md),
  [DECISIONS.md](../../DECISIONS.md) (D8 + Phase 4 notes),
  [RELEASE_CHECKLIST.md](../../operations/RELEASE_CHECKLIST.md), [CONTRIBUTING.md](../../../CONTRIBUTING.md),
  and the Phase 4 manual-test README/FIX_PLAN/report.

### Local evidence (2026-12-17, Node 24)

- `pnpm lint` — pass.
- `pnpm --filter frontend test` — **53 files / 391 tests** pass.
- `pnpm --filter frontend test:coverage` — **94.19% statements / 89.82%
  branches / 97.16% functions / 96.6% lines** (thresholds 40/40/40/30).
- `pnpm --filter frontend build` — pass.
- `pnpm --filter frontend check:bundle` — pass, **549 kB raw / 103.4 kB gzip**
  (warn 550 kB/130 kB gzip; fail 700 kB/160 kB gzip).
- `pnpm install --frozen-lockfile` — pass.
- `pnpm --filter frontend e2e` — **128 passed, 16 skipped** on macOS against
  `darwin/` baselines, and **128 passed, 16 skipped** inside
  `mcr.microsoft.com/playwright:v1.66.0-noble` against `linux/` baselines.
- Real-browser axe — 64 Tier 1 view states, 0 critical/serious in both themes.
- Automated manual-plan execution — 28/29 PASS (0 FAIL, 0 PARTIAL); 86
  real-browser axe scans 0 violations. Maintainer human/device cases pending.

### Deferred / not performed

- **Maintainer manual cases:** SR-01–SR-05 real screen reader, VC-07 real
  phone, VC-08/F-09 real notched landscape device, VC-09 real iOS Safari,
  optional VC-12 Windows forced-colors; N-07 real-device confirmation.
- **GitHub workflow dispatch:** `.github/workflows/visual.yml` was committed
  but could not be dispatched because GitHub requires the workflow to exist on
  the default branch (`main`) and `main` was intentionally untouched. Linux
  baselines were generated and verified locally in the matching Playwright
  Ubuntu container; confirm workflow run/artifact upload after merge.
- **WP5 Tier 2 (Could):** extra widths 360/768/1024, empty/error/loading states,
  remaining modals, forgot-password steps, expenses page, long-name fixture.
  `ExpensesPage` keeps the older `aria-label="View details for …"` pattern and
  should be checked if added to `wcag21a` real-browser scans.
- **Optional trip-list spend/count summary endpoint:** dashboard summary
  endpoint landed in Phase 3; trip-card spend/count summaries remain deferred.
- **Minor logged observations:** password toggle exposes state via changing
  name only (no `aria-pressed`); light `--tx3` on blended `--acc-dim` measured
  4.43:1 but was not observed on a failing rendered element in axe.
- **Post-close-out walkthrough findings (N-09/N-10):** discovered on
  2026-12-17 and logged in
  [FIX_PLAN.md](../testing/manual/phase-4/FIX_PLAN.md) — N-09 Add expense modal
  kept stale member/draft state across opens (new member could be omitted from
  the split; cancelled/submitted drafts persisted on reopen), fixed in
  `b9d04ee` (reset on open, participant sync with current members,
  removed-member pruning, regression tests); N-10 `1 people` singular copy in
  event details, fixed in `a98cf09` (`splitLabel()` + 3 tests). Both fixed +
  re-tested locally on this branch 2026-12-17: full frontend suite 397 tests
  pass, lint and `tsc -b` clean; no live-stack re-run.
- **Not separately recorded:** deliberate CSS-change diff mutation check;
  live/deployed verification (Neon/Render/Vercel).

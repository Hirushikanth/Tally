# Manual Test Report — Tally Phase 4 (Frontend Finish)

**Plan:** [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md)
**Build under test:** `feat/phase4-frontend-finish` (branched from `Dev` at
`5db76a2`); initial baseline commit before code changes.
**Date started:** 2026-12-17.
**Date executed (automated audit):** 2026-12-17.
**Tester:** agent (automated browser/axe/keyboard/responsive evidence) and
maintainer (screen-reader, real iOS, real-phone cases — pending).
**Verdict (automated portion):** FAIL — 5 failing keyboard cases (KB-01,
KB-05, KB-10, KB-11, KB-12), 1 failing contrast check (VC-01) and 1 failing
branding check (VC-11), plus known F-01/F-04/F-05/F-06/F-07 findings confirmed.
Fixes tracked in [FIX_PLAN.md](FIX_PLAN.md).

## Environment

| Item | Value |
|---|---|
| OS | macOS (darwin) |
| Node | v24.22.1 (`.nvmrc` 24) |
| Browser | Playwright Chromium (headless) for automated audit; real-browser checks in Chrome-family pending maintainer |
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
- Extra audit fixture `Phase 4 Long Names` id
  `cmxqt5yz5002kcz6181c71jhf` (long user/trip names; used for VC-10) and
  account `empty.tester@example.com` (no trips; used for the empty-trips state).
- Empty Lab id `cmxqss0zs000fcz61hsrw3xyv` (from Phase 3 fixture; used for
  empty-state axe scans).

## Results

### C.1 Keyboard

| ID | Result | Evidence / notes |
|---|---|---|
| KB-01 | **FAIL** | First Tab focuses `.skip-link` (visible at top 12 px, outline solid 2px teal). Enter moves focus to `<body>`, not `#main-content` — `main` has no `tabindex` (F-07). |
| KB-02 | PASS | Tab order logical (skip link → Trips → trip chips → controls). Focus ring computed `outline: solid 2px rgb(46, 111, 115)` (`--owed`) on every focused control; tokens switch in dark theme. |
| KB-03 | PASS | Add expense: dialog panel receives focus; 30 forward Tabs stay inside; Escape closes and restores focus to the Add expense trigger. |
| KB-04 | PASS | Loan, Record payment, Add member, Adjust balances, Archive trip, New trip and Leave trip (MEMBER Bob on seed): focus enters panel, Tab stays trapped, Escape closes and focus returns to the trigger. |
| KB-05 | **FAIL** | Event details → Refund → Escape: `document.activeElement` becomes `<body>` after the details modal unmounts (F-06 confirmed). Focus after opening refund was on the dialog panel; closing it leaves focus nowhere meaningful. |
| KB-06 | PASS | Mobile 390 More sheet: focus moves to Close menu; 30 Tabs trapped; body `overflow: hidden`; Escape closes and restores focus to More. |
| KB-07 | PASS | Split-method tab toggles `aria-pressed` false→true with Space; participant chip toggles true→false with Space; both are native buttons. |
| KB-08 | PASS | Empty login/register/add-expense submits show `role="alert"` errors and react-hook-form focuses the first invalid input (`login-email`, `reg-name`, `exp-amount`). |
| KB-09 | PASS (minor note) | Password toggle is reachable, toggles type password→text, accessible name changes Show password → Hide password. It has no `aria-pressed`; name change is the state signal (minor improvement logged). |
| KB-10 | **FAIL** | Error toast renders in a `role="status"` `aria-live="polite"` container as a `<button>`, no `role="alert"`; it vanishes at ~4 s despite hover (F-04). |
| KB-11 | **FAIL** | Keyboard navigation from a sidebar trip chip updates title and `<h1>`, but focus stays on the sidebar button — no focus move or announcement (F-07). |
| KB-12 | **FAIL** | Drag-select starting in the Description input and releasing on the overlay closes the dialog (`dialog_still_open: false`); `Modal` also leaves body scroll unlocked (`overflow: hidden auto`) (F-05). |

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
| VC-01 | **FAIL** | Real-browser axe (wcag2a/2aa/21a/21aa/22aa, light+dark) found `color-contrast` serious on the active Ledger member chip avatar (light 2.64:1, dark 3.96:1) and selected Add-expense participant chips (same ratios) — F-16. All other measured Appendix B pairs pass (lowest: light `--tx3` on blended `--acc-dim` 4.43:1, not observed as a failing rendered pair; `--owed`/`--owe` etc ≥ 4.5:1). |
| VC-02 | PASS | 320/360 CSS px equivalents (400 %/200 % at 1440/720 px) across all pages/themes: no document or element overflow. |
| VC-03 | PASS | WCAG 1.4.12 text-spacing override on trips/dashboard/balances/ledger/settings: no horizontal scroll or clipped controls. |
| VC-04 | PASS | Widths 320/360/390/768/820/1024/1440 × both themes on trips, dashboard, expenses, balances, settle, ledger, settings, archived dashboard: 0 overflow issues. Modal bottom sheet at 390 (radius top-only, flush bottom) and centered at 820. |
| VC-05 | PASS | `reduced-motion: reduce`: chart bars render at final widths (transition 1e-05s), amounts opacity 1, route animation 1e-05s; chart info is also in an sr-only list. (F-15 verified only.) |
| VC-06 | PASS | Cleared storage with OS light → `data-theme=light`, background #fcf6ee; OS dark → `dark`, #0a0f14; explicit dark persists across reload. Prepaint script sets the attribute before first paint (source inspection). |
| VC-07 | pending (maintainer) | real phone |
| VC-08 | pending (partial) | Desktop/responsive layout has no horizontal overflow; `viewport-fit=cover` is missing (F-09) so notched-landscape safe area needs the F-09 fix + device check. |
| VC-09 | pending (maintainer) | real iOS Safari |
| VC-10 | PASS | Long-name fixture (Alexandria Montgomery-Wellington etc.) at 360/390/768/820/1024/1440 both themes on dashboard/balances/settle/ledger/expenses: 0 overflow/clipping issues. |
| VC-11 | **FAIL** | Favicon is the purple Vite template SVG (`#863bff`); `theme-color` meta absent; title correct (F-01). |
| VC-12 | PASS (quick look) | Forced-colors emulation: 13/14 visible controls remain rendered; optional check only. |

## Real-browser axe coverage (WCAG 2.1/2.2 A/AA)

Executed with Playwright Chromium + `axe-core` in both themes.

- **Read pages:** trips, dashboard, expenses, balances, settle, ledger, settings,
  archived dashboard, Empty Lab dashboard/expenses/ledger/settle, empty trips
  page, trip error state — 0 critical/serious violations except ledger avatar
  contrast (F-16).
- **Auth pages:** login, register, forgot-password email/answers/new-password
  — 0 violations both themes.
- **Dialogs:** New trip, Add expense (contrast F-16), Loan, Record payment,
  Add member, Adjust balances, Archive trip, Event details, Refund, mobile More
  sheet — 0 violations except Add-expense selected-chip avatars (F-16).

### Defect summary

| ID | Severity | Case(s) | Summary |
|---|---|---|---|
| F-16 | major | VC-01 | Avatar initials fail text contrast when inside selected/active copper chips (Light 2.64:1, Dark 3.96:1) |
| F-01 | major | VC-11 | Template favicon, no `theme-color` meta |
| F-04 | major | KB-10 | Error toast is polite status, fixed 4 s, no pause on hover/focus |
| F-05 | major | KB-12 | Overlay closes after drag-select; Modal lacks body scroll lock |
| F-06 | major | KB-05 | Chained modal close sends focus to `<body>` |
| F-07 | major | KB-01, KB-11 | Skip link target not focusable; route changes leave focus on old control |

Remaining candidate findings (F-02, F-03, F-08, F-09, F-10, F-11, F-12, F-13,
F-14) were source-confirmed as recorded above; F-15 verified PASS.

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
- **F-15** reduced-motion CSS zeroes transitions; confirmed in browser (VC-05
  PASS) — verification only.
- **F-16 (new from audit)** `.avatar` uses translucent `--g1`; inside selected
  `--acc` chips the blended background drops text contrast below AA in both
  themes (Ledger member chips, Add-expense participant/payer chips).

## Re-test log

### 2026-12-17 — WP2 fixes (branch `feat/phase4-frontend-finish`, code `41bbbcc`)

Re-ran the failing automated cases in Playwright Chromium + axe-core, plus the
full gates under Node 24: `pnpm lint` pass; frontend **46 files / 289 tests**
pass; coverage **94.8% stmts / 90.7% branch / 95.77% funcs / 96.86% lines**
(thresholds: statements 40, functions 40, lines 40, branches 30);
build pass; bundle **536 kB raw / 103.4 kB gzip** (within budget).

| ID | Re-test result | Evidence |
|---|---|---|
| KB-01 | **PASS** | On `/trips` first Tab focuses `.skip-link`, visible at `top: 12px` after transition; Enter moves focus to `main#main-content` (`tabindex="-1"`). |
| KB-05 | **PASS** | Event details → Refund → Escape: focus returns to the originating `View details for Phase 4 hotel` row button (connected), not `<body>`, in both themes; covered by `ExpensesPage.test.tsx` and `Modal.test.tsx`. |
| KB-10 | **PASS** | Error toast is a `role="alert"` div (container has no live role); hovered error toast remains after 4.5 s (paused) and resumes; explicit `Dismiss notification: …` button removes it; timers 4 s success/info, 8 s error covered by `ui.store.test.ts` and `ToastContainer.test.tsx`. |
| KB-11 | **PASS** | Navigating from a sidebar trip chip moves focus to the new `<main id="main-content">` landmark (or the page `<h1>` when rendered); title and heading update; covered by `AppShell.test.tsx`. |
| KB-12 | **PASS** | Drag-select starting in the Description input and releasing on the overlay leaves the dialog open (`dialog count 1`); normal overlay click closes; body computed overflow is `hidden` while open and scroll is restored on close; covered by `Modal.test.tsx`. |
| VC-01 | **PASS** | Full real-browser axe re-run (14 read/auth views + 11 dialog/sheet states, light + dark) — **0 violations**: previously failing Ledger member-chip and Add-expense selected-chip avatars now pass after the opaque `--avatar-bg` token (`2.64:1`/`3.96:1` failures gone). |
| VC-11 | **PASS** | `/favicon.svg` now serves the BrandMark copper/teal/zero geometry with dark-media colours; `theme-color` light `#fcf6ee` and dark `#0a0f14` meta entries present. |

Additional verification: `viewport-fit=cover` now present on the viewport meta
and safe-area insets applied to `.app-main` (top/left/right/bottom) and the
mobile bottom nav (left/right/bottom). F-09 device/landscape check remains
pending a notched-device review (maintainer).

### 2026-12-17 — fresh full execution and post-audit fixes (HEAD `617f544`)

A fresh execution of all 29 plan cases (Playwright Chromium + axe-core, both
themes) found 3 failing cases and several new defects: KB-03/KB-04 (initial
Shift+Tab escaped every modal and Escape then failed — N-01), VC-01 (dark
Loan/Settlement event-details amount 4.36:1 — N-03), SR-02 partial (background
not inert), SR-03 partial (expense row metadata missing — N-04), plus N-02
(focus lost after failed async submit), N-05 (identical settle button names),
N-06 (auth links under 44px), N-08 (`theme-color` followed OS media), and N-07
(844×390 landscape shows desktop rail — accepted observation, no change).

All actionable findings were fixed in signed commits (`07be6b3`, `d8f9f6f`,
`d465d03`, `72a3463`, `603b8ab`, `2d38250`, `43c7644`, `617f544`) and the full
plan was re-run sequentially with API pacing (backend throttle is 100 req/min).

| ID | Re-test result | Evidence |
|---|---|---|
| KB-01–KB-12 | **PASS** | All 12 keyboard cases pass in both themes. KB-03/KB-04: all 8 dialogs — immediate Shift+Tab wraps inside, immediate Escape closes/restores trigger, forward Tab trap + boundary wraps intact. KB-10/N-02: failed Add member submit keeps focus on the dialog panel, error toast `role=alert` exposed, Tab/Shift+Tab contained, Escape closes/restores. |
| SR-01–SR-05 | **PASS** (automated AX) | SR-01 dashboard figures/chart list clean, 17 decorative nodes hidden. SR-02: `.app-shell`/`.skip-link` inert while all 9 dialogs + More sheet open; background nodes absent from CDP AX tree; toasts stay exposed; close/handoff/unmount restores cleanly. SR-03: expense rows keep `View details for …` names and gain descriptions with type/category/creator/date/amount (unique ids). SR-04 archived banner + 0 write controls. SR-05 regions unchanged; buttons now `Record payment from <payer> to <payee> (<amount>)`, unique. Real screen-reader speech still pending maintainer. |
| VC-01 | **PASS** | 86 real-browser axe scans (43/theme: auth/read views, dialogs, sheets) — **0 violations**. Dark event-details amount uses `--acc-text` `#e8a067` on `#17252b` = **7.25:1** (was 4.36:1); light unchanged `#a14e22`. |
| VC-02–VC-06, VC-10, VC-11, VC-12 | **PASS** | Zero overflow/clipping across zoom 200/400%, text spacing, 360–1440 widths, 72 long-name checks; reduced motion, theme init/persistence, branding pass. VC-11: single media-less `theme-color` meta synced to resolved theme (`#0a0f14` with OS light + stored dark, `#fcf6ee` with OS dark + stored light; updates on toggle; 0 CSP errors). |
| VC-07 | **PASS (emulated)** | 390×844 coarse-pointer audit: auth links now ≥44px (login Forgot 117.1×44, Create account 123.8×44, register Sign in 50.7×44, Back to sign in 100.3×44); authenticated pages 0 undersized; no 320px overflow. Real phone pending maintainer. |
| VC-08 | **PASS (emulated)** | Safe-area CSS on `.app-main`, `.bottom-nav`, `.more-sheet`, `.modal`, `.toast-container`; 844×390 no horizontal overflow with modal internal scroll (N-07 desktop rail accepted); 667×375 and 740×390 use bottom nav with internal scrolling modals/sheet. Real notched device pending maintainer. |
| VC-09 | **PENDING-MAINTAINER** | WebKit unavailable locally; real iOS Safari check pending. |
| N-07 | **Accepted observation** | 844×390 landscape shows desktop rail; no overflow, modals scroll internally; left as-is pending real-device review. |

**Final gates (Node 24):** `pnpm lint` pass; frontend **48 files / 311 tests**
pass; coverage **94.61% stmts / 90.9% branches / 96.55% funcs / 96.78% lines**;
build pass; bundle **539 kB raw / 103.4 kB gzip** initial load.

**Overall automated verdict: PASS** — 28/29 cases pass (automated/emulated),
0 FAIL, 0 PARTIAL; VC-09 pending maintainer. Also pending maintainer: real
screen-reader run for SR-01–SR-05, real phone for VC-07, real notched
landscape device for VC-08, and optional real Windows forced-colors for VC-12.

### 2026-12-17 — WP3/WP4/WP5 close-out verification (HEAD `eac917f`)

Local verification after the WP3 design-system consistency work, WP4 expanded
axe coverage, and WP5 Tier 1 Playwright suite/baselines (docs-only WP6 commit
followed; dev servers stopped):

- **Gates (Node 24):** `pnpm lint` pass; frontend **53 files / 391 tests**;
  coverage **94.19% statements / 89.82% branches / 97.16% functions / 96.6%
  lines** (thresholds 40/40/40/30); `pnpm --filter frontend build` pass;
  `check:bundle` pass — **549 kB raw / 103.4 kB gzip** (warn 550/130, fail
  700/160). `pnpm install --frozen-lockfile` pass.
- **WP4 jsdom axe:** expanded to 37 axe cases/scans covering register,
  forgot-password steps, settings (light/dark/System), new-trip, loan, record
  payment, add-member, event-details, mobile More sheet, empty/error states,
  archived banners, and action menus; 0 critical/serious.
- **WP5 Tier 1 real-browser axe:** **64 view states** (9 pages × 3 widths ×
  2 themes, 2 modals × 2 widths × 2 themes, mobile More sheet × 2 themes)
  scanned with `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`,
  `wcag21aa`, `wcag22aa`, no disabled rules) — **0 critical/serious** in both
  themes. The initial run found `label-content-name-mismatch` (avatar/trip
  rows/balance cards) and dark More-sheet active-trip meta contrast; fixed in
  `77e3024`.
- **WP5 Playwright:** `pnpm --filter frontend e2e` — **128 passed, 16 skipped**
  on macOS against committed `darwin/` baselines, and **128 passed, 16 skipped**
  inside `mcr.microsoft.com/playwright:v1.66.0-noble` against committed
  `linux/` baselines. 64 baselines per platform (~18 MB total, 128 PNGs).
  `.github/workflows/visual.yml` is manual-only `workflow_dispatch` and has not
  been dispatched on GitHub (GitHub requires the workflow on the default branch
  `main`, which was not touched); Linux baselines were generated and verified
  in the matching Ubuntu container locally.
- **Still pending (maintainer):** SR-01–SR-05 real screen reader, VC-07 real
  phone, VC-08/F-09 real notched landscape device, VC-09 real iOS Safari,
  optional VC-12 Windows forced-colors; N-07 landscape desktop rail pending
  real-device review. No live/deployed verification was performed.

### 2026-12-17 — self-directed real-user walkthrough (post-close-out; N-09/N-10 since fixed)

Exercised the live local stack (real backend + local `tally_dev`; Node 24;
Chromium) as a realistic human user: a fresh throwaway account (`Nimal QA`)
with a new trip (`Kandy Weekend QA`) for write journeys, plus Alice's seeded
`Phase 4 Audit`/`Phase 4 Archived` trips for read/keyboard/mobile checks.
Throwaway user/trips were deleted afterwards and the seeded fixtures were left
intact; no repository code was changed. This was not a substitute for the
maintainer's real screen-reader/iOS/notched-device cases.

**Walkthrough findings (logged open at the time; both since fixed + re-tested on this branch):**

- **N-09 (major) — Add expense modal keeps stale state across opens.**
  - *Repro A (wrong split):* On a fresh trip dashboard, add a member via
    **More actions → Add member**, then open **Add expense** without reloading.
    “Split among” showed only the original member; the new member was visible
    but unselected. Submitting saved the event with `participantIds` containing
    only the creator (a 1-person split) and produced balances reflecting that.
  - *Repro B (stale draft):* Open Add expense, enter amount `123.45`, notes
    “Draft test”, choose **Percent**, click **Cancel**, then reopen — all values
    were still present. After a successful Rs 250.50 “Coffee” expense, reopening
    showed amount, notes, category, payer amount, and split still filled in.
  - *Cause/location:* `frontend/src/pages/trips/modals/AddExpenseModal.tsx`
    initializes `participants` and `useForm`/payer state once at mount and never
    resets/syncs on open or after close/submit.
  - *Fix (2026-12-17, `b9d04ee`):* resets form/draft and participants on each
    open, syncs participants to current members, and prunes removed members in
    split building; regression tests added in `AddExpenseModal.test.tsx`
    (3 → 6 tests: new-member selection + submit payload, cancel and submit
    clear the draft). Re-tested locally: full frontend suite 397 tests pass,
    lint and `tsc -b` clean; no live-stack re-run.
- **N-10 (minor) — Singular copy in event details:** a one-participant equal
  split displays “Split equally — Rs 4,000 each · 1 people”
  (`frontend/src/lib/eventBreakdown.ts` `splitLabel()`). Should read “1 person”.
  - *Fix (2026-12-17, `a98cf09`):* `splitLabel()` now uses singular copy for
    one person; `eventBreakdown.test.ts` added (3 cases). Re-tested locally:
    full frontend suite 397 tests pass, lint and `tsc -b` clean; no live-stack
    re-run.

**Verified working during the walkthrough:**

- Fresh register → login → empty trips state → create trip (goes to new
  dashboard) → add member → add expense (with participant selected) → loan →
  settlement → partial refund → balances → settle-up suggestion → record
  payment → “Everyone is square” → adjust balances (unbalanced blocked,
  balanced accepted) → ledger with `?member=` deep link → archive trip
  (banner, write controls removed) → archived reads → sign out.
- Forgot-password email step shows the correct two security questions; account
  security was not reset. Register empty submit shows inline errors; fresh
  empty Add expense shows “Enter a valid amount” and focuses the amount field;
  unknown member add keeps the dialog open with an error toast.
- Skip link moves focus to `main`; More actions supports Enter, ArrowDown,
  Escape and focus restore; Add expense traps focus, makes background `inert`,
  and Escape/Cancel restores the trigger; mobile More sheet focuses Close,
  locks scroll, marks background regions inert, and Escape restores More.
- Mobile 390×844: all measured visible controls were ≥ 44 px across login,
  trips, dashboard, expenses, balances, settle, ledger, settings, More sheet,
  and Add expense; bottom nav, bottom-sheet form, and night theme render
  correctly.
- Landscape 844×390: no horizontal overflow (N-07 desktop rail confirmed), and
  Add expense stays inside the viewport with internal scroll.
- Theme: Night Teal persists across reload and updates `theme-color`; System
  follows OS preference and stores `system`.
- ARIA tree spot-check: dashboard figures, member balance sentences, spending
  breakdown, and “View details for …” latest-row names are exposed cleanly.
- No unexpected console errors or failed API calls (only the intentional 409
  from adding a non-existent member email).

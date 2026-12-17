# Manual Test Report — Tally v1.1 Phase 3

**Plan:** [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md)
**Build under test:** `feat/phase3-product-surface`, commit `2eb0dab` (13 migrations, no seed script) + working-tree modal portal fix (`feat: portal Modal` changes in `frontend/src/components/common/Modal.tsx`, `Modal.test.tsx`, and `AddExpenseModal.test.tsx`; uncommitted at test time)
**Test date:** 2026-12-17 (local time; initial run 2026-12-16 22:54–23:10 UTC; modal re-test 2026-12-16 23:24–23:27 UTC)
**Tested by:** OpenCode (AI manual-testing agent)
**Environment:** Local development only
- Dev stack: `http://localhost:5173` + `http://localhost:3000` (Node v24.22.1, pnpm 10.33.2, PostgreSQL 16.14 Homebrew, database `tally_dev`)
- Browser: Chromium 159.0.8154.6 via Python Playwright, headless
- OS: macOS 27.2.1

---

## Overall verdict

**Ready for Phase 3 (local manual verification)** — all **19 cases pass**.

The initial run found **12 Pass / 7 Fail** (T4, T6–T10, T19). Every failure shared **one pre-existing modal-overlay layout defect** (not a Phase 3 functional regression): the functional Phase 3 surface (archive/leave, refund/adjustment creation and guards, `refundedTotal`, summary endpoint and dashboard adoption, indexes, tied-timestamp ordering, shared vectors, auth/role guards) passed throughout.

The modal defect was fixed by portaling `Modal` to `document.body` (outside the transformed `.page-enter` route container). The failed cases were re-run at 1280×900 and 390×844: **66/66 geometry/interaction assertions passed**, plus the T19 keyboard trap/Escape/focus-restore check. Desktop modals are fully within the viewport with titles visible, and mobile modals are viewport-anchored bottom sheets above the bottom navigation with internal scrolling where needed.

`Phase 3 manual verification: PASS — commit 2eb0dab + working-tree modal portal fix, tested by OpenCode, date 2026-12-17.`

Live Neon/Render/Vercel checks remain unchecked in `docs/operations/RELEASE_CHECKLIST.md`.

### Issue found and fixed during testing

1. **Modal overlay was positioned against the route content box instead of the viewport (initial failures: T4, T6–T10, T19).**
   `AppShell` wraps routed pages in `.page-enter`, which uses `animation: tally-fade-in-up 0.18s ease-out both;`. The `both` fill mode leaves `transform: matrix(1, 0, 0, 1, 0, 0)` on the route container after the animation. A transformed ancestor becomes the containing block for `position: fixed` descendants, so `.modal-overlay { position: fixed; inset: 0; }` sized itself to the main-content box (e.g. **289 px tall** on a two-expense desktop Expenses page, **413 px** at 390 px) instead of the viewport.
   - **Initial desktop measurements after animations settled (1280×900):**
     - Archive Lab → Shared expense details: overlay `44..355` (311 px), modal `-143..542`, title top `-107 px`.
     - Main Trip → Hotel details: overlay `44..333` (289 px), modal `-216..594`, title top `-180 px`.
     - Main Trip → Hotel → Record a refund: overlay `44..333`, modal `-150..527`, title top `-114 px`.
     - Refund Lab five-row loan refund layout: overlay `44..544` (500 px), modal `-44..633`, title top `-8 px`.
     - Adjustment Lab → Adjustment details: overlay `44..263` (219 px), modal `-85..392`, title top `-49 px`.
   - **Initial mobile measurements (390×844):** Refund modal overlay `24..437`, modal `-299.8..437.4` (header offscreen, not anchored to viewport bottom); Adjust modal opened at `scrollY 286` with overlay top `-262` and modal `3.7..835.7`, overlapped by the bottom navigation.
   - **Fix applied:** `Modal.tsx` now renders with `createPortal(..., document.body)`, so the fixed overlay is always positioned against the viewport even inside transformed route containers. A regression test asserts the dialog is portaled outside transformed ancestors; `AddExpenseModal.test.tsx` was updated to query chips inside the portaled dialog.
   - **Re-test after fix (1280×900 unless noted; overlay covered the full viewport in every case, `overlayParentIsBody: true`, `inPageEnter: false`, topmost element at the bottom viewport point belonged to the modal/overlay):**
     - T4 archived details: modal `108..792`, title top `144 px`; refunds summary shown; no Refund button.
     - T9 Hotel details: modal `45..855`, title top `81 px`.
     - T6/T7 refund modal (empty): modal `111..789`, title top `147 px`; with over-cap inline alert: modal `97..803`, title top `133 px`; Escape closes cleanly.
     - T8 loan details: modal `146..754`, title top `182 px`; loan refund modal: modal `111..789`, title top `147 px`.
     - T10 adjustment details: modal `211..689`, title top `247 px`; Adjust balances (balanced inputs): modal `45..855`, title top `81 px`.
     - T19 390×844: archived details modal `121..844`, title top `151 px`; Hotel refund modal `128..844`, title top `158 px`, radius `24px 24px 0px 0px`; Adjust balances modal `12..844`, title top `42 px`, `overflow-y: auto` with internal scroll (`scrollH 885` vs `clientH 830`). All overlays covered `390×844`, sat above the bottom navigation, and had no horizontal overflow. Refund fields and buttons were usable; Cancel sent no POST. T19 keyboard check re-passed: 8 Tabs cycled `Close → Cancel → Archive`, Shift+Tab stayed inside, Escape closed and restored focus to `Archive trip`, and no archive request was sent.

2. **No functional/API/DB failures found.** All server guards, ledger/refund/adjustment invariants, summary payload contracts, migration/index checks, deterministic ordering, and shared-vector tests matched the plan exactly.

### Automated re-verification after modal fix

- `pnpm --filter @tally/frontend test`: **41 files / 271 tests passed** (includes the new portal regression test).
- `pnpm --filter @tally/frontend lint`: passed.
- `pnpm --filter @tally/frontend build`: passed.
- `pnpm --filter @tally/frontend check:bundle`: passed (total JS 534 kB raw, initial-load 103.4 kB gzip).
- Backend suites from the initial Phase 3 verification remain unchanged and passing (posting-engine 104, integration 85, e2e 59).

---

## Setup notes

- `dropdb --if-exists tally_dev && createdb tally_dev`, then `prisma migrate deploy` applied **13 migrations** on a clean database; `prisma migrate status` reported `13 migrations found in prisma/migrations` and `Database schema is up to date!`.
- Created all four section C accounts through `/register` UI; each redirected to `/login` with `Account created — sign in to continue.`
- D1 `Main Trip` created through the UI with Bob (MEMBER), Charlie (VIEWER), Dana (ADMIN), `Hotel` Rs 3,000 and `Dinner` Rs 1,000 split equally. Overview/balances/settle showed `Rs 4,000` spent, Alice `+ Rs 2,000`, Bob square, Charlie `- Rs 1,000`, Dana `- Rs 1,000`, and settlement suggestions Charlie→Alice and Dana→Alice `Rs 1,000` each.
- D2 shell fixtures created `Leave Lab`, `Archive Lab`, `Refund Lab`, `Adjustment Lab`, `Order Lab`, `Empty Lab`; all seven trip IDs and three event IDs were non-empty.
- D3 tied-timestamp fixture inserted two events (`tie-event-a` `1000`, `tie-event-b` `2000`) and four postings (`tie-post-a`…`tie-post-d`, `+1000`, `-1000`, `+2000`, `-2000`) at `2026-01-15 12:00:00`.

Fixture IDs used in this run (local `tally_dev` only):

| Fixture | ID |
|---|---|
| Main Trip | `cmxqqb8hx000hczjpupmjvi5n` |
| Leave Lab | `cmxqqd68l001jczjplwi88487` |
| Archive Lab | `cmxqqd6a6001xczjp17jvboea` |
| Refund Lab | `cmxqqd6b60027czjpz7m50p9b` |
| Adjustment Lab | `cmxqqd6cj002lczjp4g61nqel` |
| Order Lab | `cmxqqd6ds002vczjpllwffg6q` |
| Empty Lab | `cmxqqd6eg0031czjp7vklhs4e` |
| Refund Lab source expense | `cmxqqd6bx002dczjpx56u654e` |
| Refund Lab loan | `cmxqqd6c9002hczjp2xs784yw` |
| Archive Lab expense | `cmxqqd6ay0023czjpif8ncasa` |
| Main Trip Hotel | `cmxqqbwkm000vczjp8crealdh` |
| Adjustment Lab adjustment | `cmxqqngke005rczjp9bpmthpo` |

---

## Section F — Results

| Case | Result | What you saw (expected vs actual) | Evidence |
|---|---|---|---|
| T1 Role visibility matrix | Pass | Overview/Expenses header buttons matched exactly for Alice (OWNER), Dana (ADMIN), Bob (MEMBER), Charlie (VIEWER); Settle up `Record payment` count was 2/2/2/0. Adjustment Lab empty Expenses included `Add expense` for Bob and none for Charlie; header buttons matched. | Button lists: Alice `[Add member, Loan, Record payment, Adjust balances, Archive trip, Add expense]`; Dana `[…, Adjust balances, Leave trip, Add expense]`; Bob `[Loan, Record payment, Leave trip, Add expense]`; Charlie `[Leave trip]`. Expense headers matched; empty-state counts Bob 1 / Charlie 0. |
| T2 Leave trip zero-balance | Pass | Bob saw `You are square` and `Leave trip`; Cancel closed with no `/members/leave` request; cancel copy and enabled Leave matched. Confirming produced toast `You left the trip.`, navigated to `/trips`, removed Leave Lab, and one `POST /members/leave`. Alice saw `3 travelers` with Bob gone; balances/ledger had no Bob and netted Rs 0. Direct URL as Bob showed `We could not load this trip.` + Retry. | Network: one `POST /api/trips/cmxqqd68l001jczjplwi88487/members/leave`; after reload Bob main text `Something went wrong — We could not load this trip. Retry`. |
| T3 Leave non-zero / owner / server 400 | Pass | Dana dialog showed exact warning with `(currently − Rs 500)` and disabled Leave; API 400 exact message and Dana remained active. Alice had no Leave, had Archive trip; API 400 exact owner message. Charlie dialog opened clean/Leave enabled and Cancel worked. Shared expense 201 created Charlie `-Rs 50`; reload showed `You owe Rs 50`, warning `(currently − Rs 50)`, disabled Leave; API 400 exact message and Charlie remained active. | RequestIds: Dana leave `41bc4f8b-7169-4cd2-a399-1bafae28b42f`; Alice leave `73ef1ba8-f5d8-4af2-8d93-c4dd955c1c5e`; Charlie leave `e5919211-2db0-4d57-9684-3eaaa30a4a7c`. |
| T4 Archive confirmation / read-only UI | Pass | Initial run passed confirmation copy, Archive POST 200, toast `Archive Lab is archived and now read-only.`, read-only banner/copy and removal of all action buttons on overview/Expenses/Balances/Settle/Ledger for Alice and Bob, and `Your Trips` Archived section; only the details modal was clipped. **After fix:** `Archive lab dinner` details modal is fully visible (`modal 108..792`, `title top 144 px`, overlay `0..1280×900`), shows `Shared expense details`, refunds `Rs 0` / `Rs 1,000`, and no Refund button. | [T4-archive-details-after-fix.png](evidence/T4-archive-details-after-fix.png); initial [T4-archive-details-clipped.png](evidence/T4-archive-details-clipped.png); trip `cmxqqd6a6001xczjp17jvboea`, event `cmxqqd6ay0023czjpif8ncasa`, `tally.alice@example.com`. |
| T5 Archived API authority / reads | Pass | Bob archive 403 exact message; archived shared-expense and refund writes both 409 `Trip is archived and read-only`; events remained `total: 1`, types `["SHARED_EXPENSE"]`; all five read routes returned 200. | RequestIds: Bob archive `c3fb372c-46bc-411a-9093-b8cbc0e254d3`; expense `df9a2024-1aff-4fa7-8187-6f92420b3c15`; refund `688a586c-d62b-4a73-8d51-c1a9b589e485`. |
| T6 Refund modal validation / partial refund | Pass | Initial run passed all functional checks: overview totals/latest order; details Rs 0/Rs 1,000 + Refund; modal title/copy/summary/placeholders/default category/disabled submit; `0` → `Enter an amount greater than zero.`, `1500` → `You can refund at most Rs 1,000.`, both disabled; `400` + notes enabled; `POST /events/refund` 201 with `{refundOfId, refundAmount:40000, notes:"Partial refund"}`, toast `Refund recorded!`, row `Partial refund` Rs 400 by Bob; details Rs 400/Rs 600; overview Rs 600/Food Rs 600. **After fix:** short-page refund modal fully visible (`modal 111..789`, `title top 147 px`), and over-cap inline alert state fully visible (`modal 97..803`, `title top 133 px`) with exact `You can refund at most Rs 3,000.`; Escape closed cleanly. | [T6-refund-modal-after-fix.png](evidence/T6-refund-modal-after-fix.png), [T6-refund-modal-alert-after-fix.png](evidence/T6-refund-modal-alert-after-fix.png); initial [T6-short-page-refund-clipped.png](evidence/T6-short-page-refund-clipped.png); trip `cmxqqd6b60027czjpz7m50p9b`, source `cmxqqd6bx002dczjpx56u654e`, `tally.bob@example.com`. |
| T7 Stale refund cap / fully refunded | Pass | Initial run passed all functional checks: Alice second partial 201 `REFUND` `30000` with matching `refundOfId`; Bob stale submit 400 with exact inline alert `Cumulative refunds cannot exceed the original event amount (100000)`, modal stayed open, no success toast/new row; reload details Rs 700/Rs 300; final 300 + `Final refund` succeeded with toast; details Rs 1,000, no Still refundable row, note `Fully refunded — no amount remains to refund.`, no Refund button; overview Rs 0 + empty spending copy. **After fix:** representative short-page refund modal was re-tested in empty and inline-alert states and is fully within the viewport (see T6 measurements); the stale-cap layout defect is resolved. | [T6-refund-modal-alert-after-fix.png](evidence/T6-refund-modal-alert-after-fix.png); initial [T7-refund-modal-clipped.png](evidence/T7-refund-modal-clipped.png); trip `cmxqqd6b60027czjpz7m50p9b`, source `cmxqqd6bx002dczjpx56u654e`, `tally.bob@example.com`. |
| T8 Loan refund / spending exclusion | Pass | Initial run passed all functional checks: Loan details Rs 0/Rs 500 + Refund; modal `Original loan` / `Fuel loan`, amounts, loan copy; `200` + `Loan refund` → 201, toast, row Rs 200; details Rs 200/Rs 300; overview spent Rs 0 with empty spending copy. **After fix:** loan details modal fully visible (`modal 146..754`, `title top 182 px`) and loan refund modal fully visible (`modal 111..789`, `title top 147 px`). | [T8-loan-refund-after-fix.png](evidence/T8-loan-refund-after-fix.png); initial [T8-loan-refund-clipped.png](evidence/T8-loan-refund-clipped.png); trip `cmxqqd6b60027czjpz7m50p9b`, loan `cmxqqd6c9002hczjp2xs784yw`, `tally.bob@example.com`. |
| T9 Refund eligibility / roles | Pass | Initial run passed role/eligibility logic: Bob/Alice/Dana saw Refund on Main Trip Hotel with Rs 0/Rs 3,000; Charlie saw amounts but no Refund; Bob's `Partial refund` details had `Refund details`, no Refunds section/button; archived `Archive lab dinner` showed amounts and no Refund. **After fix:** Main Trip → Hotel details modal fully visible (`modal 45..855`, `title top 81 px`, overlay `0..1280×900`). | [T9-hotel-details-after-fix.png](evidence/T9-hotel-details-after-fix.png); initial [T9-hotel-details-clipped.png](evidence/T9-hotel-details-clipped.png); trip `cmxqqb8hx000hczjpjupmjvi5n`, Hotel `cmxqqbwkm000vczjp8crealdh`. |
| T10 Adjustment modal / creation | Pass | Initial run passed all functional checks: Dana header buttons matched; Adjust modal title/copy/member fields/placeholders/status transitions (`No amounts entered` → `+ Rs 900 · Not balanced yet` → `Rs 0 · Balanced ✓`), Rs 900 preview, disabled/enabled behavior; `POST /events/adjustment` 201 with `{postings:[60000,30000,-90000], notes:"Missed payment fix"}` and no top-level `amount`/`allocations`; toast; Expenses row/meta/amount; balances Alice `+Rs 600`, Bob `+Rs 300`, Dana `Rs 0`, Charlie `−Rs 900`; overview empty spending + latest meta; Leave Lab modal listed only active Alice/Charlie/Dana (no Bob). **After fix:** `Adjustment details` modal fully visible (`modal 211..689`, `title top 247 px`); Adjust balances modal with balanced inputs fully visible (`modal 45..855`, `title top 81 px`). | [T10-adjustment-details-after-fix.png](evidence/T10-adjustment-details-after-fix.png), [T10-adjust-modal-after-fix.png](evidence/T10-adjust-modal-after-fix.png); initial [T10-adjustment-details-clipped.png](evidence/T10-adjustment-details-clipped.png); trip `cmxqqd6cj002lczjp4g61nqel`, event `cmxqqngke005rczjp9bpmthpo`, `tally.dana@example.com`. |
| T11 Adjustment roles / server guards | Pass | Bob overview had no Add member/Adjust/Archive; Bob Expenses header `[Loan, Record payment, Add expense]`; Charlie overview only `[Leave trip]` and Expenses no action buttons. API: Bob 403 exact message; Dana unbalanced 422 `Postings do not balance: sum is 50000 (expected 0)`; caller `amount` 400 `property amount should not exist`; events total remained `1`. | RequestIds: Bob `3d6ffdc2-7fb9-4ede-8085-a3393ef2a972`; unbalanced `8b59ce93-e53f-426f-89c4-ef4258e4c34e`; caller amount `ff839aad-5e49-41ed-9886-1bb58ce7412b`. |
| T12 Dashboard summary / single request | Pass | Network for Main Trip overview: one `GET /summary` 200, one detail 200, one `/ledger/balances` 200, **zero** `/events` page requests. Overview showed `Rs 4,000`, `You are owed Rs 2,000`, categories `Stay Rs 3,000` then `Food Rs 1,000`, Latest `Dinner` (`Food · Today · paid by Bob Member`, `Rs 1,000`) then `Hotel` (`Stay · Today · paid by Alice Owner`, `Rs 3,000`). Clicking Dinner opened `Shared expense details` with no additional `/events` request, `Paid by Bob Member`, and all four shares/owed rows; the details modal was fully visible on the tall overview page. | Network log `[GET /api/trips/<id>, GET /api/trips/<id>/summary, GET /api/trips/<id>/ledger/balances]` all 200; modal text included `PAID BY Bob Member Rs 1,000`, `Alice Owner owes Rs 250`, etc. Mutations in T6–T10 refreshed totals/latest without manual reload. |
| T13 Summary endpoint contract / auth | Pass | Empty summary exactly `{tripId,totalSpent:0,categories:[],recentEvents:[]}`; Main summary keys sorted, `totalSpent:400000`, categories `Stay 300000`, `Food 100000`, recent Dinner then Hotel with `refundedTotal:0`, postings, metadata and creator `tally.alice@example.com`; viewer read 200 `400000`; unauthenticated 401 `Unauthorized`; non-member/left-member/unknown all 403 `You are not a member of this trip`; archived summary 200 `totalSpent:100000`, Food `100000`, recentCount 1. | RequestIds: unauthenticated `f9674582-93cf-4761-bf9e-b5076632ee0a`; non-member `9c78ca91-f74c-4833-a11d-78730b345f99`; left member `6577c269-aaf2-419b-9757-7581a4028656`; unknown `e6529a99-3016-4370-b6bb-3569abeb15d2`. |
| T14 refundedTotal / summary rules / no writes | Pass | Event list total `6`; original `{SHARED_EXPENSE, amount:100000, refundedTotal:100000}`; all refund events `refundedTotal:0`; detail matched `refundedTotal:100000`. Summary `totalSpent:0`, `categories:[]`, 5 recent events in exact order `Loan refund(20000)`, `Final refund(30000)`, `Second partial(30000)`, `Partial refund(40000)`, `Fuel loan(50000, refundedTotal:20000)`. DB counts before/after identical. | Counts `14|33|19|7` → `14|33|19|7`; detail event `cmxqqd6bx002dczjpx56u654e`. |
| T15 Migration / indexes | Pass | `prisma migrate status`: `13 migrations found in prisma/migrations`, `Database schema is up to date!`. `pg_indexes` returned exactly six expected rows with matching definitions: `BusinessEvent_pkey`, `BusinessEvent_tripId_createdAt_id_idx` (`"tripId", "createdAt" DESC, id DESC`), `BusinessEvent_tripId_type_idx`, `Posting_businessEventId_idx`, `Posting_memberId_createdAt_id_idx` (`"memberId", "createdAt" DESC, id DESC`), `Posting_pkey`; no `Posting_memberId_idx`. Grep printed `no page fan-out references`; file check printed `client tripSummary.ts removed`. | `psql` six-row table; exact indexdefs matched; migration status output captured. |
| T16 Tied-timestamp ordering | Pass | Events `["tie-event-b","tie-event-a"]`; event pages 1/2 `tie-event-b` / `tie-event-a` with total 2, totalPages 2. Alice member ledger `["tie-post-c","tie-post-a"]` and pages matched. Trip ledger `["tie-post-d","tie-post-c","tie-post-b","tie-post-a"]`; pageSize=1 loop printed the same four in order. Summary `totalSpent:3000`, categories `[{"category":"Food","amount":3000}]`, recent `["tie-event-b","tie-event-a"]`. UI Overview Latest, Expenses, and Ledger all showed `Tie event B` then `Tie event A`. | API JSON outputs and UI lists all matched; trip `cmxqqd6ds002vczjpllwffg6q`. |
| T17 Shared vectors (optional) | Pass | Fixture `10` cases; both test files referenced `docs/testing/vectors/share-resolution.json`. Backend posting-engine suite 43/43 passed with all 10 vector cases passing (including `equal-exact-division`, `percentage-remainder-tie-by-member-id`, `shares-remainder-tie-by-member-id`, `shares-largest-remainder-wins`); frontend Vitest 1 file / 10 tests passed with those case IDs. | Backend Jest JSON summary 43/43; Vitest verbose 10/10. |
| T18 Summary error/retry (optional) | Pass | With `/api/trips/*/summary*` aborted on Main Trip, trip heading, balance chart and `You are owed Rs 2,000` rendered while both cards showed `We could not load spending.` / `We could not load recent activity.` with Retry buttons. After unblocking and clicking Retry, both cards recovered with `Spent together Rs 4,000`, `Stay Rs 3,000`, `Food Rs 1,000`, Latest Dinner then Hotel. | Two blocked summary requests, zero errors after recovery; screenshots captured locally (error/recovered). |
| T19 Modal keyboard / 390 px (optional) | Pass | Keyboard portion passed in the initial run and re-passed after fix: Archive modal focus cycled `Close → Cancel → Archive` inside the dialog for 8 Tabs, Shift+Tab stayed inside, Escape closed it, restored focus to `Archive trip`, and sent no archive request. **After fix (390×844):** all modals covered the full viewport and sat above bottom navigation with no horizontal overflow. Refund modal is a true bottom sheet (`modal 128..844`, `title top 158 px`, radius `24px 24px 0px 0px`); fields and buttons usable; Cancel sent no POST. Adjust modal is viewport-anchored (`modal 12..844`, `title top 42 px`) with internal scrolling (`overflow-y: auto`, `scrollH 885` vs `clientH 830`) and usable inputs/Cancel. | [T19-refund-modal-after-fix-390.png](evidence/T19-refund-modal-after-fix-390.png), [T19-adjust-modal-after-fix-390.png](evidence/T19-adjust-modal-after-fix-390.png); initial [T19-refund-modal-390.png](evidence/T19-refund-modal-390.png); geometry measured on Chromium 159 at 390×844. |

---

## Resolved modal-overlay defect (initial run)

### Root cause / fix

- `frontend/src/components/layout/AppShell.tsx` wraps routes in `.page-enter`.
- `frontend/src/index.css` defines `.page-enter { animation: tally-fade-in-up 0.18s ease-out both; }`; after the animation the route wrapper retains `transform: matrix(1, 0, 0, 1, 0, 0)`.
- CSS makes a transformed ancestor the containing block for fixed descendants, so `.modal-overlay` (`position: fixed; inset: 0`) tracked the route content box, not the visual viewport.
- **Fix:** `frontend/src/components/common/Modal.tsx` now portals the overlay to `document.body` with `createPortal`. This keeps `.page-enter`'s entrance animation intact while guaranteeing fixed positioning against the viewport.

### Per-case summary (initial failure → after-fix verification)

- **T4** `tally.alice@example.com`, Archive Lab `cmxqqd6a6001xczjp17jvboea`, event `cmxqqd6ay0023czjpif8ncasa`: initial title top `-107 px`; after fix modal `108..792`, title top `144 px`, refunds summary and no Refund button intact.
- **T6** `tally.bob@example.com`, Refund Lab `cmxqqd6b60027czjpz7m50p9b`, source `cmxqqd6bx002dczjpx56u654e`: initial short-page clipping; after fix refund modal `111..789`, title top `147 px`; over-cap alert state `97..803`, title top `133 px`.
- **T7** same account/trip/source: initial stale-refund modal top clipped; representative refund modal re-tested after fix in empty and inline-alert states, fully visible within viewport.
- **T8** same account/trip, loan `cmxqqd6c9002hczjp2xs784yw`: initial title top `-8 px`; after fix loan details `146..754` and loan refund `111..789`, titles visible.
- **T9** role accounts, Main Trip `cmxqqb8hx000hczjpupmjvi5n`, Hotel `cmxqqbwkm000vczjp8crealdh`: initial title top `-180 px`; after fix modal `45..855`, title top `81 px`.
- **T10** `tally.dana@example.com`, Adjustment Lab `cmxqqd6cj002lczjp4g61nqel`, event `cmxqqngke005rczjp9bpmthpo`: initial title top `-49 px`; after fix adjustment details `211..689` (`title top 247 px`) and Adjust modal `45..855` (`title top 81 px`).
- **T19** `tally.alice@example.com` (Refund on Main Trip) and `tally.dana@example.com` (Adjust on Adjustment Lab) at 390×844: initial Refund modal `-299.8..437.4`, Adjust modal `3.7..835.7` with `scrollY 286`; after fix refund modal `128..844`, adjust modal `12..844` with internal scroll, both above bottom navigation, keyboard trap/Escape/focus restore re-passed.

### Not defects confirmed

- Archived trips cannot be unarchived; backend 409 guards archived writes even though UI hides controls (T4–T5).
- Client permission gating mirrors backend roles; backend 400/403/422 guards enforced as expected (T3/T5/T11).
- `refundedTotal` is advisory for UI cap; concurrent cap rejection returned the server message including minor-unit `(100000)` (T7).
- Summary returns 403 for non-members and unknown trips, 401 unauthenticated; loans/loan refunds/adjustments do not count as shared spending (T13–T14).
- Older clients may still attempt archived writes; backend rejects them (T5).
- No page-level events fan-out on dashboard; summary endpoint selected (T12, T15).
- Node 24.22.1 was used for the stack and tests (default Node 25 not used).

### Follow-up completed

1. Fixed modal positioning by portaling `Modal` to `document.body`.
2. Re-ran failed cases T4, T6–T10, T19 at 1280×900 and 390×844; 66/66 geometry/interaction assertions passed, plus T19 keyboard re-check.
3. Re-ran frontend tests (41 files / 271 tests), lint, build, and bundle check — all passed.
4. Updated result table and evidence above. Live/deployed checks remain unchecked in `docs/operations/RELEASE_CHECKLIST.md`.

# Tally v1.1 — Phase 3 Product Surface Plan

> **Source:** Phase 3 of [`FEATURE_READINESS_PLAN.md`](FEATURE_READINESS_PLAN.md)
> **Baseline:** `554dad4` on `Dev` (2026-12-16)
> **Status:** Complete — implemented and locally verified 2026-12-16 on
> `feat/phase3-product-surface` (`2eb0dab`); Phase 3 manual browser verification
> passed locally on 2026-12-17 (19/19) after a working-tree modal portal fix;
> live deployment checks pending
> **Estimated effort:** ~1 working week (original Phase 3 estimate); several
> weeks elapsed at the recorded D7 capacity of under 5 hours/week
> **Constraints:** small tested slices; backend remains authoritative for
> permissions and ledger invariants; keep Paper & Copper / Night Teal and the
> existing custom-CSS design system; no commits unless explicitly confirmed; no
> live verification claims unless performed

---

## 0. Goal and exit criteria

Close the product-surface gaps listed as Phase 3 in
[`FEATURE_READINESS_PLAN.md`](FEATURE_READINESS_PLAN.md):

1. Archive-trip and leave-trip UI, plus a read-only guard in the UI for
   archived trips.
2. Refund creation UI (MEMBER+) and adjustment creation UI (ADMIN+), with
   role-gated controls and existing event metadata display reused.
3. Deterministic event/ledger ordering backed by matching database indexes.
4. A read-only trip-summary endpoint so the dashboard stops fetching every
   event page in parallel, plus shared share-resolution test vectors.
5. Empty, error, loading, and confirmation states with tests for each new
   surface; current-behavior documentation updated after code lands.

Exit when:

- [x] Archived trips render read-only affordances consistently across trip
      pages, and all write controls are hidden/disabled for roles that cannot
      use them; archive and leave flows work through the UI with confirmations.
- [x] A MEMBER+ can create a refund from an eligible original event, with the
      cumulative remaining amount shown and server cap errors surfaced.
- [x] An ADMIN+ can create a balanced adjustment without receiving or sending
      a caller-supplied amount.
- [x] Event lists, member ledgers, trip ledgers, and dashboard recent events
      have deterministic `createdAt DESC, id DESC` ordering, backed by the
      planned indexes and covered by tie-breaking tests.
- [x] `GET /trips/:tripId/summary` returns the spending summary and recent
      events; the dashboard uses it instead of fetching all event pages.
- [x] Backend and frontend share-resolution implementations pass one shared
      test-vector file.
- [x] `pnpm lint`, backend unit/integration/e2e tests, frontend tests/build,
      and the documented manual smoke checks pass locally. Manual Phase 3
      verification passed 19/19 on 2026-12-17 after fixing the pre-existing
      modal-overlay containing-block defect (portal `Modal` to `document.body`;
      frontend 41 files / 271 tests, lint, build, bundle check re-passed).

---

## 1. Ground rules and scope

### In scope

- Backend additions strictly needed by Phase 3: additive `refundedTotal` on
  event payloads, the read-only trip-summary endpoint, and one index migration
  with deterministic ordering updates.
- Frontend UI for archive/leave, archived read-only state, refund creation,
  adjustment creation, role visibility, and dashboard summary adoption.
- Unit/integration/e2e/component tests and documentation updates for the above.

### Out of scope

- Changing accounting rules, posting-engine semantics, or D5 refund caps; the
  database and service guards stay authoritative.
- Adding an unarchive endpoint or `SETTLED` state.
- Denormalizing `tripId` onto `Posting`; evaluate the trip-ledger query plan
  first and record a follow-up only if needed.
- Server-provided per-member breakdowns in event responses; Phase 3 chooses
  shared test vectors instead (see W6).
- Phase 4 visual/accessibility polish and Playwright visual regression, and
  Phase 5 launch/ops/backup/restore work.
- Adding trip-list spend totals to `TripsListPage` (noted as a follow-up in
  `FRONTEND_REDESIGN.md`); the summary endpoint is designed so it can be
  extended later without changing the dashboard contract.

### Working conventions

- **Code is authoritative for what exists.** Update current-behavior docs
  (`ARCHITECTURE.md`, `PROJECT_CONTEXT.md`, `README.md`, `docs/README.md`,
  `RELEASE_CHECKLIST.md`) as part of the implementation slice that changes
  behavior; leave historical planning records as history.
- Every new write control is paired with a backend guard test and a frontend
  visibility test.
- Prefer existing hooks/API methods; do not add a second API client path.
- Keep user-facing copy free of accounting jargon ("posting", "debit",
  "credit").

---

## 2. Baseline drift audit (source-verified at `554dad4`)

| Area | Files / current state | Phase 3 change |
|---|---|---|
| Archive/leave hooks unused | `frontend/src/hooks/useTrips.ts` exports `useArchiveTrip`; `frontend/src/hooks/useMembers.ts` exports `useLeaveTrip`. Grep shows no UI call sites. API methods exist in `frontend/src/api/trips.ts` (`archiveTrip`) and `frontend/src/api/members.ts` (`leaveTrip`). | Wire both through confirmed UI actions, with success/error/loading states and tests. |
| No archived read-only UI | `TripDashboardPage.tsx` and `ExpensesPage.tsx` render `Add member`, `Loan`, `Record payment`, and `Add expense` unconditionally; `trip.status` is never checked on trip pages. Backend D4 already rejects writes with `409 Trip is archived and read-only`. `TripsListPage` only shows an `Archived` badge. | Shared archived banner and write-affordance guard on all trip pages; backend remains final authority. |
| No client role gating | Trip members carry `role` (`VIEWER < MEMBER < ADMIN < OWNER`) from `Trip.members`, but pages never check it. Current buttons appear for VIEWER and non-admin roles even though backend `@RequireRole` rejects them (events MEMBER+ except adjustment ADMIN+; archive OWNER; add member ADMIN+; leave VIEWER+ but owner forbidden in service). | Shared permission helper mirroring the backend hierarchy; gate existing and new write controls by role and trip status. |
| Refund creation missing | `eventsApi.createRefund` and `CreateRefundDto` exist in `frontend/src/api/events.ts` and `types.ts`; no `useCreateRefund` hook or modal. `EventDetailsModal` already renders `RefundDetail` from `metadata.refundedOfId`/`refundedAmount` and `refundOf`. Backend `EventsService.createRefund` enforces D5 source types and cumulative cap; no API field exposes the remaining refundable amount. | Add additive `refundedTotal` to event payloads; add hook + refund modal launched from eligible original events; validate client-side and surface server errors. |
| Adjustment creation missing | `eventsApi.createAdjustment` maps `{ allocations }` to `{ postings }`, covered by `frontend/src/api/events.test.ts`; no hook or modal. Backend `CreateAdjustmentDto` accepts balanced `postings` only, derives `BusinessEvent.amount` from positive postings, and requires ADMIN+. `EventDetailsModal` shows `metadata.allocations` only (no postings fallback for older events). | Add hook + admin-only balance-adjustment modal with live zero-sum guidance and no amount field; optionally fall back to event postings in detail display. |
| Dashboard fan-out | `TripDashboardPage.tsx` calls `useAllEvents`; `useEvents.ts` `fetchAllEvents` requests page 1 then `Promise.all` for every remaining page at pageSize 50. `summarizeSpending`/`getRecentEvents` in `frontend/src/lib/tripSummary.ts` compute client-side; tests in `tripSummary.test.ts`. No backend summary endpoint. | Add `GET /trips/:tripId/summary` (spending categories + recent events); switch dashboard to it; port aggregation tests server-side and remove the parallel page-fetch path. |
| Ambiguous ordering | `EventsService.findTripEvents` orders by `{ createdAt: 'desc' }` only. `LedgerService.getTripLedger` also orders by `{ createdAt: 'desc' }` only. `getMemberLedger` already uses `createdAt desc, id desc`. | Add `{ id: 'desc' }` tie-breakers to event list and trip ledger (and summary recent events); add tie tests. |
| Incomplete indexes | `schema.prisma`: `BusinessEvent` has only `@@index([tripId, type])`; `Posting` has `@@index([memberId])` and `@@index([businessEventId])`. No composite indexes for ordered reads. | Add descending composite indexes for events `(tripId, createdAt DESC, id DESC)` and member ledger `(memberId, createdAt DESC, id DESC)` via a migration; update schema. |
| Share resolution duplicated | Backend `backend/src/posting-engine/resolve-shares.ts` takes `SharedExpenseInput` and validates percentages/weights; frontend `frontend/src/lib/eventBreakdown.ts` reimplements the same remainder logic as `resolveShares(total, split)` with no validation and only two frontend test cases. | Add one shared vector fixture consumed by backend Jest and frontend Vitest; keep backend validation separate. |

---

## 3. Work packages

Order follows the priority in `FEATURE_READINESS_PLAN.md`: archive/leave and
read-only UI → refund/adjustment UI → indexes/ordering → summary endpoint and
share vectors. Verification/docs runs continuously and closes the phase.

### W1 — Permissions helper, archive/leave UI, archived read-only guard (~1 day)

**Decision**

- Client permission checks mirror the backend hierarchy
  (`VIEWER=0, MEMBER=1, ADMIN=2, OWNER=3`) in one helper; the backend
  `RolesGuard` and D4 write guards remain authoritative.
- Archived trips stay readable; every write affordance is hidden or disabled
  with a visible read-only notice. There is no unarchive flow.
- Archive is OWNER-only on active trips; leave is available to non-owner
  members on active trips, with the zero-balance rule explained before submit
  and the backend `400` surfaced if attempted anyway.

**Implementation**

- [x] Add `frontend/src/lib/permissions.ts`:
  - `ROLE_LEVEL`/`hasRole(member, minimum)` and small predicate helpers such as
    `canWriteEvents(trip, member)`, `canManageMembers`, `canAdjustBalances`,
    `canArchiveTrip`, `canLeaveTrip`.
  - Treat missing member or archived status as no write permission.
  - Unit tests `frontend/src/lib/permissions.test.ts` covering the full role
    matrix and archived status.
- [x] Add a shared `ArchivedTripBanner` (likely under
  `frontend/src/components/trips/` or `components/common/`) with clear copy:
  archived trips are read-only but expenses, balances, settle-up and ledger
  remain viewable. Render on trip pages (`TripDashboardPage`, `ExpensesPage`,
  `BalancesPage`, `SettleUpPage`, `LedgerPage`) from each page's existing
  `trip` query.
- [x] Gate existing controls using the helper:
  - `TripDashboardPage`: `Add member` ADMIN+; `Loan`, `Record payment`,
    `Add expense` MEMBER+; hide all on archived trips.
  - `ExpensesPage`: same gating for the header actions and empty-state action;
    keep list reads available when archived.
  - Add tests for role and archived visibility to
    `TripDashboardPage.test.tsx`, `ExpensesPage.test.tsx`, and page tests as
    needed; ensure modals cannot be opened for unauthorized/archived state.
- [x] Add archive flow on the dashboard header (OWNER, ACTIVE only):
  - `Archive trip` button opens an accessible `Modal` confirmation explaining
    that the trip becomes read-only and cannot be unarchived, with Cancel and
    Archive actions, pending state, and error display via toast/API message.
  - Use existing `useArchiveTrip(tripId)`; on success show a toast, keep reads
    visible, and ensure trip detail/list queries refresh (invalidate summary
    too once W5 adds it).
- [x] Add leave flow (non-OWNER, ACTIVE only):
  - `Leave trip` action (dashboard header or overflow action group) opens a
    confirmation modal. If the current member's balance is non-zero, explain
    that their balance must be settled first and disable confirm (while still
    handling a server `400` from stale data in the error path).
  - Use existing `useLeaveTrip(tripId)`; on success show toast and navigate to
    `/trips`; on error show `getApiErrorMessage`. Ensure leaving does not leave
    a stale cached trip view (`['trips']` prefix invalidation).
- [x] Update frontend tests for modals and flows; add axe coverage for the
  archived banner and confirmation dialogs in `frontend/src/a11y/axe.test.tsx`
  if practical.

**Tests / acceptance**

- [x] Visibility matrix: VIEWER sees no write controls; MEMBER sees
  expense/loan/payment/refund but not adjustment/add-member/archive; ADMIN sees
  member management and adjustment; OWNER sees archive and not leave; archived
  trips hide all write controls and show the read-only notice.
- [x] Archive confirmation calls `tripsApi.archiveTrip` once, shows success
  toast, surfaces API errors, and is owner-only.
- [x] Leave confirmation calls `membersApi.leaveTrip` once, navigates to
  `/trips`, surfaces the non-zero-balance `400` message, and is hidden for
  OWNER.
- [x] Existing backend D4 tests in `backend/tests/trips-members.integration-spec.ts`
  remain green (archived write rejection, idempotent archive, reads available).

### W2 — Refund creation UI (~1 day)

**Decision**

- Show remaining refundable amount from server data rather than guessing from
  loaded pages: add an additive `refundedTotal` field to event payloads (sum of
  existing `REFUND.amount` rows where `refundOfId = event.id`; `0` when none).
- Entry point is `EventDetailsModal` on an eligible original event
  (`SHARED_EXPENSE` or `LOAN`, ACTIVE trip, MEMBER+, `refundedTotal < amount`).
  Parent pages own the refund modal state; no nested dialogs.
- Refund creation uses existing `eventsApi.createRefund` and backend D5
  enforcement; client validation prevents avoidable errors only.

**Implementation**

- [x] Backend `EventsService`:
  - Add a helper that attaches `refundedTotal` to returned event objects.
    For `findTripEvents` use one `groupBy` over `refundOfId in pageIds` for all
    `REFUND` rows, never N+1 per event. For `findEventById` aggregate by
    `refundOfId`. Include the field for summary recent events (W5).
  - Keep response shapes otherwise unchanged; update any service/e2e
    assertions that assert exact object keys if present.
  - Add tests: no refunds → `refundedTotal: 0`; partial refund → amount; multiple
    refunds → cumulative sum; ineligible types not refundable remains service
    behavior; cap errors remain covered by existing refund tests.
- [x] Frontend types and hooks:
  - Add `refundedTotal?: number` to `BusinessEvent` in `api/types.ts`.
  - Add `useCreateRefund(tripId)` in `hooks/useEvents.ts` using shared
    invalidation for events, balances, suggestions, and trip summary.
  - Ensure `useInvalidateAll` invalidates `['trips', tripId, 'summary']` for
    all event mutations once W5 adds the query key.
- [x] Add `RefundModal` (under `pages/trips/modals/`):
  - Show original event type/title/amount, already refunded, and remaining
    refundable amount.
  - Required positive amount in major units converted to minor units with
    `Math.round(value * 100)`, capped at remaining; optional notes (and
    optional category only if kept consistent with other creation modals).
  - Disable submit when fully refunded/invalid; show inline validation and
    API error messages; loading state; accessible labels and confirmation
    copy.
- [x] `EventDetailsModal`:
  - Add an optional `onRefund`/`canRefund` prop or equivalent; render a
    `Refund` action only when eligible and permitted.
  - Show a clear "Fully refunded" / remaining state for eligible events with
    no remaining amount, and no refund action for ineligible types.
  - Existing `RefundDetail` metadata display stays; verify new refunds display
    correctly after creation.
- [x] Wire opening the modal from `ExpensesPage` and `TripDashboardPage`
  (closing details before opening refund modal or tracking source state).

**Tests / acceptance**

- [x] Backend tests prove `refundedTotal` is accurate for list/detail/recent
      payloads and does not weaken D5 caps; raw-SQL/integration refund tests
      stay green.
- [x] Frontend modal tests cover: valid refund payload (`refundOfId`,
      `refundAmount` in minor units, optional notes), amount above remaining
      rejected client-side, zero/negative rejected, fully refunded event has no
      action, API error message displayed, success toast/close/invalidation.
- [x] Role/status tests: MEMBER/ADMIN/OWNER see refund action on eligible active
      trips; VIEWER and archived trips do not.

### W3 — Adjustment creation UI (~1 day)

**Decision**

- Admin-only balance adjustment modal with one signed input per active member.
  Only non-zero entries are submitted; the form validates that at least one
  entry exists and the signed sum is exactly `0`. The UI never sends `amount`;
  the existing mapper and backend derive the event amount from postings.
- Use plain-language guidance tied to the sign convention: positive increases
  what the member should receive, negative increases what they owe; entries
  must net to zero.

**Implementation**

- [x] Add `useCreateAdjustment(tripId)` in `hooks/useEvents.ts` using the
  existing `eventsApi.createAdjustment` mapper and shared invalidation
  (events, balances, suggestions, summary).
- [x] Add `AdjustBalancesModal` (or similar name) under `pages/trips/modals/`:
  - Read active `trip.members`, render signed amount inputs (major units,
    blank/`0` excluded from payload), optional description/notes.
  - Show live signed total and a clear balanced/unbalanced indicator; disable
    submit unless at least one non-zero allocation and total is zero; show
    derived event amount preview from positive entries only.
  - Submit allocations through the mapper; surface backend validation/domain
    errors (`400` invalid input, `422` zero-sum, `403` role, `409` archived) via
    inline/toast error handling.
- [x] Add an `Adjust balances` action for ADMIN+ on active trips on the
  dashboard and expenses headers (or a shared action group); hidden for
  MEMBER/VIEWER and archived trips.
- [x] `EventDetailsModal` `AdjustmentDetail`: keep metadata display; optionally
  fall back to event postings when `metadata.allocations` is absent so older
  adjustment events show their effect consistently.

**Tests / acceptance**

- [x] Modal validation tests: empty/all-zero rejected, unbalanced sum rejected,
      balanced multi-member payload uses `allocations` and maps to `postings`
      without an `amount` key, success/error states, pending/disabled state.
- [x] Role/status tests: OWNER/ADMIN see action; MEMBER/VIEWER do not; archived
      trips do not.
- [x] Existing backend adjustment tests (admin-only, derived amount, archived
      rejection, DB zero-sum enforcement) remain green; no new backend endpoint
      is needed.

### W4 — Indexes and deterministic ordering (~0.5 day)

**Decision**

- Add descending composite indexes:
  - `BusinessEvent(tripId, createdAt DESC, id DESC)`
  - `Posting(memberId, createdAt DESC, id DESC)`; the existing single-column
    `Posting(memberId)` index becomes redundant as a leftmost-prefix index and
    may be dropped in the same migration if schema diff confirms it.
  - Keep existing `BusinessEvent(tripId, type)` and `Posting(businessEventId)`.
- Add `id: 'desc'` tie-breakers to every ordered read that currently uses only
  `createdAt desc`: `EventsService.findTripEvents`, summary recent events, and
  `LedgerService.getTripLedger`. `getMemberLedger` already has both.
- Trip ledger spans members and `Posting` has no `tripId`. Do not denormalize
  `tripId` in this phase; document the join strategy, run `EXPLAIN` on
  representative data, and record a follow-up only if the plan is unacceptable.

**Implementation**

- [x] Update `backend/prisma/schema.prisma` with the composite descending
      indexes and create a migration (suggested name
      `20261217090000_add_read_path_indexes`) using explicit SQL matching the
      Prisma diff; run `prisma generate`.
- [x] Update `orderBy` arrays to:
      `[{ createdAt: 'desc' }, { id: 'desc' }]` in event list, summary recent
      events, trip ledger, and any other deterministic list query touched.
- [x] Add e2e/integration coverage for tied timestamps:
  - Seed two same-`createdAt` events/postings via direct inserts (not
    `UPDATE`, which append-only triggers reject) and assert `id DESC` ordering
    in event list, member ledger, trip ledger, and summary recent events.
  - Verify pagination across equal timestamps is stable and does not duplicate
    or omit rows.
- [x] Check the trip-ledger query plan (`EXPLAIN (ANALYZE, BUFFERS)`) against a
      seeded multi-trip dataset and note the result in the plan completion
      record; do not add speculative indexes or `Posting.tripId`.

**Tests / acceptance**

- [x] Migration applies cleanly on the local test database and schema matches
      Prisma (`prisma migrate status`/schema diff has no drift).
- [ ] Deterministic ordering tests fail if the `id` tie-breaker is removed.
- [x] Existing ledger/read-path tests remain green.

### W5 — Trip-summary endpoint and dashboard adoption (~1 day)

**Decision**

- Add read-only `GET /trips/:tripId/summary` (VIEWER+, available on archived
  trips) returning:

  ```json
  {
    "tripId": "...",
    "totalSpent": 0,
    "categories": [{ "category": "Food", "amount": 0 }],
    "recentEvents": []
  }
  ```

  - `totalSpent`/`categories` mirror the shipped frontend
    `summarizeSpending` rules: only `SHARED_EXPENSE` amounts add to spending;
    `REFUND` reduces spending only when its original is a `SHARED_EXPENSE`
    (using refund category if present, otherwise original category; resolve
    original via relation/`refundOfId`); non-positive category totals are
    dropped; categories sort by amount descending then category.
  - `recentEvents` are the newest 5 full event objects in the existing event
    payload shape (including postings/createdBy/refundOf/metadata/refundedTotal)
    ordered `createdAt DESC, id DESC`, so `EventDetailsModal` continues to work
    without another request.
- Server computes from minimal columns in one query for aggregation plus one
  limited recent-events query; no caching/storage and no writes. At current trip
  scale in-memory aggregation over selected columns is acceptable; SQL
  aggregation is a future optimization if needed.
- Frontend removes the dashboard parallel page fan-out; the server summary is
  the single source for dashboard spending/recent data. Port existing
  `tripSummary.test.ts` cases to backend tests and remove unused client
  fan-out helpers if no consumer remains.

**Implementation**

- [x] Backend:
  - Add pure summary calculation (service/helper in `trips/` or `events/`) with
    category normalization matching `frontend/src/lib/categories.ts` and
    deterministic ordering; unit tests mirror every case in
    `tripSummary.test.ts` plus tied-category ordering, refund with own
    category, missing original relation via `refundOf`/`refundOfId`, and empty
    trip.
  - Add controller route in `TripsController` (`@Get(':id/summary')` or
    equivalent with `@RequireRole(MemberRole.VIEWER)`), respecting route
    ordering relative to `@Get(':id')`; add service method/queries.
  - E2E tests: `200` shape for empty and populated trips, spending/refund
    logic, recent limit/order, `401` unauthenticated, `403` non-member,
    archived trip readable, and no writes (counts unchanged before/after).
- [x] Frontend:
  - Add `TripSummaryResponse` types in `api/types.ts`, `tripsApi.getSummary`
    (or a dedicated summary API), and `useTripSummary(tripId)` query keyed
    `['trips', tripId, 'summary']`.
  - Update `TripDashboardPage` to use `useTripSummary` instead of
    `useAllEvents`, keeping existing loading/error/retry behavior for spending
    and latest cards; update mocks and tests.
  - Ensure event mutations, archive/leave/member/refund/adjustment hooks
    invalidate the summary key (prefix `['trips', tripId]` invalidation where
    appropriate).
  - Remove `fetchAllEvents`/`useAllEvents` and client-only aggregation code if
    no longer referenced; update `hooks/useEvents.test.ts`/`tripSummary.test.ts`
    accordingly so no dead fallback or stale tests remain. If a frontend helper
    is kept for future non-dashboard use, keep it aligned with the backend
    tests and document why it remains.

**Tests / acceptance**

- [x] Dashboard renders spending, categories, recent events, and details modal
      from summary data with one summary query (assert no `useAllEvents`/page
      fan-out in tests).
- [x] Backend summary tests cover all former frontend refund/category cases.
- [x] Archived trips can load the summary; unauthorized/non-member requests are
      rejected.

### W6 — Shared share-resolution test vectors (~0.5 day)

**Decision**

- Use one shared JSON vector file consumed by backend Jest and frontend
  Vitest, rather than changing event response shapes to carry server-computed
  breakdowns in this phase. Backend `resolveShares` remains the accounting
  authority; frontend `eventBreakdown.resolveShares` is display-only for
  persisted metadata and must match valid-input behavior exactly.
- Vectors cover valid splits only; backend input-validation errors stay in
  backend unit tests.

**Implementation**

- [x] Add `docs/testing/vectors/share-resolution.json` (link from
      `docs/testing/README.md`) with cases for:
  - `EQUAL`: exact division, remainder with unsorted participant IDs, single
    participant.
  - `PERCENTAGE`: multiples of 100 and remainder ties broken by member ID.
  - `EXACT` and `CUSTOM`: valid shares.
  - `SHARES`: weights including zero? (valid non-negative weights, remainder
    ties broken by member ID).
  - Each case includes `totalAmount`, `split`, and expected `memberId →
    amount` map.
- [x] Backend: add vector-driven assertions in
      `backend/tests/posting-engine.spec.ts` (already matched by
      `test/jest-posting-engine.json`) that call backend `resolveShares` with
      the vector input and compare maps; keep existing invalid-input tests.
- [x] Frontend: add `frontend/src/lib/shareResolution.vectors.test.ts` (matched
      by Vitest include) reading the same file with `node:fs`, calling frontend
      `resolveShares(total, split)`, and comparing every vector.
- [x] Confirm both suites fail on a deliberate remainder tie-breaker change
      (local verification record), then restore.

**Tests / acceptance**

- [x] Both suites consume the same fixture path and pass; no duplicated
      expected maps live in source tests.

### W7 — Documentation, verification, and completion record (~0.25 day)

**Implementation**

- [x] Update current-behavior docs after code lands:
  - `docs/architecture/ARCHITECTURE.md`: read-path endpoint list/summary,
    deterministic ordering/index notes, role/archived UI behavior.
  - `docs/architecture/PROJECT_CONTEXT.md`: API/read-path summary and any
    frontend behavior references affected; keep schema link canonical.
  - `README.md` / `docs/README.md`: roadmap status, planning table entry, and
    completed status note for this plan.
  - `docs/operations/RELEASE_CHECKLIST.md`: add v1.1 verification items for the
    summary endpoint, indexes migration, new UI flows/tests; keep live/manual
    checks honestly unchecked unless actually performed.
  - `docs/testing/README.md`: link the shared vectors fixture.
  - If implementation choices (shared vectors, no `tripId` denormalization,
    summary contract) are treated as durable decisions, add a short note in
    `docs/DECISIONS.md` without altering D1–D7.
- [x] Update this plan's status/completion note with baseline, tests run,
      results, and any environment limits (for example no local Postgres
      available for integration/e2e).
- [x] Do not claim live Neon/Render/Vercel verification or manual browser QA as
      completed unless performed; leave those unchecked in
      `RELEASE_CHECKLIST.md`.

---

## 4. Verification

Run from repository root (local test Postgres `tally_test` required for
integration/e2e):

```bash
pnpm lint
pnpm test
pnpm --filter frontend test
pnpm --filter frontend build
pnpm --filter frontend check:bundle
```

Targeted checks while iterating:

```bash
pnpm --filter backend test:posting-engine
pnpm --filter backend test:integration
pnpm --filter backend test:e2e
cd backend && pnpm prisma migrate status
```

Suggested greps / assertions after implementation:

```bash
# Archive/leave hooks are now wired into UI
grep -RIn "useArchiveTrip\|useLeaveTrip" frontend/src --include="*.tsx"

# Dashboard no longer fans out over all event pages
grep -RIn "useAllEvents\|fetchAllEvents" frontend/src --include="*.tsx" --include="*.ts"

# Deterministic ordering on read queries
grep -RIn -A3 "orderBy" backend/src/events backend/src/ledger backend/src/trips

# Summary route and new indexes exist
grep -RIn "summary" backend/src/trips backend/src/events
grep -RIn "tripId.*createdAt\|memberId.*createdAt" backend/prisma/schema.prisma
```

Manual smoke (local stack, only after tests pass):

- [ ] Owner creates trip, archives it, sees read-only banner and no write
      buttons; reads (expenses, balances, settle up, ledger) still work.
- [ ] MEMBER creates refund from eligible expense; remaining amount updates;
      over-cap attempt shows server error.
- [ ] ADMIN creates balanced adjustment; unbalanced input is blocked;
      MEMBER/VIEWER cannot open adjustment UI.
- [ ] MEMBER with zero balance leaves trip; non-zero balance shows clear
      guidance/server message.
- [ ] Dashboard loads spending and recent events from summary endpoint with one
      request per trip page rather than page fan-out.

---

## 5. Acceptance mapping (FEATURE_READINESS_PLAN Phase 3)

| Plan bullet | Work package | Evidence expected |
|---|---|---|
| Archive trip and leave trip UI + archived read-only guard | W1 | New modals/actions, role/status tests, archived banner tests |
| Refund creation UI (MEMBER+) + refund metadata display | W2 | Refund modal/hook tests, `refundedTotal` backend tests, existing `RefundDetail` tests |
| Adjustment creation UI (ADMIN+, role-gated) | W3 | Adjustment modal/hook/role tests, existing backend guard tests |
| Event/ledger indexes + deterministic `orderBy` tie-breakers | W4 | Migration + schema indexes, orderBy updates, tied-timestamp tests |
| Trip-summary endpoint; dashboard no longer fetches all pages | W5 | Summary controller/service tests, dashboard/hook tests, fan-out code removed |
| Share-resolution vectors / server breakdowns | W6 | Shared fixture consumed by both test suites |
| Empty/error/confirmation states and tests | W1–W3 | Component tests for valid/error/loading/confirmation states and axe coverage where applicable |
| Docs reconciled with shipped behavior | W7 | Doc diff + completion note; no false live verification claims |

---

## 6.1 Completion record (2026-12-16)

Implemented on `feat/phase3-product-surface` against baseline `554dad4` on
`Dev`; **no commits were made**. W1–W6 code and tests landed as uncommitted
working-tree changes, and W7 updated current-behavior docs, the release
checklist, `DECISIONS.md` (non-ADR Phase 3 notes), and this plan.

### Changes

- **W1:** added `frontend/src/lib/permissions.ts` mirroring backend
  `VIEWER < MEMBER < ADMIN < OWNER` with role/status predicates and tests;
  shared `ArchivedTripBanner` on trip pages; role/status gating of write
  controls and modals; `ArchiveTripModal` (OWNER-only confirmation via
  `useArchiveTrip`); `LeaveTripModal` (non-OWNER confirmation via
  `useLeaveTrip`, zero-balance guidance/disabled confirm, server `400`
  surfaced).
- **W2:** additive `refundedTotal` on event list/detail and summary recent
  events via shared `backend/src/events/event-payload.ts` (batched `groupBy`
  for lists, aggregate for detail; write responses otherwise unchanged);
  `useCreateRefund`; `RefundModal` for MEMBER+ on eligible active-trip
  originals with remaining cap from `refundedTotal`; `EventDetailsModal`
  refund status/action.
- **W3:** `useCreateAdjustment`; ADMIN+ `AdjustBalancesModal` with signed
  per-member allocations, live zero-sum validation, and no caller `amount`;
  dashboard/expenses actions; `EventDetailsModal` adjustment postings fallback.
- **W4:** migration `20261217090000_add_read_path_indexes` adds
  `BusinessEvent(tripId, createdAt DESC, id DESC)` and
  `Posting(memberId, createdAt DESC, id DESC)`, drops redundant
  `Posting(memberId)`, and preserves `BusinessEvent(tripId, type)` and
  `Posting(businessEventId)`; `orderBy` tie-breaker `createdAt DESC, id DESC`
  on event list, summary recent events, member ledger, and trip ledger; tied
  timestamp/pagination tests.
- **W5:** read-only `GET /trips/:tripId/summary` (VIEWER+, archived readable;
  `401` unauthenticated; `403` non-member/left-member/unknown trip via
  `RolesGuard`) returning `{ tripId, totalSpent, categories, recentEvents }`
  from `backend/src/trips/trip-summary.ts` and minimal-column spending query
  plus limited recent-events query; dashboard uses `useTripSummary` keyed
  `['trips', tripId, 'summary']`; removed `fetchAllEvents`/`useAllEvents` and
  `frontend/src/lib/tripSummary.ts` (+ test); category helper tests moved to
  `frontend/src/lib/categories.test.ts`; event/refund/adjustment mutations
  invalidate the summary key and archive/leave/member hooks invalidate trips
  prefixes.
- **W6:** shared valid-input fixture
  `docs/testing/vectors/share-resolution.json` (10 cases across `EQUAL`,
  `PERCENTAGE`, `EXACT`, `CUSTOM`, `SHARES`) consumed by
  `backend/tests/posting-engine.spec.ts` and
  `frontend/src/lib/shareResolution.vectors.test.ts`; linked from
  `docs/testing/README.md` (already present).

### Verification (local only)

- **Baseline/environment:** baseline `554dad4` on `Dev`; branch
  `feat/phase3-product-surface`; date 2026-12-16. Node v24.22.1 via nvm PATH
  was used for backend and frontend commands; the default Node v25.8.2 has a
  pre-existing `localStorage` incompatibility in Vitest. Local Postgres test
  database `tally_test`.
- **Lint:** `pnpm lint` passed.
- **Backend tests:** `pnpm --filter backend test` passed sequentially —
  posting-engine 7 suites / 104 tests; integration 4 suites / 85 tests; e2e 5
  suites / 59 tests.
- **Migrations:** `prisma migrate deploy` applied
  `20261217090000_add_read_path_indexes`; `prisma migrate status` reports 13
  migrations, database schema up to date; `prisma migrate diff` empty (no
  drift).
- **Frontend:** `pnpm --filter frontend test` passed 41 files / 270 tests;
  `pnpm --filter frontend build` passed; `pnpm --filter frontend
  check:bundle` passed (total JS 534 kB raw, initial-load 103.4 kB gzip;
  warnings at 550 kB raw / 130 kB gzip).
- **W4 EXPLAIN finding:** on a seeded local dataset (50 trips, 500 members,
  50,000 events, 100,000 postings; after `ANALYZE`), the trip ledger query uses
  a hash join of `Posting` against trip members plus a top-N sort; trip 25
  took 6.392 ms and returned 50 of 2,000 trip postings. Acceptable at current
  scale, but revisit (denormalized/trip-scoped key or alternate strategy) if
  `Posting` grows much larger. No speculative indexes or `Posting.tripId`
  column were added.
- **W6 mutation check:** reversing remainder tie-break member-ID order made
  both suites fail — backend `tests/posting-engine.spec.ts` failed 2 of 43
  tests; frontend `src/lib/shareResolution.vectors.test.ts` failed 2 of 10
  tests (`percentage-remainder-tie-by-member-id` and
  `shares-remainder-tie-by-member-id`). Production files were restored
  (`git diff --quiet` clean).
- **Manual browser QA (2026-12-17 local):** all 19 cases in
  [MANUAL_TEST_PLAN.md](../testing/manual/phase-3/MANUAL_TEST_PLAN.md) passed
  after fixing the single pre-existing modal-overlay containing-block defect
  found in the initial run (portal `Modal` to `document.body`; failed cases
  T4/T6–T10/T19 re-tested with 66/66 assertions plus T19 keyboard check;
  frontend 41 files / 271 tests, lint, build, bundle check re-passed). See
  [MANUAL_TEST_REPORT.md](../testing/manual/phase-3/MANUAL_TEST_REPORT.md).
- **Not performed / still unchecked:** no live Neon/Render/Vercel/deployment
  checks were run. The W4 tie-breaker-removal mutation test is not separately
  recorded (ordering is covered by the tied-timestamp e2e and service
  assertions), and the release checklist's deployed/manual live-stack Phase 3
  items remain unchecked.

---

## 6. Risks and notes

- **Role gating drift:** client visibility is convenience, not security. Keep
  the backend matrix in tests and never rely on hidden buttons for enforcement.
- **Refund total freshness/concurrency:** `refundedTotal` is advisory for UX;
  D5 service/database caps remain authoritative under concurrent refunds.
- **Index migration locking:** standard `CREATE INDEX` succeeds on current
  small tables; if production data grows before execution, consider a
  concurrent-index migration plan and document it.
- **Summary performance:** selecting minimal columns for all trip events in
  one request is already better than client page fan-out; revisit SQL-only
  aggregation only if trip event counts make it necessary.
- **Trip ledger query plan:** `Posting` lacks `tripId`; if `EXPLAIN` shows a bad
  plan at realistic scale, record a follow-up design (denormalized key or
  trigger-maintained column) rather than silently adding an ineffective index.
- **Shared fixture path resolution:** both Jest and Vitest must resolve the
  vector file relative to repository files, not `process.cwd()`, so tests pass
  whether run from root or package directories.
- **Dead code:** remove the dashboard page-fan-out path and any frontend
  aggregation helpers left without consumers; if a fallback is intentionally
  kept, document and parity-test it with the backend.
- **No external verification claims:** local test database, migration status,
  and browser smoke checks are the only verification this phase can claim;
  deployment/production items remain Phase 5.

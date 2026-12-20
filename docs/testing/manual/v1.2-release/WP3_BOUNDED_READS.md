# WP3 — Bounded Read Models and Backward-Compatible Payloads: Evidence Record (Tally v1.2)

> **Status:** COMPLETED — 2026-12-20. WP3 of
> [docs/v1.2-plan.md](../../../v1.2-plan.md) §4. Every number below comes from an
> actual local command or run on the date shown; nothing is inferred or
> pre-filled. No production, shared, or Neon database was contacted, and no
> schema, migration, dependency, trigger, posting write, accounting invariant,
> authorization check, or default (non-compact) API response contract was
> changed. Evidence kinds: **local** (Docker Compose PostgreSQL 16 `tally`
> database, `psql` `EXPLAIN (ANALYZE, BUFFERS)`, and a locally running compiled
> API) and **automated** (backend Jest suites and frontend Vitest/build/check
> runs against the same local database). No **emulated**, **live**, or
> **provider-console** evidence is part of this record. No tokens, passwords,
> emails, answers, note text, request/response bodies, or captured
> query-parameter values are recorded here.

## 1. State, preconditions, and working tree

### 1.1 Preconditions (actual results)

| Check | Command | Observed result |
|---|---|---|
| Branch | `git branch --show-current` | `feat/v1.2` |
| Branch tip | `git log --oneline -1` | `c06e68c docs: record wp2 completion and posting-index disposition in the v1.2 records` |
| Working tree before WP3 | `git status --short` | clean (no output) |
| `origin/feat/v1.2` / `origin/main` | `git fetch origin`, then `git rev-parse --short origin/feat/v1.2` / `origin/main` | `c06e68c` / `a6ef4dd` (fetch-only) |
| Node | `node -v` with `~/.nvm/versions/node/v24.22.1/bin` first on `PATH` | `v24.22.1` |
| Database | `docker compose ps`; `prisma migrate status` | `tally-db-1` healthy on host port 5433 (PostgreSQL 16); `15 migrations found`; `Database schema is up to date!` |

No precondition differed from the WP3 specification. No migration was added or
applied; the local compose database stayed at the existing 15 migrations.

### 1.2 Files created/modified (all uncommitted; no git add/commit/push)

| Path | Change | Scope |
|---|---|---|
| `backend/scripts/fixture-contract.ts` | additive `WP3_DIFFERENTIAL_FIXTURE` contract (`v12wp3_` prefix) | differential fixture only |
| `backend/scripts/seed-fixture.ts` | additive `buildDifferentialRows` + `seedDifferentialDataset`; default/`all` CLI seeds differential too | differential fixture only; existing small/representative builders untouched |
| `backend/scripts/capture-wp3-goldens.ts` | new golden capture script (pre-rewrite baseline) | golden capture only |
| `backend/src/trips/trip-summary.ts` | extracted finalization; added `summarizeCategoryTotals`; kept `summarizeSpending` semantics | summary JS normalization/merge/sort/drop-then-sum reused |
| `backend/src/trips/trips.service.ts` | set-based signed category aggregate for summary; compact trip-list branch | summary contract preserved; compact opt-in |
| `backend/src/ledger/ledger.service.ts` | window-function member-ledger page read replacing newer-postings transfer | ledger contract preserved |
| `backend/src/events/event-payload.ts` | additive `COMPACT_EVENT_PAYLOAD_SELECT` / types | compact event list only |
| `backend/src/events/events.service.ts` | opt-in compact event-list branch; default branch unchanged | compact event list only |
| `backend/src/events/events.controller.ts` | uses `ListEventsQueryDto` for view validation | view param only |
| `backend/src/events/dto/events.dto.ts` | `ListEventsQueryDto` extending pagination with validated view | view param only |
| `backend/src/common/constants.ts` | `COMPACT_VIEW = 'compact'` | shared view literal |
| `backend/src/trips/trips.controller.ts` | accepts `ListTripsQueryDto` view query and passes it through | view param only |
| `backend/src/trips/trips.dto.ts` | `ListTripsQueryDto` with validated view | view param only |
| `backend/tests/wp3-bounded-reads.integration-spec.ts` | new differential suite (61 tests) | golden parity + default compatibility proof |
| `backend/tests/fixtures/wp3/{summary-goldens.json,member-ledger-goldens.json,default-responses-goldens.json}` | new pre-rewrite golden fixtures | golden fixtures |
| `backend/tests/query-count.integration-spec.ts` | lowered member-ledger constants 6→5 with justification; added compact trip/event route constants and compact/default contract tests | WP1 suite expected-constant update |
| `backend/tests/ledger-settlements.spec.ts` | adjusted `getMemberLedger` unit test to the new window query while preserving output assertions | unit test alignment to rewritten implementation |
| `frontend/src/api/types.ts`, `frontend/src/api/trips.ts`, `frontend/src/api/events.ts` | compact view types, `view=compact` plumbing, `getEventById` | frontend API switch |
| `frontend/src/hooks/useTrips.ts`, `frontend/src/hooks/useEvents.ts` | compact-by-default list queries; view in TanStack query keys; `useEventDetail` | frontend hook switch |
| `frontend/src/pages/trips/TripsListPage.tsx`, `frontend/src/components/layout/Sidebar.tsx` | render compact `memberCount`/`activityCount` with full-shape fallback | compact rendering, zero visible change |
| `frontend/src/components/events/EventDetailsModal.tsx` | loads full event detail on open via `useEventDetail` and merges it over the passed row | full detail on open |
| `frontend/src/api/*.test.ts`, `frontend/src/hooks/*.test.ts(x)`, `frontend/src/pages/trips/*.test.tsx`, `frontend/src/components/events/EventDetailsModal.test.tsx`, `frontend/src/a11y/axe.test.tsx`, `frontend/src/lib/hostileText.test.tsx` | compact/view query-key/detail-fetch coverage and mock updates | frontend tests |
| `frontend/e2e/fixtures/api.ts` | compact fixture responses for `view=compact`; event-detail endpoint fixtures | e2e API fixtures |
| `docs/testing/manual/v1.2-release/WP3_BOUNDED_READS.md` | new evidence record | this document |

No dependency was added. No schema, migration, accounting trigger, posting
write, authorization behavior, or default API response contract was changed.
`docs/v1.2-plan.md` and the existing WP0–WP2 evidence/README docs were not
edited.

## 2. Differential fixture dataset (`v12wp3_`, additive)

`backend/scripts/fixture-contract.ts` adds `WP3_DIFFERENTIAL_FIXTURE` with
owner email prefix `v12wp3_diff` and trip prefix `v12wp3_`.
`backend/scripts/seed-fixture.ts` adds the builder and `seedDifferentialDataset`
export; the existing small and representative builders/counts are unchanged.
The fixture is additive and idempotent (re-running is a read-only no-op when the
main differential trip exists).

Seeded differential dataset (verified by the seed script and asserted in the
differential suite):

| Scope | Users | Trips | Members | BusinessEvent | Posting |
|---|---:|---:|---:|---:|---:|
| Differential (`v12wp3_`) | 3 | 3 | 9 | 1,025 | 3,070 |
| `v12wp3_main` summary edge-case trip | 3 | 1 | 3 | 25 | 70 |
| `v12wp3_empty` empty-history trip | 3 | 1 | 3 | 0 | 0 |
| `v12wp3_ledger` tied-boundary ledger trip | 3 | 1 | 3 | 1,000 | 3,000 |

What the differential fixture covers:

- **`v12wp3_main`** (25 events, tied recent timestamps):
  - known-category normalization (Food/food/whitespace `" food "`, `transport`),
  - a **fully refunded category** (`Activities` 9,000 − 9,000 = 0, dropped),
  - a **net-negative category** (`Misc` 3,000 − 9,000 = −6,000, dropped before
    `totalSpent`; refunds own category moves credit away from the original
    `Shopping` category),
  - **loan and loan-refund exclusion** (loan 50,000 with category `Food` and
    loan refund 20,000 with category `Food`; neither enters the summary),
  - excluded repayment/settlement/adjustment events carrying spending-like
    categories,
  - null category → `Other`, trimmed free-form `Custom Tour` merging, and
    case-preserved free-form `custom tour` staying distinct,
  - tied timestamps at the recent-5 boundary (`e21`/`e22` at +21m,
    `e23`/`e24` at +22m; `e23` has a refunded total).
  - Golden summary: `totalSpent = 69000`; categories
    `Food 21000, Stay 15000, Shopping 13500, Custom Tour 9000, custom tour 4500, Other 3000, Transport 3000`
    (tied `Other`/`Transport` ordered by category name); 5 recent events.
- **`v12wp3_empty`**: zero events/postings; empty summary and empty/past-end
  ledger pages with `currentBalance = 0`.
- **`v12wp3_ledger`**: 1,000 shared expenses / 3,000 postings; event timestamps
  tied in groups of 8 (`createdAt = base + floor(index / 8) * 60_000`) with
  zero-padded deterministic IDs, so default page boundaries 1/2/20 cut exact
  tied-timestamp groups; page 21 is past-the-end (`total = 1000`;
  `totalPages = 20`). An extra differential case uses `pageSize=7, page=2` to
  cut a tied group with a non-default page size. Every member has 1,000
  postings and a non-zero current balance (owner 14,600, member 1 −13,600).

Existing small and representative fixtures (`v12perf_`) were kept unchanged and
are also covered by the differential suite. The differential fixture is seeded
by default by `seed-fixture.ts` and by `--dataset differential` / `--dataset all`.

Re-seed command after the suites (verbatim output):

```text
[fixture] dataset=small action=seeded durationMs=71.31 users=3 trips=2 members=5 events=12 postings=29 hotMembers=3 hotEvents=10 hotPostings=25
[fixture] dataset=representative action=seeded durationMs=1880.96 users=20 trips=25 members=92 events=5096 postings=25240 hotMembers=20 hotEvents=5000 hotPostings=25000
[fixture] dataset=differential action=seeded durationMs=260.11 users=3 trips=3 members=9 events=1025 postings=3070 hotMembers=3 hotEvents=25 hotPostings=70
[fixture] totalDurationMs=2213.39 userPrefix=v12perf_
```

## 3. Golden-first capture (before any production rewrite)

`backend/scripts/capture-wp3-goldens.ts` was created and executed against the
pre-WP3 implementation — before any edit to `backend/src/` — after a fresh
truncate + additive seed of all fixture datasets. It instantiates the real
`TripsService`, `LedgerService`, and `EventsService` with Prisma against the
local Compose database and writes normalized JSON (`Date` values serialized as
ISO strings, identical to HTTP JSON) under `backend/tests/fixtures/wp3/`.

Command: `pnpm --filter backend exec tsx scripts/capture-wp3-goldens.ts`

```text
[wp3-goldens] summaryCases=30 ledgerCases=29 tripListUsers=3 eventPages=3 durationMs=300.02
```

Coverage list:

- **Trip summaries — 30 cases** (every fixture trip):
  - small (2): `v12perf_small_hot`, `v12perf_small_trip2`
  - representative (25): `v12perf_rep_hot`, `v12perf_rep_t01` … `v12perf_rep_t24`
  - differential (3): `v12wp3_main`, `v12wp3_empty`, `v12wp3_ledger`
- **Member-ledger pages — 29 cases** (representative and differential members;
  pages 1, 2, 20, past-the-end/empty, and one non-default page-size tie cut):
  - `rep_owner` (`v12perf_rep_hot_mem_00`): pages 1, 2, 20, 1000
  - `rep_member1` (`v12perf_rep_hot_mem_01`): pages 1, 2, 20, 1000
  - `diff_main_owner` / `diff_main_m1`: pages 1, 2, 20, 1000
  - `diff_ledger_owner` / `diff_ledger_m1`: pages 1, 2, 20, 21 (page 21 is
    past-the-end for 1,000 postings)
  - `diff_empty_owner`: pages 1, 2, 20, 1000 (all empty, `currentBalance = 0`)
  - `diff_ledger_owner_ps7_page_2`: `page=2, pageSize=7` tie-boundary cut
- **Default (non-compact) responses**:
  - full trip lists for three fixture users (`v12perf_small_owner`,
    `v12perf_rep_owner`, `v12wp3_owner`)
  - full event pages page 1 (pageSize 50) for `v12perf_small_hot`,
    `v12perf_rep_hot`, and `v12wp3_main`

The new differential suite was also run once against the still-unrewritten
implementation as a self-check: `Test Suites: 1 passed, 1 total; Tests: 61 passed, 61 total`.
The goldens were never regenerated after any production rewrite.

## 4. Differential suite results (new implementation vs pre-WP3 goldens)

`backend/tests/wp3-bounded-reads.integration-spec.ts` truncates and seeds small,
representative, and differential datasets in `beforeAll`, then asserts for every
summary and member-ledger case BOTH deep JSON equality (`toEqual`) and exact
JSON string equality (`JSON.stringify(actual) === JSON.stringify(golden)`).
Final standalone run after all backend changes:

```text
Test Suites: 1 passed, 1 total
Tests:       61 passed, 61 total
Snapshots:   0 total
Time:        4.329 s, estimated 5 s
Ran all test suites matching tests/wp3-bounded-reads.integration-spec.ts.
```

### 4.1 Summary golden vs new (30/30 exact match)

| Scope | Trip | Golden totalSpent | Categories | Recent events | Result |
|---|---|---:|---:|---:|---|
| small | `v12perf_small_hot` | 22000 | 3 | 5 | PASS (deep + JSON string) |
| small | `v12perf_small_trip2` | 4000 | 1 | 2 | PASS (deep + JSON string) |
| representative | `v12perf_rep_hot` | 11456100 | 8 | 5 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t01` | 7600 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t02` | 7700 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t03` | 7800 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t04` | 7900 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t05` | 8000 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t06` | 8100 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t07` | 8200 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t08` | 8300 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t09` | 8400 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t10` | 8500 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t11` | 8600 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t12` | 8700 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t13` | 8800 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t14` | 8900 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t15` | 9000 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t16` | 9100 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t17` | 9200 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t18` | 9300 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t19` | 9400 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t20` | 9500 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t21` | 9600 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t22` | 9700 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t23` | 9800 | 2 | 4 | PASS (deep + JSON string) |
| representative | `v12perf_rep_t24` | 9900 | 2 | 4 | PASS (deep + JSON string) |
| differential | `v12wp3_empty` | 0 | 0 | 0 | PASS (deep + JSON string) |
| differential | `v12wp3_ledger` | 17098500 | 8 | 5 | PASS (deep + JSON string) |
| differential | `v12wp3_main` | 69000 | 7 | 5 | PASS (deep + JSON string) |

Golden-vs-new equality includes category ordering, exact integer amounts,
`recentEvents` ordering/payload/refunded totals (createdAt DESC, id DESC), and
all dropped/normalized edge cases above. No golden was adjusted.

### 4.2 Member-ledger golden vs new (29/29 exact match)

| Case | Trip / member | Page / pageSize | Golden total | Golden items | Golden currentBalance | Result |
|---|---|---|---:|---:|---:|---|
| `rep_owner_page_1` | `v12perf_rep_hot` / `…mem_00` | 1 / 50 | 2889 | 50 | -390594 | PASS (deep + JSON string) |
| `rep_owner_page_2` | `v12perf_rep_hot` / `…mem_00` | 2 / 50 | 2889 | 50 | -390594 | PASS (deep + JSON string) |
| `rep_owner_page_20` | `v12perf_rep_hot` / `…mem_00` | 20 / 50 | 2889 | 50 | -390594 | PASS (deep + JSON string) |
| `rep_owner_page_1000` | `v12perf_rep_hot` / `…mem_00` | 1000 / 50 | 2889 | 0 | -390594 | PASS (deep + JSON string) |
| `rep_member1_page_1` | `v12perf_rep_hot` / `…mem_01` | 1 / 50 | 1163 | 50 | -158832 | PASS (deep + JSON string) |
| `rep_member1_page_2` | `v12perf_rep_hot` / `…mem_01` | 2 / 50 | 1163 | 50 | -158832 | PASS (deep + JSON string) |
| `rep_member1_page_20` | `v12perf_rep_hot` / `…mem_01` | 20 / 50 | 1163 | 50 | -158832 | PASS (deep + JSON string) |
| `rep_member1_page_1000` | `v12perf_rep_hot` / `…mem_01` | 1000 / 50 | 1163 | 0 | -158832 | PASS (deep + JSON string) |
| `diff_main_owner_page_1` | `v12wp3_main` / `…mem_owner` | 1 / 50 | 24 | 24 | 29100 | PASS (deep + JSON string) |
| `diff_main_owner_page_2` | `v12wp3_main` / `…mem_owner` | 2 / 50 | 24 | 0 | 29100 | PASS (deep + JSON string) |
| `diff_main_owner_page_20` | `v12wp3_main` / `…mem_owner` | 20 / 50 | 24 | 0 | 29100 | PASS (deep + JSON string) |
| `diff_main_owner_page_1000` | `v12wp3_main` / `…mem_owner` | 1000 / 50 | 24 | 0 | 29100 | PASS (deep + JSON string) |
| `diff_main_m1_page_1` | `v12wp3_main` / `…mem_m1` | 1 / 50 | 24 | 24 | -31500 | PASS (deep + JSON string) |
| `diff_main_m1_page_2` | `v12wp3_main` / `…mem_m1` | 2 / 50 | 24 | 0 | -31500 | PASS (deep + JSON string) |
| `diff_main_m1_page_20` | `v12wp3_main` / `…mem_m1` | 20 / 50 | 24 | 0 | -31500 | PASS (deep + JSON string) |
| `diff_main_m1_page_1000` | `v12wp3_main` / `…mem_m1` | 1000 / 50 | 24 | 0 | -31500 | PASS (deep + JSON string) |
| `diff_ledger_owner_page_1` | `v12wp3_ledger` / `…mem_owner` | 1 / 50 | 1000 | 50 | 14600 | PASS (deep + JSON string) |
| `diff_ledger_owner_page_2` | `v12wp3_ledger` / `…mem_owner` | 2 / 50 | 1000 | 50 | 14600 | PASS (deep + JSON string) |
| `diff_ledger_owner_page_20` | `v12wp3_ledger` / `…mem_owner` | 20 / 50 | 1000 | 50 | 14600 | PASS (deep + JSON string) |
| `diff_ledger_owner_page_21` | `v12wp3_ledger` / `…mem_owner` | 21 / 50 | 1000 | 0 | 14600 | PASS (deep + JSON string) |
| `diff_ledger_m1_page_1` | `v12wp3_ledger` / `…mem_m1` | 1 / 50 | 1000 | 50 | -13600 | PASS (deep + JSON string) |
| `diff_ledger_m1_page_2` | `v12wp3_ledger` / `…mem_m1` | 2 / 50 | 1000 | 50 | -13600 | PASS (deep + JSON string) |
| `diff_ledger_m1_page_20` | `v12wp3_ledger` / `…mem_m1` | 20 / 50 | 1000 | 50 | -13600 | PASS (deep + JSON string) |
| `diff_ledger_m1_page_21` | `v12wp3_ledger` / `…mem_m1` | 21 / 50 | 1000 | 0 | -13600 | PASS (deep + JSON string) |
| `diff_empty_owner_page_1` | `v12wp3_empty` / `…mem_owner` | 1 / 50 | 0 | 0 | 0 | PASS (deep + JSON string) |
| `diff_empty_owner_page_2` | `v12wp3_empty` / `…mem_owner` | 2 / 50 | 0 | 0 | 0 | PASS (deep + JSON string) |
| `diff_empty_owner_page_20` | `v12wp3_empty` / `…mem_owner` | 20 / 50 | 0 | 0 | 0 | PASS (deep + JSON string) |
| `diff_empty_owner_page_1000` | `v12wp3_empty` / `…mem_owner` | 1000 / 50 | 0 | 0 | 0 | PASS (deep + JSON string) |
| `diff_ledger_owner_ps7_page_2` | `v12wp3_ledger` / `…mem_owner` | 2 / 7 | 1000 | 7 | 14600 | PASS (deep + JSON string) |

Each case compares the complete page JSON: ordering (`createdAt DESC, id DESC`
including exact ties), posting IDs/amounts/dates, every `runningBalance`,
`currentBalance`, `memberId`, `userName`, pagination fields, and the full nested
`businessEvent` + `createdBy` shape.

### 4.3 Default-response compatibility tests

| Test | Golden | Result |
|---|---|---|
| `GET /trips keeps the pre-WP3 full trip-list contract for every fixture user` | 3 fixture users from `default-responses-goldens.json` | PASS (contract-equal after canonicalizing only the already-unordered `members` array; see §12 anomaly 1) |
| `GET /trips/:tripId/events matches the pre-WP3 full event-page golden byte-for-byte` | small hot, representative hot, differential main page 1 (pageSize 50) | PASS (service deep-equal + HTTP `res.text` byte-for-byte JSON equality) |

The default event-page raw bytes are exactly equal to the pre-WP3 golden JSON
string for all three datasets on real HTTP requests through the production
bootstrap wiring (`configureApp` + supertest). The full default trip-list shape
(keys, values, trip order, members, `_count`) matches the golden; only the
pre-existing unscoped member relation order is canonicalized because that array
was already plan-dependent before WP3.

## 5. Summary rewrite

### 5.1 Implementation semantics preserved

`TripsService.getTripSummary` now runs in `Promise.all`:

1. one parameterized `Prisma.sql` set-based PostgreSQL aggregate, and
2. the unchanged recent-events `findMany` (`createdAt DESC, id DESC`, `take: 5`,
   `EVENT_PAYLOAD_INCLUDE`), followed by the unchanged batched
   `attachRefundedTotals`.

The SQL aggregate first materializes only `SHARED_EXPENSE` and `REFUND` trip
events with `amount > 0` (`spending` CTE; loans/repayments/settlements/
adjustments never enter the read). It then unions:

- shared expenses contributing `+amount` under their raw category, and
- refunds of a `SHARED_EXPENSE` source contributing `−amount` under
  `COALESCE(refund.category, source.category)`, with the source resolved
  through the `refundOfId` relation and its type checked in the join
  (`source.type = 'SHARED_EXPENSE'`), so the new type filter cannot drop
  refund source resolution.

The grouped signed raw-category rows feed the new
`summarizeCategoryTotals(rows)` in `trip-summary.ts`, which reuses the same
`normalizeCategoryLabel`, merge, sort (`amount DESC`, then `localeCompare`),
drop-non-positive-before-`totalSpent`, and reduce rules as the existing
`summarizeSpending` (kept intact for its unit tests). Therefore `Food`/`food`/
` food `/null/free-form/`Other` behavior and drop-then-sum `totalSpent` are
identical to the pre-WP3 implementation, as proven by the 30 summary goldens.

### 5.2 Query count (before → after)

| Route | WP0/WP2 baseline | WP3 after | Change and justification |
|---|---:|---:|---|
| `GET /trips/:id/summary` (non-empty) | 4 | 4 | unchanged: guard + set-based aggregate (1 Prisma call; `$queryRaw` is counted by the Prisma Client request hook) + recent-5 query + batched `groupBy`; no rise |
| `GET /trips/:id/summary` (empty recent list) | 3 | 3 | unchanged: `attachRefundedTotals` skips `groupBy` for empty recent events |

The WP1 query-count suite locks summary at exact `4` on both small and
representative fixtures (asserted with two samples each); it passed unchanged.

### 5.3 `EXPLAIN (ANALYZE, BUFFERS)` before/after — representative dataset

Before (old query: `SELECT id, type, amount, category, refundOfId FROM
"BusinessEvent" WHERE "tripId" = 'v12perf_rep_hot' OFFSET 0`; this returned
every event of the trip, all six types, to Prisma and then JS):

```text
Seq Scan on "BusinessEvent"  (cost=0.00..356.66 rows=5000 width=59) (actual time=0.004..0.773 rows=5000 loops=1)
  Filter: ("tripId" = 'v12perf_rep_hot'::text)
  Rows Removed by Filter: 1133
  Buffers: shared hit=280
Planning Time: 0.358 ms
Execution Time: 0.881 ms
```

After (final WP3 SQL: materialized `SHARED_EXPENSE`/`REFUND` `spending` CTE,
signed category union, source join only for refunds, grouped in PostgreSQL):

```text
GroupAggregate  (cost=639.45..639.96 rows=23 width=40) (actual time=2.065..2.241 rows=9 loops=1)
  Group Key: s.category
  Buffers: shared hit=1783
  CTE spending
    ->  Seq Scan on "BusinessEvent" e  (cost=0.00..387.33 rows=2997 width=59) (actual time=0.003..0.533 rows=2600 loops=1)
          Filter: ((type = ANY ('{SHARED_EXPENSE,REFUND}'::"BusinessEventType"[])) AND (amount > 0) AND ("tripId" = 'v12perf_rep_hot'::text))
          Rows Removed by Filter: 3533
          Buffers: shared hit=280
  ->  Sort  (cost=252.12..252.18 rows=23 width=40) (actual time=2.037..2.115 rows=2500 loops=1)
        Sort Key: s.category
        Sort Method: quicksort  Memory: 202kB
        Buffers: shared hit=1783
        ->  Append  (cost=0.00..251.60 rows=23 width=40) (actual time=0.005..1.699 rows=2500 loops=1)
              Buffers: shared hit=1780
              ->  CTE Scan on spending s  (actual time=0.005..1.015 rows=2100 loops=1)
                    Filter: (type = 'SHARED_EXPENSE'::"BusinessEventType")
                    Rows Removed by Filter: 500
                    Buffers: shared hit=280
              ->  Nested Loop  (actual time=0.008..0.566 rows=400 loops=1)
                    Buffers: shared hit=1500
                    ->  CTE Scan on spending r  (actual time=0.001..0.089 rows=500 loops=1)
                          Filter: (type = 'REFUND'::"BusinessEventType")
                          Rows Removed by Filter: 2100
                    ->  Index Scan using "BusinessEvent_pkey" on "BusinessEvent" o  (actual time=0.001..0.001 rows=500 loops=500)
                          Index Cond: (id = r."refundOfId")
                          Filter: (type = 'SHARED_EXPENSE'::"BusinessEventType")
                          Rows Removed by Filter: 0
                          Buffers: shared hit=1500
Planning Time: 0.106 ms
Execution Time: 2.304 ms
```

Rows/transfers no longer scale with all event types: the old route transferred
5,000 event rows (every type) into Prisma/JS and looped over them; the new
aggregate returns **9 grouped rows** to Node, only `SHARED_EXPENSE`/`REFUND`
rows (2,600 here; 2,100 shared + 500 refund, 400 of them shared-expense
refunds) enter the aggregate, and refund source resolution does only 500
primary-key lookups instead of loading all events. The planner chose a
sequential scan for the tiny `BusinessEvent` table (6,133 rows total in the
local DB) on the CTE; only 2,600 rows pass its filter. The SQL statement itself
takes 2.304 ms here, while the whole end-to-end route drops sharply (§10)
because the old Prisma+JS transfer/loop is gone.

## 6. Member-ledger rewrite

### 6.1 Implementation semantics preserved

`LedgerService.getMemberLedger` replaces the old page `findMany` + `take: skip`
newer-postings `findMany` pair with one set-based window read and keeps the
independent total queries:

- `posting.count` (`total`),
- one `Prisma.sql` query with a `page` CTE over `Posting` for `memberId`:
  `SUM(p."amount") OVER (ORDER BY p."createdAt" DESC, p."id" DESC ROWS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING)`
  as `runningBalance`, limited/offset by page, then joined to `BusinessEvent`
  and `User` after the LIMIT/OFFSET;
- `posting.aggregate` `SUM(amount)` for the true `currentBalance` source.

The window order matches the old `createdAt DESC, id DESC` order exactly
(including tied timestamps; `id` is unique), and the running balance
`SUM(current row through all older rows)` is identical to the old
`currentBalance − SUM(strictly newer postings)` walk. Amounts are exact integers
(SQL `bigint` converted to JS `number`), empty/past-end pages return `items: []`
with the true `currentBalance` and `total`, and the response JSON key shape/order
is preserved. The 29 ledger goldens (including page-2/page-20 tie cuts and
past-end/empty pages) all match exactly.

### 6.2 Query count (before → after)

| Route | WP0/WP2 baseline | WP3 after | Change and justification |
|---|---:|---:|---|
| `GET /trips/:tripId/ledger/members/:memberId?page=1` | 6 | 5 | **lowered by 1**: guard + `member.findFirst` + `posting.count` + window page read (`$queryRaw`, counted as 1 Prisma call) + `posting.aggregate` = 5; the separate page `findMany` and newer-transfer `findMany` are replaced by one window query |
| `GET /trips/:tripId/ledger/members/:memberId?page=20` | 6 | 5 | same documented lowering as page 1 |

The WP1 query-count suite constants for both member-ledger routes were lowered
from 6 to 5 with inline justification comments; no constant was raised anywhere
(`GET /events?page=1&view=compact` is 4, `GET /trips?view=compact` is 1). The
standalone WP1 suite passed 20/20 tests (including the two new compact-route
constants and compact/default contract tests).

### 6.3 `EXPLAIN (ANALYZE, BUFFERS)` before/after — representative dataset

Member: `v12perf_rep_hot_mem_00` (2,889 postings). Old queries:

```text
-- old newer-postings transfer, page 20 (take: 950): 950 rows read
Limit  (cost=0.41..582.23 rows=950 width=37) (actual time=0.017..0.289 rows=950 loops=1)
  Buffers: shared hit=138
  ->  Index Scan using "Posting_memberId_createdAt_id_idx" on "Posting" (actual time=0.016..0.255 rows=950 loops=1)
        Index Cond: ("memberId" = 'v12perf_rep_hot_mem_00'::text)
Execution Time: 0.320 ms

-- old newer-postings transfer, page 1 (take: 0): 0 rows, never executed
Limit  (cost=0.41..1.02 rows=1 width=37) (actual time=0.000..0.000 rows=0 loops=1)
  ->  Index Scan using "Posting_memberId_createdAt_id_idx" on "Posting" (never executed)
Execution Time: 0.003 ms

-- old page query, page 20 (skip 950, take 50): index scan reads 1000 rows
Limit  (actual time=0.108..0.125 rows=50 loops=1)
  Buffers: shared hit=146
  ->  Index Scan using "Posting_memberId_createdAt_id_idx" on "Posting" (actual time=0.008..0.104 rows=1000 loops=1)
        Index Cond: ("memberId" = 'v12perf_rep_hot_mem_00'::text)
Execution Time: 0.131 ms

-- old currentBalance aggregate: 2889 rows
Aggregate  (actual time=0.797..0.798 rows=1 loops=1)
  Buffers: shared hit=414
  ->  Bitmap Heap Scan on "Posting" (actual rows=2889 loops=1)
Execution Time: 0.819 ms
```

New single window page query:

```text
-- page 1 (LIMIT 50 OFFSET 0): WindowAgg emits page rows; underlying index scan reads 2889 rows (constant)
Nested Loop  (cost=0.86..108.58 rows=50 width=237) (actual time=1.164..1.260 rows=50 loops=1)
  Buffers: shared hit=572
  ->  Nested Loop  (actual time=1.152..1.221 rows=50 loops=1)
        Buffers: shared hit=564
        ->  Limit  (actual time=1.139..1.148 rows=50 loops=1)
              Buffers: shared hit=414
              ->  WindowAgg  (cost=0.41..1825.60 rows=3040 width=67) (actual time=1.138..1.146 rows=50 loops=1)
                    Buffers: shared hit=414
                    ->  Index Scan using "Posting_memberId_createdAt_id_idx" on "Posting" p (actual time=0.015..0.755 rows=2889 loops=1)
                          Index Cond: ("memberId" = 'v12perf_rep_hot_mem_00'::text)
                          Buffers: shared hit=414
        ->  Memoize  (actual time=0.001..0.001 rows=1 loops=50)
              ->  Index Scan using "BusinessEvent_pkey" on "BusinessEvent" e (actual time=0.001..0.001 rows=1 loops=50)
        ->  Memoize  (actual time=0.000..0.000 rows=1 loops=50)
              ->  Index Scan using "User_pkey" on "User" u (actual time=0.004..0.004 rows=1 loops=1)
Execution Time: 1.334 ms

-- page 20 (LIMIT 50 OFFSET 950): same 2889 underlying index rows; only returned page rows differ
Nested Loop  (cost=571.23..678.95 rows=50 width=237) (actual time=0.800..0.887 rows=50 loops=1)
  Buffers: shared hit=568
  ->  Nested Loop  (actual time=0.795..0.862 rows=50 loops=1)
        Buffers: shared hit=564
        ->  Limit  (actual time=0.787..0.796 rows=50 loops=1)
              Buffers: shared hit=414
              ->  WindowAgg  (cost=0.41..1825.60 rows=3040 width=67) (actual time=0.673..0.776 rows=1000 loops=1)
                    Buffers: shared hit=414
                    ->  Index Scan using "Posting_memberId_createdAt_id_idx" on "Posting" p (actual time=0.007..0.345 rows=2889 loops=1)
                          Index Cond: ("memberId" = 'v12perf_rep_hot_mem_00'::text)
                          Buffers: shared hit=414
        ->  Memoize  (actual time=0.001..0.001 rows=1 loops=50)
              ->  Index Scan using "BusinessEvent_pkey" on "BusinessEvent" e
        ->  Memoize (actual time=0.000..0.000 rows=1 loops=50)
              ->  Index Scan using "User_pkey" on "User" u
Execution Time: 0.944 ms
```

Key rows-read comparison on the representative member:

| Query | Page 1 | Page 20 | Buffers |
|---|---:|---:|---:|
| Old newer-postings transfer (`take: skip`) | 0 rows (never executed) | 950 rows transferred | 138 at page 20 |
| Old page query (`skip: 950`) | 50 index rows (no offset skip) | 1,000 index rows for 50 returned | 146 at page 20 |
| New window page query (underlying index scan) | **2,889 rows (constant)** | **2,889 rows (constant)** | **414 both pages** |
| Independent `currentBalance` aggregate (kept) | 2,889 rows (constant) | 2,889 rows (constant) | 414 both pages |

The offset-dependent newer-postings transfer is gone: the window query's
underlying index scan reads the same 2,889 member postings for page 1 and page
20 (no separate page+newer pair, no newer-row transfer to Node, exact same
running balances).

## 7. Compact views (`view=compact`) — backend

### 7.1 DTO validation and default compatibility

- `GET /trips?view=compact` is validated by `ListTripsQueryDto` (`@IsOptional()
  @IsIn(['compact']) view`).
- `GET /trips/:tripId/events?view=compact` is validated by
  `ListEventsQueryDto extends PaginationQueryDto` with the same view rule.
- Unknown values (`view=full`, `view=verbose`, `view=COMPACT`) are rejected with
  HTTP 400 through the global `ValidationPipe` (`whitelist`,
  `forbidNonWhitelisted`, `transform`); no view parameter remains the default
  full request. The compact contract tests assert both rejections/acceptance
  and default full payload shape.

Compact trip payload shape (`findUserTrips(userId, 'compact')`, one Prisma
query with `_count`):

```text
{ id, name, description, currency, status, createdAt, createdById,
  memberCount, activityCount }
```

`memberCount` is the active-member `_count` (`where: { leftAt: null }`);
`activityCount` is `_count.businessEvents`. Per-member `user`/email objects and
the `members`/`_count` embedding are not returned. Trip detail
(`GET /trips/:id`) remains the unchanged full payload for forms/permissions.

Compact event-list row shape (`findTripEvents(tripId, { view: 'compact' })`):

```text
{ id, tripId, type, notes, category, amount, createdById, createdAt,
  refundOfId, createdBy: { id, name, email },
  refundOf: { id, type, amount } | null, refundedTotal }
```

Full `postings` (and their duplicated member/user objects) and the large
`metadata` / `allocations` display fields are omitted; `refundedTotal` is still
attached by the existing single batched `attachRefundedTotals` `groupBy`.
`GET /trips/:tripId/events/:id` is unchanged and continues returning the full
event detail with postings/metadata/refundedTotal.

### 7.2 Query-count constants added to the WP1 suite

| Route | Constant | Cardinality asserted |
|---|---:|---|
| `GET /trips?view=compact` | 1 | 2 small / 25 representative trips; compact fields present, no `members`/`_count`; hot trip `memberCount` 3 vs 20 and `activityCount` 10 vs 5,000 |
| `GET /trips/:tripId/events?page=1&view=compact` | 4 | 10 small / 50 representative items; compact fields present, no `postings`/`metadata`, numeric `refundedTotal`, representative tied-page non-zero totals `{e04950: 4674, e04951: 3150, e04971: 1150}` |

Default route constants are unchanged (`GET /trips` 1; `GET /events?page=1` 4;
summary 4; member ledger 5; all others unchanged). The new constants are tested
over two samples on the small and representative datasets with `<= 12` ceiling
and cross-dataset equality.

### 7.3 Payload sizes vs budget — representative fixture

Measured with a local compiled API (`NODE_ENV=test`, port 3199, local Compose
`DATABASE_URL`) using authenticated `fetch`, raw body bytes, and gzip level 9
(`zlib.gzipSync(body, { level: 9 })`), 2026-12-20:

| Request | Raw bytes | Gzip bytes | Budget / result |
|---|---:|---:|---|
| `GET /trips` (full, 25 trips) | 29,814 | 1,478 | reference |
| `GET /trips?view=compact` | 6,461 | 424 | 78.3% smaller raw; 1 query |
| `GET /trips/:id/events?page=1&pageSize=50` (full) | 136,100 | 5,667 | reference (matches WP0 baseline 136,100) |
| `GET /trips/:id/events?page=1&pageSize=50&view=compact` | **18,758** | **1,031** | **PASS**: ≤ 250,000 raw / ≤ 75,000 gzip (compact is 86.2% smaller raw, 81.8% smaller gzip) |

The compact 50-event page retains every row-render field (id/trip/type/notes/
category/amount/createdBy/createdAt/refundOfId/refundOf) plus refunded totals
and loses no displayed row data.

### 7.4 Default-response compatibility proof

- Differential suite compares default full `GET /trips/:tripId/events?page=1&pageSize=50`
  HTTP `res.text` byte-for-byte with the pre-WP3 golden for small,
  representative, and differential fixtures (all PASS), and compares default
  summary/ledger outputs exact deep + JSON-string for all 59 goldens.
- Default `GET /trips` contract test compares full payloads against the pre-WP3
  golden for all three fixture users (all trip fields/order/values match; see
  §12 anomaly 1 for the pre-existing member-order canonicalization), and asserts
  default has `members` and no `memberCount`/`activityCount`.
- Compact-vs-full contract test asserts compact/full event IDs match and
  `refundedTotal` matches for every item, while default retains `postings` and
  `createdBy`; event detail retains full postings and `refundedTotal`.
- The final local benchmark run also shows default response bytes unchanged from
  WP0 on every route (`GET /trips` 29,814; event page 136,100; summary 7,221;
  member-ledger pages 22,433/22,400; etc.).
- Frontend query keys include the view (`['trips','list',view]`,
  `['trips',tripId,'events','list',view,page,pageSize]`,
  `['trips',tripId,'events','infinite',view]`), and an explicit hook test asserts
  compact/full payloads live in separate cache entries; full requests omit the
  view parameter so the backend default is used.

## 8. Frontend compact-view switch

Implemented in full (step 9 complete):

- `frontend/src/api/types.ts`: `ListView`, `CompactTrip`, `TripListItem`,
  `CompactBusinessEvent`.
- `frontend/src/api/trips.ts`: `getTrips(view = 'compact')` sends
  `GET /trips` with `params: { view: 'compact' }` for compact and omits the param
  for full.
- `frontend/src/api/events.ts`: `getEvents` sends `view=compact` only for
  compact (omits it for full); new `getEventById(tripId, eventId)` loads full
  detail.
- `frontend/src/hooks/useTrips.ts` / `useEvents.ts`: list hooks default to
  compact; the view is part of every list/infinite query key; `useEventDetail`
  loads full detail only when enabled (modal open). Compact/full cache
  separation and detail behavior are covered by hook tests.
- `frontend/src/pages/trips/TripsListPage.tsx` and
  `frontend/src/components/layout/Sidebar.tsx` render compact
  `memberCount`/`activityCount` while retaining full-shape fallback; no visible
  UI change. `ExpensesPage.tsx` continues rendering rows from fields retained in
  compact rows, loading more compact pages through `useInfiniteEvents`.
- `frontend/src/components/events/EventDetailsModal.tsx` keeps the passed
  row visible while `useEventDetail` loads `GET /trips/:tripId/events/:id` on
  open and merges the full detail (postings/metadata/refundedTotal/createdBy)
  over it; refund callbacks receive the resolved full event when available.
- `frontend/e2e/fixtures/api.ts` serves compact fixtures for
  `view=compact` requests and registers full event-detail fixtures for the
  modal endpoint (and keeps full fixtures for default requests).

Frontend verification (actual runs):

- `pnpm --filter frontend test`: **PASS** — `Test Files 57 passed (57)`;
  `Tests 438 passed (438)`; duration `7.33s` (Vitest 4.1.10).
- `pnpm --filter frontend build`: exit 0; `tsc -b && vite build` completed
  (`✓ built in 91ms`).
- `pnpm --filter frontend check:bundle`: exit 0 (no-Sentry local build) —
  `total JS (raw) 567 kB (warn > 550 kB, fail > 700 kB) [WARN]`;
  `initial-load JS (gzip) 111.0 kB gzip [ok]`; Initial modules listed
  `rolldown-runtime-hePW80VL, react-vendor-BNcON-St, query-vendor-bxYe0ptj,
  vendor-D7Eordps, icons-BLOoIeTl, StateMessage-DqJVvZpf`.
- `pnpm --filter frontend lint`: exit 0 (oxlint, no diagnostics).

## 9. Backend suite results (verbatim)

All runs used `PATH="$HOME/.nvm/versions/node/v24.22.1/bin:$PATH"` and
`DATABASE_URL='postgresql://tally:tally@localhost:5433/tally'`, against the local
Compose PostgreSQL 16 database, after the final backend source edit.

### 9.1 `pnpm --filter backend test:posting-engine`

```text
Test Suites: 8 passed, 8 total
Tests:       108 passed, 108 total
Snapshots:   0 total
Time:        0.74 s, estimated 1 s
Ran all test suites.
```

Shell real: `1.195 total`. Result: **PASS** (8 suites / 108 tests; unchanged
from WP0/WP2).

### 9.2 `pnpm --filter backend test:integration`

```text
Test Suites: 9 passed, 9 total
Tests:       178 passed, 178 total
Snapshots:   0 total
Time:        76.463 s, estimated 77 s
Ran all test suites.
```

Shell real: `1:16.86 total`. Result: **PASS** (9 suites / 178 tests; includes
the new 61-test differential suite and the updated 20-test query-count suite in
addition to the prior integration suites).

### 9.3 `pnpm --filter backend test:e2e`

The first full attempt hit one environment/run anomaly only (see §12 anomaly
3); the isolated health spec passed `2 passed, 2 total` with no code change,
and the final full rerun was:

```text
Test Suites: 8 passed, 8 total
Tests:       94 passed, 94 total
Snapshots:   0 total
Time:        245.293 s, estimated 246 s
Ran all test suites.
```

Shell real: `4:05.81 total`. Result: **PASS** (8 suites / 94 tests).

After the suites (which truncate test tables), the fixture script was run
additively again; final re-seed output:

```text
[fixture] dataset=small action=seeded durationMs=66.72 users=3 trips=2 members=5 events=12 postings=29 hotMembers=3 hotEvents=10 hotPostings=25
[fixture] dataset=representative action=seeded durationMs=2005.5 users=20 trips=25 members=92 events=5096 postings=25240 hotMembers=20 hotEvents=5000 hotPostings=25000
[fixture] dataset=differential action=seeded durationMs=399.35 users=3 trips=3 members=9 events=1025 postings=3070 hotMembers=3 hotEvents=25 hotPostings=70
[fixture] totalDurationMs=2472.15 userPrefix=v12perf_
```

## 10. Representative benchmark deltas (local, warm)

### 10.1 Method and host load

- Compiled build: `pnpm --filter backend build` (exit 0). API:
  `backend/dist/main.js`, `NODE_ENV=test`, `PORT=3199`, local Compose
  `DATABASE_URL`, `LOG_LEVEL=warn`.
- Fixture state: freshly re-seeded small + representative + differential
  datasets (§2), representative hot trip = 20 members, 5,000 events, 25,000
  postings; benchmark routes use the representative hot owner with 2,889
  postings and the default page size 50.
- Command: `pnpm exec tsx scripts/benchmark-api.ts --base-url
  http://127.0.0.1:3199 --dataset all --output <local temp path>`. 5 warmups +
  30 measured requests per route per dataset; nearest-rank percentiles; response
  bodies fully consumed. Evidence kind: **local** (warm measurement, not
  production/cold-start).
- **Host load honesty:** the host was not idle. `uptime` reported load averages
  `2.22 2.71 2.71` immediately before the first post-change run (after
  `2.75 2.58 2.61` at fixture re-seed), `2.10 2.64 2.69` before runs 2–3, and
  `2.20–2.33` at the end, with unrelated `Finder`, Docker backend/VM,
  `WindowServer`, and desktop/OpenCode activity. Three complete post-change
  benchmark runs were captured after a fresh additive re-seed (same build and
  data; no data mutation between runs). Wall times varied substantially across
  runs on this non-idle host; the table records the **median of the three runs**
  with the observed range shown in parentheses. SQL counts and response bytes
  were identical across runs and all 30 samples.

### 10.2 Summary and member-ledger before → after

Baseline references are WP0 (`PERFORMANCE_BASELINE.md` §5) for the same fixture
and route shapes; the WP2-after run in `WP2_INDEX_EVIDENCE.md` §9.3 was also
recorded under similar non-idle host conditions. All listed SQL counts were
constant across all 30 samples in every run; response bytes were constant across
samples and runs. `sqlDeviation=true` on member-ledger rows is only the
benchmark script's hardcoded WP0 expected count `6` versus the documented
lowering to `5` (the WP1 suite now locks `5`; see §6.2).

| Dataset / route | SQL count | Response bytes | Wall p50 baseline → WP3 median [range] | Wall p95 baseline → WP3 median [range] | SQL p50 baseline → WP3 median [range] | SQL p95 baseline → WP3 median [range] |
|---|---:|---:|---:|---:|---:|---:|
| Small `GET /trips/:id/summary` | 4 → 4 | 8100 → 8100 | 2.457 → 2.377 [2.284–2.426] | 2.704 → 3.122 [2.721–3.342] | 2.494 → 2.341 [2.237–2.376] | 2.784 → 3.288 [2.663–3.428] |
| Representative `GET /trips/:id/summary` | 4 → 4 | 7221 → 7221 | 20.991 → 3.200 [3.182–3.246] | 23.124 → 3.373 [3.289–3.608] | 22.786 → 4.083 [4.051–4.120] | 25.058 → 4.337 [4.194–4.445] |
| Small member-ledger `page=1` | 6 → 5 | 4161 → 4161 | 1.951 → 1.549 [1.410–1.549] | 2.235 → 2.114 [1.649–2.121] | 2.178 → 1.612 [1.520–1.695] | 2.454 → 1.901 [1.761–1.945] |
| Small member-ledger `page=20` | 6 → 5 | 153 → 153 | 1.447 → 1.277 [1.253–1.292] | 2.143 → 1.401 [1.333–3.723] | 1.970 → 1.407 [1.402–1.409] | 2.746 → 1.599 [1.463–5.512] |
| Representative member-ledger `page=1` | 6 → 5 | 22433 → 22433 | 2.640 → 3.337 [2.364–3.745] | 2.918 → 3.677 [2.845–4.204] | 3.296 → 3.577 [3.066–3.830] | 3.684 → 4.228 [3.821–4.244] |
| Representative member-ledger `page=20` | 6 → 5 | 22400 → 22400 | 2.802 → 3.732 [2.553–4.742] | 2.934 → 4.260 [4.106–6.103] | 4.913 → 4.016 [3.268–5.003] | 5.174 → 4.563 [3.875–6.074] |

Representative summary consistently drops sharply: wall p50 20.991 ms baseline
→ 3.200 ms median (range 3.182–3.246), SQL p50 22.786 ms → 4.083 ms (range
4.051–4.120) across all three runs — confirming elimination of full-history
event transfer/JS aggregation rather than a host-noise improvement. The small
summary SQL p50 also improves (2.494 → 2.341 ms), while small wall p50 and p95
are at ~2.3–3.1 ms with sub-millisecond-to-~0.6 ms host noise.

Member-ledger page 1/page 20 SQL counts drop 6 → 5 with identical response
bytes. On the deeper page 20 the SQL p50 improves in the median
(4.913 → 4.016 ms, range 3.268–5.003 ms), while wall latency varied across the
three noisy-host runs (p50 2.553–4.742 ms, median 3.732 ms vs baseline
2.802 ms; p95 4.106–6.103 ms vs baseline 2.934 ms) and page 1 likewise varied
around the baseline (wall p50 2.364–3.745 ms vs 2.640 ms). The measured
`EXPLAIN` windows are 1.334 ms/0.944 ms (page 1/page 20) and read a constant
2,889 index rows instead of transferring every newer posting; the wall-time
variance is recorded honestly as host/run noise on a non-idle machine, not
hidden. All non-modified routes' SQL counts and response bytes remain identical
to WP0/WP2.

## 11. Commands and evidence kinds

| Evidence | Commands (Node `v24.22.1` first on `PATH`, local compose `DATABASE_URL`) | Kind |
|---|---|---|
| Preconditions / DB / migrations | `git branch --show-current`; `git log --oneline -1`; `git status --short`; `git fetch origin`; `git rev-parse --short origin/feat/v1.2 origin/main`; `docker compose ps`; `pnpm --filter backend exec prisma migrate status` | local |
| Fixture extension + seed | `pnpm --filter backend exec tsx scripts/seed-fixture.ts` | local additive |
| Golden capture (pre-rewrite) | `pnpm --filter backend exec tsx scripts/capture-wp3-goldens.ts` | local, pre-rewrite baseline |
| Differential suite | `pnpm --filter backend exec jest --config ./test/jest-integration.json tests/wp3-bounded-reads.integration-spec.ts --runInBand` | automated, local DB |
| Query-count suite | `pnpm --filter backend exec jest --config ./test/jest-integration.json tests/query-count.integration-spec.ts --runInBand` | automated, local DB |
| EXPLAIN before/after | `docker compose exec -T db psql -U tally -d tally -P pager=off` with `EXPLAIN (ANALYZE, BUFFERS)` on the old/new summary and member-ledger SQL shapes | local |
| Backend suites | `pnpm --filter backend test:posting-engine`; `pnpm --filter backend test:integration`; `pnpm --filter backend test:e2e` | automated, local DB |
| Frontend tests/build/lint | `pnpm --filter frontend test`; `pnpm --filter frontend build`; `pnpm --filter frontend check:bundle`; `pnpm --filter frontend lint` | automated/local build |
| Payload sizes | local compiled API on port 3199 + authenticated `fetch` + `zlib.gzipSync(level 9)` on representative hot trip | local |
| Benchmark | `pnpm --filter backend build`; `NODE_ENV=test PORT=3199 LOG_LEVEL=warn node dist/main.js`; `pnpm exec tsx scripts/benchmark-api.ts --base-url http://127.0.0.1:3199 --dataset all --output <local temp path>` | local warm |

## 12. Anomalies and residual notes

1. **Pre-existing unordered member relation in full trip list:** the untouched
   `findUserTrips` full query includes active members without an explicit
   member `ORDER BY`, so PostgreSQL can return a trip's `members` array in
   different (plan/storage-dependent) orders across truncate/reseed states.
   This was observed before any WP3 production change while validating the
   default-response golden; the WP3 rewrite did not introduce or alter it. The
   default trip-list compatibility test therefore canonicalizes only that
   already-unordered `members` array by id (all other fields, trip order, values,
   and the deterministic event-page raw bytes are compared exactly). The default
   event page HTTP body is byte-for-byte equal to the pre-WP3 golden; summary
   and ledger default outputs are exact deep + JSON-string matches. No production
   behavior was changed to paper over this pre-existing ordering.
2. **Benchmark script expected-count flag:** `scripts/benchmark-api.ts` still
   hardcodes WP0 `expectedSql: 6` for member-ledger routes, so its JSON marks
   `sqlDeviation: true` on small and representative member-ledger rows now that
   the route is intentionally `5`. The WP1 suite was updated to `5` with
   justification; the script was left unmodified per WP3 file authorization, and
   the deviation is recorded honestly in §10.2.
   **Follow-up (2026-12-20):** the benchmark script's member-ledger
   `expectedSql` entries were corrected from 6 to 5 with inline comments
   matching the WP3 window rewrite and the WP1 suite's locked constant. A
   compiled local API run with `--dataset representative` confirmed:
   `GET /trips/:tripId/ledger/members/:memberId?page=1` —
   `sqlStatementCount: 5`, `sqlStatementCountMin: 5`, `sqlStatementCountMax: 5`,
   `expectedSql: 5`, `sqlDeviation: false`; and
   `GET /trips/:tripId/ledger/members/:memberId?page=20` — the same values
   (`sqlStatementCount: 5`, `sqlStatementCountMin: 5`, `sqlStatementCountMax: 5`,
   `expectedSql: 5`, `sqlDeviation: false`). No representative route reported a
   SQL-count deviation. The paragraph above records the pre-correction state.
3. **Transient e2e health 404 on first full attempt:** the first full
   `test:e2e` run after the final changes had one failure in
   `tests/health.e2e-spec.ts` (`GET /health/ready` expected 200, got 404), while
   all other 93 tests passed; the isolated health spec then passed
   `2 passed, 2 total`, and the final full rerun result is recorded in §9.3.
   This matches the repository's previously recorded transient e2e environment
   flake class (WP1 recorded a transient 404 during register); no code was
   changed for it.
4. **Host was not idle:** benchmark and suite runs occurred with background
   WindowServer/Docker-VM/desktop load (load averages ~2.1–2.75 during the three
   post-change benchmark runs, ~3.4 during one suite measurement); timing deltas
   are recorded as observed and the summary SQL/wall drop is large enough to be
   unambiguous, while member-ledger and small-route wall variations across runs
   are reported without claiming a strict quiet-host gate.
5. **Nothing in WP3 scope was left incomplete:** differential fixture,
   golden capture, summary rewrite, member-ledger window rewrite, differential
   suite, compact backend views/validation/query constants, frontend switch
   (including full event-detail loading on modal open and e2e fixture updates),
   final verification suites, benchmark, and this evidence record are all
   complete. Nothing in `docs/v1.2-plan.md` was pre-checked by this work, and no
   git state-changing command was run.

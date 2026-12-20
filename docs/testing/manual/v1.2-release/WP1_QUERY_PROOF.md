# Query-Count Proof and Batching Regression — Tally v1.2 (WP1)

> **Status:** COMPLETED — 2026-12-20. WP1 of [docs/v1.2-plan.md](../../../v1.2-plan.md)
> §4. Every number below comes from an actual local command or run on the date
> shown. No production service or shared database was touched, and no N+1 was
> manufactured or fixed. Evidence kinds: **automated** (backend Jest suites
> against the local Docker Compose PostgreSQL 16 database) and **local**
> (compiled local API benchmark against the same local database). No
> **emulated**, **live** (deployed stack), or **provider-console** evidence is
> part of this record. No tokens, credentials, emails, answers, notes, request
> bodies, response bodies, or query-parameter values are recorded here.

## 1. State, scope, method, and working tree

### 1.1 Preconditions (actual results)

| Check | Command | Observed result |
|---|---|---|
| Branch | `git branch --show-current` | `feat/v1.2` |
| Branch tip | `git log --oneline -1` | `de6b727 docs: record wp0 completion in the v1.2 plan` |
| Working tree before WP1 | `git status --short` | clean (no output) |
| `origin/main` | `git fetch origin`, then `git log --oneline origin/main -1` | `a6ef4dd Merge pull request #58 from Hirushikanth/Dev` (fetch-only, no local branch changes) |
| Node | `~/.nvm/versions/node/v24.22.1/bin/node --version` | `v24.22.1` (bin directory first on `PATH` for every command; shell default `node` is `v25.8.2`) |
| pnpm | `pnpm --version` | `10.33.2` |

No precondition differed from the WP1 specification.

### 1.2 Local environment and additive data

- **Database:** Docker Compose service `db` only — `postgres:16-alpine`,
  host port `5433`, database `tally`, local compose connection string
  `postgresql://tally:tally@localhost:5433/tally`.
  `docker compose up -d db` reported `Container tally-db-1 Running` (already
  healthy). `DATABASE_URL=<local compose URL> pnpm --filter backend exec prisma
  migrate deploy` found 14 migrations and reported `No pending migrations to
  apply.`; `prisma migrate status` reported `Database schema is up to date!`.
  No schema or production data change was made in WP1.
- **Fixtures:** additive `v12perf_` small and representative datasets
  (`backend/scripts/seed-fixture.ts`, contract in
  `backend/scripts/fixture-contract.ts`). Both datasets already expressed every
  cardinality WP1 needed, so `fixture-contract.ts` was not changed. The only
  fixture-script change is an additive named export of the existing
  `seedDataset` function (no logic or CLI behavior changed) so the regression
  suite can seed and verify the same fixture rows inside `beforeAll`.
- **WP1 authorization fixtures:** the new suite also creates its own additive
  `v12wp1_` users, trips, and members solely for the denied-read authorization
  proof. They are not part of the cardinality datasets.
- **After the suites:** existing integration/e2e suites truncate tables in
  their own setup, so the fixture script was re-run additively afterward
  (§8). The local database was left with the `v12perf_` fixtures available.

### 1.3 Files created/modified (all uncommitted)

| Path | Change | Scope |
|---|---|---|
| `backend/scripts/seed-fixture.ts` | `export` added to existing `seedDataset` function only | additive fixture reuse; no behavior change |
| `backend/tests/query-count.integration-spec.ts` | new integration regression suite (16 tests) | query-count, `attachRefundedTotals`, and authorization-contract regression proof |
| `docs/testing/manual/v1.2-release/WP1_QUERY_PROOF.md` | new evidence record | this document |

No production read service, guard, controller, Prisma schema, migration, or
dependency was modified. `git diff -- backend/src` is empty.

### 1.4 Counting method

The counting unit is **Prisma Client query calls per request**, matching
`PERFORMANCE_BASELINE.md` (request-scoped `AsyncLocalStorage` metrics in
`backend/src/common/observability/query-metrics.ts`, surfaced on the
`x-query-count` response header by the non-production middleware installed by
`configureApp` in `backend/src/main.ts`). The new suite boots the real
`AppModule` with the production `configureApp` wiring and makes real HTTP
requests through `supertest`, so guard queries, service queries, and
`attachRefundedTotals` grouped queries are all counted. Prisma mocks are not
used for the query-count proof.

Each read route is measured:

- two times on the **small** fixture dataset and two times on the
  **representative** fixture dataset (four samples per route; all must equal
  the same exact expected count);
- with the response cardinality asserted separately for both datasets;
- with the ceiling assertion `count <= 12` and a cross-dataset equality
  assertion that fails if the count rises with cardinality.

## 2. Query-count regression inventory

All eleven rows are **Verified bounded** (constant Prisma Client query calls
per request at both cardinalities, within the 12-query ceiling). No route
required a fix (**Fixed:** none), and no row in this read-route matrix is **Not
applicable**. Test names below are from
`backend/tests/query-count.integration-spec.ts`.

| Route | WP0 baseline count | WP1 after count | Disposition | Test that proves it |
|---|---:|---:|---|---|
| `GET /trips` | 1 | 1 | Verified bounded | `read-route query counts` › `GET /trips stays at an exact 1-query constant across small and representative cardinalities` |
| `GET /trips/:id` | 2 | 2 | Verified bounded | `read-route query counts` › `GET /trips/:id stays at an exact 2-query constant across small and representative cardinalities` |
| `GET /trips/:id/summary` | 4 | 4 | Verified bounded | `read-route query counts` › `GET /trips/:id/summary stays at an exact 4-query constant across small and representative cardinalities` |
| `GET /trips/:tripId/events?page=1` | 4 | 4 | Verified bounded | `read-route query counts` › `GET /trips/:tripId/events?page=1 stays at an exact 4-query constant across small and representative cardinalities` |
| `GET /trips/:tripId/events/:id` | 3 | 3 | Verified bounded | `read-route query counts` › `GET /trips/:tripId/events/:id stays at an exact 3-query constant across small and representative cardinalities` |
| `GET /trips/:tripId/members` | 2 | 2 | Verified bounded | `read-route query counts` › `GET /trips/:tripId/members stays at an exact 2-query constant across small and representative cardinalities` |
| `GET /trips/:tripId/ledger/balances` | 4 | 4 | Verified bounded | `read-route query counts` › `GET /trips/:tripId/ledger/balances stays at an exact 4-query constant across small and representative cardinalities` |
| `GET /trips/:tripId/ledger/members/:memberId?page=1` | 6 | 6 | Verified bounded | `read-route query counts` › `GET /trips/:tripId/ledger/members/:memberId?page=1 stays at an exact 6-query constant across small and representative cardinalities` |
| `GET /trips/:tripId/ledger/members/:memberId?page=20` | 6 | 6 | Verified bounded | `read-route query counts` › `GET /trips/:tripId/ledger/members/:memberId?page=20 stays at an exact 6-query constant across small and representative cardinalities` |
| `GET /trips/:tripId/ledger` | 4 | 4 | Verified bounded | `read-route query counts` › `GET /trips/:tripId/ledger stays at an exact 4-query constant across small and representative cardinalities` |
| `GET /trips/:tripId/settlements/suggestions` | 4 | 4 | Verified bounded | `read-route query counts` › `GET /trips/:tripId/settlements/suggestions stays at an exact 4-query constant across small and representative cardinalities` |

Supporting evidence rows:

- Fixture cardinality proof test: `seeds the additive v12perf_ fixtures with
  2-vs-25 parent trips and 10-vs-5,000-event / 3-vs-20-member children`.
- Empty event page regression: `attachRefundedTotals regressions` › `returns an
  empty array and issues no grouped query for an empty events page` (HTTP
  `?page=2` on the small hot trip returns an empty page with 3 queries, i.e. the
  fourth grouped query is skipped).
- Authorization contract proof for the duplicate `trip.findUnique` routes:
  `trip.findUnique candidate — authorization contract proof` › `keeps unknown
  trips, cross-team trips, departed members, and non-members on the identical
  404 with no trip data`.

## 3. Cardinality evidence

### 3.1 Fixture row counts (asserted inside the suite)

Measured from the seeded local database and asserted in `beforeAll`/the
cardinality test:

| Dataset | Test user active trips | Hot trip active members | Hot trip business events | Hot trip postings | Hot-trip owner member postings |
|---|---:|---:|---:|---:|---:|
| `small` (`v12perf_small*`) | 2 | 3 | 10 | 25 | 9 |
| `representative` (`v12perf_rep*`) | 25 | 20 | 5,000 | 25,000 | 2,889 |

### 3.2 Per-route result cardinality checked in the same test as the count

| Route | Small observed result | Representative observed result | Count (both) |
|---|---|---|---:|
| `GET /trips` | 2 trips | 25 trips | 1 |
| `GET /trips/:id` | 3 included active members; `_count.businessEvents = 10` | 20 included active members; `_count.businessEvents = 5,000` | 2 |
| `GET /trips/:id/summary` | 5 recent events; 10 spending events read internally | 5 recent events; 5,000 spending events read internally | 4 |
| `GET /trips/:tripId/events?page=1` | 10 items, `total = 10` | 50 items, `total = 5,000` | 4 |
| `GET /trips/:tripId/events/:id` | 1 event with postings | 1 event with postings | 3 |
| `GET /trips/:tripId/members` | 3 members | 20 members | 2 |
| `GET /trips/:tripId/ledger/balances` | 3 balances, `totalSum = 0` | 20 balances, `totalSum = 0` | 4 |
| `GET /trips/:tripId/ledger/members/:memberId?page=1` | 9 items, `total = 9` | 50 items, `total = 2,889` | 6 |
| `GET /trips/:tripId/ledger/members/:memberId?page=20` | 0 items (beyond last page), `total = 9` | 50 items, `total = 2,889` | 6 |
| `GET /trips/:tripId/ledger` | 25 items, `total = 25` | 50 items, `total = 25,000` | 4 |
| `GET /trips/:tripId/settlements/suggestions` | suggestions computed from 3 active members | suggestions computed from 20 active members | 4 |

The 1-vs-many parent check is user 2 trips vs 25 trips through `GET /trips`
(1 query in both); the 1-vs-many children checks are hot trip 10 vs 5,000
events through summary/events/event detail/trip ledger, 3 vs 20 active members
through members/detail/balances/member ledger/suggestions, and 25 vs 25,000
trip postings through trip ledger. No count rises with any of these
cardinalities.

## 4. `attachRefundedTotals` regression cases

All three cases pass against the real database; the `groupBy` spy wraps the
real `PrismaService` delegate (one call, never one per row).

| Case | Test | Observed amounts and grouped-query behavior |
|---|---|---|
| Empty events page | `returns an empty array and issues no grouped query for an empty events page` | `attachRefundedTotals(prisma, [])` resolves `[]` with `groupBy` called 0 times; HTTP `GET /trips/v12perf_small_hot/events?page=2` returns `items: []`, `total: 10` and **3** client queries (guard + count + empty page `findMany`, no grouped query). |
| Mixed refund sources on one page | `attaches refunded totals for a page mixing shared-expense and loan refund sources with one grouped query` | Small hot-trip page 1 has 10 events and **4** client queries (one grouped query). Shared-expense source `…_e0` (amount 12,000) is refunded by `…_e3` (3,000) and `…_e9` (2,000) → `refundedTotal = 5,000`; loan source `…_e2` (amount 5,000) is refunded by `…_e8` (2,000) → `refundedTotal = 2,000`; refund rows and `…_e7` have `refundedTotal = 0`. Direct call on the 10 fetched events calls `groupBy` once and returns the same totals. |
| Full 50-event page with tied timestamps | `attaches refunded totals across a full 50-event page with tied timestamps using one grouped query` | Representative hot-trip page 1 has 50 items on 10 tied timestamps and **4** client queries (one grouped query). Block-99 sources: `v12perf_rep_hot_e04950` → 4,674 (two refunds of 2,337), `…_e04951` → 3,150 (two refunds of 1,575), loan `…_e04971` → 1,150; refund rows `…_e04982`–`…_e04986` and the other 44 items are 0. Only those three non-zero totals exist. Direct call on the 50 fetched events calls `groupBy` once with identical amounts. |

## 5. Duplicate `trip.findUnique` decision (one decision per route)

All three routes run after `TripReadGuard` (active-membership `member.findUnique`)
and execute `trip.findUnique({ where: { id: tripId }, select: { id: true } })`,
using only `if (!trip) throw new NotFoundException('Trip not found')`.
None of the handlers reads trip currency or any other trip field from this
lookup.

**Decision for all three: KEEP (Verified bounded).** The lookup is
existence-only and HTTP-redundant, but removing it would change a covered
direct-service contract: `backend/tests/ledger-settlements.spec.ts` mocks
`prisma.trip.findUnique` to `null` and asserts `NotFoundException` for
`getTripBalances('invalid-trip')` and `getTripLedger('missing-trip')`. Those
existing unit tests run in `test:posting-engine`; WP1 must keep every existing
suite green and must not delete or weaken authorization/existence contracts to
shave a query. Keeping the lookup preserves both the service-level contract and
the uniform HTTP denied-read behavior.

| Route | Shared code path | Decision | Deciding evidence |
|---|---|---|---|
| `GET /trips/:tripId/ledger/balances` | `LedgerService.getTripBalances` → `trip.findUnique` | Verified bounded, needed for direct-service missing-trip `NotFoundException` contract | New authorization test proves unknown trip, cross-team trip, departed member, and non-member all return identical `404 {"message":"Trip not found","statusCode":404,"error":"Not Found"}` with none of the forbidden trip fields, and unauthenticated stays `401`; existing `ledger-settlements.spec.ts` › `getTripBalances` › `throws NotFoundException when trip does not exist` stays green. Count stays 4 before/after. |
| `GET /trips/:tripId/settlements/suggestions` | `SettlementsController.getSuggestions` reuses `LedgerService.getTripBalances` → same `trip.findUnique` | Verified bounded, needed for the same shared direct-service missing-trip contract | Same new authorization test covers the suggestions path; existing `denied-reads.e2e-spec.ts` covers the route's uniform 404/401 contract; the shared unit test above stays green. Count stays 4 before/after. |
| `GET /trips/:tripId/ledger` | `LedgerService.getTripLedger` → `trip.findUnique` | Verified bounded, needed for direct-service missing-trip `NotFoundException` contract | Same new authorization test covers the trip-ledger path; existing `ledger-settlements.spec.ts` › `getTripLedger` › `throws NotFoundException when trip does not exist` stays green. Count stays 4 before/after. |

No production code was changed for any of these routes (no bundled change).

## 6. Runtime N+1 findings and fixes

No true N+1 surfaced at runtime: every route's Prisma Client query count was
identical between the small and representative datasets and between repeated
samples, and all counts stayed at or below the 6-query maximum for the read
routes (ceiling 12). Per the WP1 instruction, no fix was manufactured.
Accordingly there are no **Fixed** inventory rows and no before/after service
code diff.

## 7. Backend suite results (verbatim)

All commands used `PATH="$HOME/.nvm/versions/node/v24.22.1/bin:$PATH"` and
`DATABASE_URL='postgresql://tally:tally@localhost:5433/tally'`.

### 7.1 `pnpm --filter backend test:posting-engine`

```text
Test Suites: 8 passed, 8 total
Tests:       108 passed, 108 total
Snapshots:   0 total
Time:        0.756 s, estimated 1 s
Ran all test suites.
```

Shell real time: `1.332 total`. Result: **PASS** (8 suites / 108 tests; matches
WP0 baseline).

### 7.2 `pnpm --filter backend test:integration`

```text
Test Suites: 8 passed, 8 total
Tests:       113 passed, 113 total
Snapshots:   0 total
Time:        74.868 s
Ran all test suites.
```

Shell real time: `1:15.31 total`. Result: **PASS** (8 suites / 113 tests;
WP0 baseline 7 suites / 97 tests plus the new 16-test suite).

New suite standalone runs:

```text
Test Suites: 1 passed, 1 total
Tests:       16 passed, 16 total
Snapshots:   0 total
Time:        4.606 s, estimated 5 s
Ran all test suites matching tests/query-count.integration-spec.ts.
```

(WP1 suite JSON assertion list confirmed all 16 named tests `passed`: fixture
cardinality, 11 read-route count tests, 3 `attachRefundedTotals` tests, and 1
authorization-contract test.)

### 7.3 `pnpm --filter backend test:e2e`

Final full run:

```text
Test Suites: 8 passed, 8 total
Tests:       94 passed, 94 total
Snapshots:   0 total
Time:        258.545 s
Ran all test suites.
```

Shell real time: `4:19.14 total`. Result: **PASS** (8 suites / 94 tests,
matching WP0 baseline).

Run note (recorded honestly): the first full `test:e2e` attempt on this host
reported one failure in `tests/read-path-and-journey.e2e-spec.ts` during
`beforeEach` registration (`POST /auth/register` expected 201, got 404):

```text
Test Suites: 1 failed, 7 passed, 8 total
Tests:       1 failed, 93 passed, 94 total
Snapshots:   0 total
Time:        250.473 s, estimated 252 s
```

No code was changed afterward. The affected spec run in isolation passed
(`Test Suites: 1 passed, 1 total`, `Tests: 22 passed, 22 total`, time
`87.731 s`), and the subsequent full `test:e2e` run above passed 8/8 suites and
94/94 tests. The transient failure is recorded as an environment/run anomaly,
not a code change.

## 8. Representative benchmark re-run

### 8.1 Post-suite fixture re-seed and build

Command:
`DATABASE_URL='postgresql://tally:tally@localhost:5433/tally' pnpm --filter
backend exec tsx scripts/seed-fixture.ts`

```text
[fixture] dataset=small action=seeded durationMs=70.12 users=3 trips=2 members=5 events=12 postings=29 hotMembers=3 hotEvents=10 hotPostings=25
[fixture] dataset=representative action=seeded durationMs=1835.44 users=20 trips=25 members=92 events=5096 postings=25240 hotMembers=20 hotEvents=5000 hotPostings=25000
[fixture] totalDurationMs=1905.79 userPrefix=v12perf_
```

Build command: `pnpm --filter backend build` — exit 0, shell real `2.754 s`.
Local API started from `backend/` with `NODE_ENV=test PORT=3199 LOG_LEVEL=warn`,
the local compose `DATABASE_URL`, `node dist/main.js`; `/health` responded
before measuring; server was stopped after the run (port 3199 free).

Benchmark command (`backend/`):
`pnpm exec tsx scripts/benchmark-api.ts --base-url http://127.0.0.1:3199
--dataset all --output <local temp path>`. Node `v24.22.1`; 5 warmups + 30
measured requests per route per dataset; nearest-rank percentiles; response
bodies fully consumed. Evidence kind: **local** (warm measurement, not
production/cold-start).

### 8.2 Query counts, response bytes, and raw timings

SQL counts were identical across all 30 samples (`min–max` constant) on every
route in both datasets, and every count matched WP0 baseline exactly. Response
bytes were identical to WP0 baseline on every route. Raw timings from the
final run (wall and SQL time in ms):

| Dataset / Route | SQL count baseline → after | Bytes baseline → after | Wall p50 baseline → after | Wall p95 baseline → after |
|---|---:|---:|---:|---:|
| **Small** `GET /trips` | 1 → 1 | 1859 → 1859 | 1.906 → 2.402 (+26.0%) | 2.136 → 3.066 (+43.5%) |
| Small `GET /trips/:id` | 2 → 2 | 1047 → 1047 | 1.745 → 1.830 (+4.9%) | 2.192 → 6.239 (+184.6%) |
| Small `GET /trips/:id/summary` | 4 → 4 | 8100 → 8100 | 2.457 → 2.396 (−2.5%) | 2.704 → 3.991 (+47.6%) |
| Small `GET /trips/:tripId/events?page=1` | 4 → 4 | 16367 → 16367 | 2.846 → 2.730 (−4.1%) | 3.056 → 2.822 (−7.7%) |
| Small `GET /trips/:tripId/events/:id` | 3 → 3 | 1840 → 1840 | 2.146 → 1.850 (−13.8%) | 3.351 → 2.075 (−38.1%) |
| Small `GET /trips/:tripId/members` | 2 → 2 | 782 → 782 | 1.051 → 0.875 (−16.7%) | 1.177 → 1.367 (+16.1%) |
| Small `GET /trips/:tripId/ledger/balances` | 4 → 4 | 579 → 579 | 2.688 → 2.490 (−7.4%) | 2.930 → 2.894 (−1.2%) |
| Small `GET /trips/:tripId/ledger/members/:memberId?page=1` | 6 → 6 | 4161 → 4161 | 1.951 → 1.752 (−10.2%) | 2.235 → 2.325 (+4.0%) |
| Small `GET /trips/:tripId/ledger/members/:memberId?page=20` | 6 → 6 | 153 → 153 | 1.447 → 1.230 (−15.0%) | 2.143 → 1.301 (−39.3%) |
| Small `GET /trips/:tripId/ledger` | 4 → 4 | 23380 → 23380 | 3.521 → 3.206 (−8.9%) | 4.496 → 4.610 (+2.5%) |
| Small `GET /trips/:tripId/settlements/suggestions` | 4 → 4 | 397 → 397 | 2.481 → 2.520 (+1.6%) | 2.629 → 2.781 (+5.8%) |
| **Representative** `GET /trips` | 1 → 1 | 29814 → 29814 | 2.313 → 3.248 (+40.4%) | 3.900 → 3.600 (−7.7%) |
| Representative `GET /trips/:id` | 2 → 2 | 5308 → 5308 | 1.609 → 2.235 (+38.9%) | 2.629 → 3.506 (+33.4%) |
| Representative `GET /trips/:id/summary` | 4 → 4 | 7221 → 7221 | 20.991 → 23.140 (+10.2%) | 23.124 → 26.062 (+12.7%) |
| Representative `GET /trips/:tripId/events?page=1` | 4 → 4 | 136100 → 136100 | 6.735 → 10.817 (+60.6%) | 8.312 → 13.456 (+61.9%) |
| Representative `GET /trips/:tripId/events/:id` | 3 → 3 | 1372 → 1372 | 1.908 → 4.768 (+149.9%) | 2.567 → 7.230 (+181.7%) |
| Representative `GET /trips/:tripId/members` | 2 → 2 | 5035 → 5035 | 1.109 → 4.938 (+345.3%) | 1.302 → 7.348 (+464.4%) |
| Representative `GET /trips/:tripId/ledger/balances` | 4 → 4 | 3493 → 3493 | 5.072 → 10.347 (+104.0%) | 6.076 → 14.931 (+145.7%) |
| Representative `GET /trips/:tripId/ledger/members/:memberId?page=1` | 6 → 6 | 22433 → 22433 | 2.640 → 3.624 (+37.3%) | 2.918 → 7.058 (+141.9%) |
| Representative `GET /trips/:tripId/ledger/members/:memberId?page=20` | 6 → 6 | 22400 → 22400 | 2.802 → 3.450 (+23.1%) | 2.934 → 7.240 (+146.8%) |
| Representative `GET /trips/:tripId/ledger` | 4 → 4 | 43990 → 43990 | 12.356 → 18.085 (+46.4%) | 14.792 → 25.960 (+75.5%) |
| Representative `GET /trips/:tripId/settlements/suggestions` | 4 → 4 | 3223 → 3223 | 5.758 → 8.141 (+41.4%) | 6.518 → 9.377 (+43.9%) |

### 8.3 Latency comparison status (not hidden)

The query-count and response-byte gates are met exactly (no route changed).
The **≤10% latency no-regression comparison is not confirmed** by these local
samples: several routes show p50 or p95 above WP0 baseline in the final run.
The host was under unrelated concurrent load during WP1 measurement (load
average approximately 4–9; unrelated `dotnet`, WebKit/Playwright, and
OpenCode processes; repeated benchmark process wall times varied 5.23 s,
5.25 s, 5.27 s, and 13.64 s for the same build and database). No production
source or schema changed in WP1 (`git diff -- backend/src` is empty), so this
cannot be attributed to a WP1 code change; nevertheless the measured numbers
are recorded as observed and the latency gate is not claimed. A quiet-host
re-measurement matching WP0 conditions is required before treating those
latency deltas as product evidence.

## 9. Commands and evidence kinds

| Evidence | Commands (with Node `v24.22.1` first on `PATH`, local compose `DATABASE_URL`) | Kind |
|---|---|---|
| Preconditions / DB | `git branch --show-current`; `git log --oneline -1`; `git status --short`; `git fetch origin`; `git log --oneline origin/main -1`; `docker compose up -d db`; `pnpm --filter backend exec prisma migrate deploy`; `prisma migrate status` | local |
| New suite standalone | `DATABASE_URL=… pnpm --filter backend exec jest --config ./test/jest-integration.json tests/query-count.integration-spec.ts --runInBand` | automated |
| Posting engine | `pnpm --filter backend test:posting-engine` | automated (mocked/unit; local) |
| Integration | `pnpm --filter backend test:integration` | automated, local database |
| E2E | `pnpm --filter backend test:e2e` | automated, local database |
| Fixture re-seed | `pnpm --filter backend exec tsx scripts/seed-fixture.ts` | local database, additive |
| Build + benchmark | `pnpm --filter backend build`; local `NODE_ENV=test PORT=3199 LOG_LEVEL=warn node dist/main.js`; `pnpm exec tsx scripts/benchmark-api.ts --base-url http://127.0.0.1:3199 --dataset all --output <temp>` | local warm benchmark |

## 10. Anomalies and residual notes

1. **Transient e2e failure on the first full attempt:** one `POST /auth/register`
   during `read-path-and-journey.e2e-spec.ts` setup returned 404 instead of
   201; isolated rerun (22/22) and full rerun (94/94) passed with no code
   change. Recorded in §7.3.
2. **Host contention affected benchmark latency:** SQL counts and response
   bytes are exact and unchanged, but latency samples exceeded the 10%
   comparison on several routes under unrelated concurrent CPU load; see §8.3.
   No production code changed in WP1.
3. **No true N+1 and no code fixes:** the static WP0 finding is confirmed at
   runtime across both cardinalities; no read service was edited. The
   duplicate `trip.findUnique` lookups were kept per route because existing
   unit tests assert their direct-service missing-trip `NotFoundException`
   contract (§5).
4. **Nothing in WP1 was left incomplete in scope:** the regression suite,
   `attachRefundedTotals` cases, per-route `trip.findUnique` analysis with
   authorization proof, all three backend suites, fixture re-seed, and
   benchmark re-run were executed. The remaining caveat is the latency
   comparison noted above, which requires a quiet measurement host to confirm
   the ≤10% gate.

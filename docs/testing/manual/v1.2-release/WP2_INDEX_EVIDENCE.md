# WP2 — Additive Read-Index Migration: Evidence Record (Tally v1.2)

> **Status:** COMPLETED — 2026-12-20. WP2 of
> [docs/v1.2-plan.md](../../../v1.2-plan.md) §4. Every number below comes from
> an actual local command or run on the date shown; nothing is inferred or
> pre-filled. No production, shared, or Neon database was contacted, and no
> frontend file was touched. Evidence kinds: **local** (Docker Compose
> PostgreSQL 16 `tally` database, `psql` `EXPLAIN (ANALYZE, BUFFERS)`, and a
> locally running compiled API) and **automated** (backend Jest suites against
> the same local Compose database). No **emulated**, **live**, or
> **provider-console** evidence is part of this record. No tokens, passwords,
> emails, security answers, note text, request/response bodies, or captured
> query-parameter values are recorded here.

## 1. State, preconditions, and working tree

| Check | Command | Observed result |
|---|---|---|
| Branch | `git branch --show-current` | `feat/v1.2` |
| Branch tip | `git log --oneline -1` | `0dfa995 docs: record wp1 completion in the v1.2 plan and testing index` |
| Working tree before WP2 | `git status --short` | clean (no output) |
| `origin/main` | `git fetch origin`, then `git log --oneline origin/main -1` | `a6ef4dd Merge pull request #58 from Hirushikanth/Dev` (fetch-only) |
| Node | `~/.nvm/versions/node/v24.22.1/bin/node --version` | `v24.22.1` (bin directory first on `PATH` for every command; shell default `node` is `v25.8.2`) |
| Database | `docker compose up -d db` | `Container tally-db-1 Running`, healthy on host port 5433, PostgreSQL 16 |
| Migrations before WP2 | `prisma migrate deploy` / `prisma migrate status` | 14 migrations found; database schema up to date |

No precondition differed from the WP2 specification.

### Files created/modified (all uncommitted; no git add/commit/push)

| Path | Change | Scope |
|---|---|---|
| `backend/prisma/schema.prisma` | add 5 `@@index` declarations | additive only; existing 5 indexes/constraints untouched |
| `backend/prisma/migrations/20261220124542_add_v1_2_read_indexes/migration.sql` | new migration folder | standard `CREATE INDEX`; additive only |
| `backend/src/trips/trips.service.ts` | `findUserTrips` orderBy → `[{ createdAt: 'desc' }, { id: 'desc' }]` | sanctioned tie-breaker only |
| `backend/src/members/members.service.ts` | `getTripMembers` orderBy → `[{ joinedAt: 'asc' }, { id: 'asc' }]` | sanctioned tie-breaker only |
| `docs/testing/manual/v1.2-release/WP2_INDEX_EVIDENCE.md` | new evidence record | this document |

`git diff -- backend/src` contains only those two one-line `orderBy`
replacements. No dependency, trigger, accounting row, authorization check, guard,
controller, or existing migration was changed.

## 2. Fixture and measurement method

- **Fixture:** representative `v12perf_` dataset already present in the local
  Compose database (`backend/scripts/seed-fixture.ts`; both small and
  representative verified: representative 20 users / 25 trips / 92 members /
  5,096 events / 25,240 postings, hot trip 20 members / 5,000 events /
  25,000 postings; small 3 users / 2 trips / 5 members / 12 events / 29
  postings). Fixtures are additive; no cleanup was run against ledger data.
- **Actual SQL:** the SQL shape of each target query was captured from the
  generated Prisma Client query event for the current service calls (findUserTrips,
  getTripMembers, attachRefundedTotals, event-detail `getRefundedTotal`, and
  getTripLedger page/count), with literal synthetic fixture values substituted
  only for `psql` EXPLAIN execution.
- **EXPLAIN:** `docker compose exec -T db psql -U tally -d tally` with
  `EXPLAIN (ANALYZE, BUFFERS)` on the representative hot trip/fixture IDs.
  Plans are shown before the migration was applied and after it was applied.
- **Small-table rule:** the representative fixture has only 27 `Trip` rows and
  97 `Member` rows, so the ordinary planner still chooses sequential scans for
  the trip-list/member queries. The plan explicitly states that small-table
  sequential scans are not proof an index is useless. For those three indexes
  the ordinary plan is recorded honestly together with a planner-forced proof
  (`enable_seqscan=off`, plus flags noted per query) that the new index matches
  the predicate/ordering access path. No synthetic data was added to influence
  plans.

## 3. Per-candidate access-path disposition

| Candidate | BEFORE representative plan | AFTER representative plan | Disposition |
|---|---|---|---|
| 1. `Member(userId, leftAt, tripId)` | `findUserTrips` active-membership `EXISTS` subquery: Seq Scan on `Member`, filter removes 72 of 97 rows, 2 shared buffers, 0.010 ms; whole trip query 0.770 ms, 17 buffers | Ordinary plan stays Seq Scan on 97 rows (0.010 ms, 2 buffers). Forced planner: Bitmap Index Scan on `Member_userId_leftAt_tripId_idx`, Index Cond `userId = ... AND leftAt IS NULL`, 25 rows, 3 buffers, 0.026 ms | **ACCEPTED** — matches active-membership filter with correct leftmost column; not a duplicate of unique `(tripId,userId)` |
| 2. `Member(tripId, leftAt, joinedAt, id)` | `getTripMembers` tie-broken query: Seq Scan on `Member` (20 of 97 rows) + Sort (`joinedAt, id`), 10 shared buffers, 0.043 ms | Ordinary plan stays Seq Scan on 97 rows + Sort (0.043 ms, 10 buffers). Forced index-only planner: Index Only Scan on `Member_tripId_leftAt_joinedAt_id_idx`, Index Cond `tripId = ... AND leftAt IS NULL`, 20 rows, 2 buffers, 0.044 ms | **ACCEPTED** — supports active-member filter and deterministic `id` secondary sort; `IS NULL` is not treated as a pathkey constant by this planner, so the normal small-table plan keeps the sort |
| 3. `Trip(createdAt DESC, id DESC)` | Trip list newest-first: Seq Scan on `Trip` (27 rows) + Sort, 3 shared buffers, 0.047 ms; whole full trip-list query 0.770 ms | Ordinary plan stays Seq Scan on 27 rows + Sort, 3 buffers, 0.047 ms. Forced ordered planner: Nested Loop with Index Only Scan on `Trip_createdAt_id_idx`, no sort, 27 rows, 5 buffers, 0.070 ms | **ACCEPTED** — exact newest-first plus deterministic `id DESC` ordering; small table seq scan expected |
| 4. `BusinessEvent(refundOfId)` | `attachRefundedTotals` groupBy over 50-event page: Bitmap Index Scan on existing `BusinessEvent_tripId_type_idx` (type only) + filter 50 IDs, 503 rows / 498 removed, 119 buffers, 0.264 ms. Event-detail `getRefundedTotal`: Seq Scan `BusinessEvent`, 5,106 rows removed, 231 buffers, 0.900 ms. Trigger refund sum: Seq Scan, 231 buffers, 0.283 ms | groupBy: Index Scan on `BusinessEvent_refundOfId_idx`, Index Cond 50-ID `ANY`, 5 rows, 104 buffers, 0.069 ms. Event-detail total: Index Scan on `BusinessEvent_refundOfId_idx`, 2 rows, 3 buffers, 0.013 ms. Trigger refund sum: Index Scan on `BusinessEvent_refundOfId_idx`, 2 rows, 3 buffers, 0.011 ms | **ACCEPTED** — all three `refundOfId` lookup shapes change to the new index and drop buffers/timing sharply |
| 5. `Posting(createdAt DESC, id DESC)` (CONDITIONAL) | `getTripLedger` page 1: Hash Join Seq Scan on `Posting` (25,269 rows) + top-N heapsort on 25,000 rows, 363 buffers, 14.178 ms; page 20 (skip 950): same Hash Join + top-N sort, 363 buffers, 12.804 ms; count stays Nested Loop Index Only Scan on existing member index, 514 buffers, 3.755 ms | Page 1: Index Scan on `Posting_createdAt_id_idx` + Nested Loop Memoize on `Member_pkey`, 50 rows in 0.063 ms, 43 buffers; page 20: 0.314 ms, 65 buffers; count unchanged (3.913 ms, 514 buffers) | **ACCEPTED (conditional)** — representative EXPLAIN shows a large benefit for the retained join strategy (page 1 14.178 → 0.063 ms; page 20 12.804 → 0.314 ms). Small-dataset plan caveat is recorded in §9.1 |
| Existing indexes | `BusinessEvent(tripId,type)`, `BusinessEvent(tripId,createdAt DESC,id DESC)`, `Posting(memberId,createdAt DESC,id DESC)`, `Posting(businessEventId)`, `Member(tripId,userId)` unique | Unchanged, no duplicates added | Retained |

## 4. Migration, schema, fresh database, and current database

**Migration folder:** `backend/prisma/migrations/20261220124542_add_v1_2_read_indexes/`

Verbatim `migration.sql`:

```sql
-- ============================================================
-- Migration: Add v1.2 read-path indexes (WP2)
-- ============================================================
--
-- Additive only: adds supporting indexes for measured read access paths.
--   Member(userId, leftAt, tripId)          active memberships for findUserTrips
--   Member(tripId, leftAt, joinedAt, id)    active trip members sorted by join time
--   Trip(createdAt DESC, id DESC)           trip list newest-first with id tie-break
--   BusinessEvent(refundOfId)               refund totals and refund-integrity trigger lookups
--   Posting(createdAt DESC, id DESC)        trip ledger global newest-first join strategy
--
-- No existing index, column, table, trigger, or row is modified, dropped, or
-- backfilled. The five existing read-path indexes/constraints remain intact.
--
-- Standard CREATE INDEX is used here, matching 20261217090000_add_read_path_indexes:
-- Prisma `migrate deploy` wraps each migration in a transaction, so
-- CREATE INDEX CONCURRENTLY cannot run on the normal migrate path, and
-- concurrent builds are impossible there. Production tables are demo-scale and
-- these index builds are sub-second.
-- ============================================================

-- CreateIndex
CREATE INDEX "Member_userId_leftAt_tripId_idx" ON "Member"("userId", "leftAt", "tripId");

-- CreateIndex
CREATE INDEX "Member_tripId_leftAt_joinedAt_id_idx" ON "Member"("tripId", "leftAt", "joinedAt", "id");

-- CreateIndex
CREATE INDEX "Trip_createdAt_id_idx" ON "Trip"("createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "BusinessEvent_refundOfId_idx" ON "BusinessEvent"("refundOfId");

-- CreateIndex
CREATE INDEX "Posting_createdAt_id_idx" ON "Posting"("createdAt" DESC, "id" DESC);
```

Schema additions matching the migration (`prisma migrate diff` preview produced
exactly the five `CREATE INDEX` statements above, no drops):

```prisma
// Trip
@@index([createdAt(sort: Desc), id(sort: Desc)])

// Member
@@index([userId, leftAt, tripId])
@@index([tripId, leftAt, joinedAt, id])

// BusinessEvent
@@index([refundOfId])

// Posting
@@index([createdAt(sort: Desc), id(sort: Desc)])
```

### Fresh-database migrate test (throwaway `tally_wp2_fresh`)

Commands: `docker compose exec db createdb -U tally tally_wp2_fresh`, then
`DATABASE_URL=postgresql://tally:tally@localhost:5433/tally_wp2_fresh pnpm --filter backend exec prisma migrate deploy`.
All 15 migrations applied cleanly:

```text
15 migrations found in prisma/migrations

Applying migration `20260730100000_init`
Applying migration `20260730110000_enforce_invariants`
Applying migration `20260802100000_add_auth_and_roles`
Applying migration `20260802172804_add_refresh_tokens`
Applying migration `20260804000000_add_security_questions_and_password_reset`
Applying migration `20260804120000_add_event_metadata`
Applying migration `20261216120000_enforce_member_leave_zero_balance`
Applying migration `20261216130000_remove_settled_trip_status`
Applying migration `20261216140000_enforce_refund_and_posting_integrity`
Applying migration `20261216150000_add_refresh_token_family_id`
Applying migration `20261216160000_conditional_revoke_append_only_privileges`
Applying migration `20261216170000_drop_balance_snapshot`
Applying migration `20261217090000_add_read_path_indexes`
Applying migration `20261218000000_refund_trigger_advisory_lock`
Applying migration `20261220124542_add_v1_2_read_indexes`

All migrations have been successfully applied.
```

`prisma migrate status` on the fresh DB reported `15 migrations found` and
`Database schema is up to date!`. The throwaway database was then dropped
(`dropdb -U tally tally_wp2_fresh`); only the local `tally` database remained.

### Current-database migrate and status

Command: `DATABASE_URL=postgresql://tally:tally@localhost:5433/tally pnpm --filter backend exec prisma migrate deploy`.

```text
15 migrations found in prisma/migrations

Applying migration `20261220124542_add_v1_2_read_indexes`

The following migration(s) have been applied:

migrations/
  └─ 20261220124542_add_v1_2_read_indexes/
    └─ migration.sql

All migrations have been successfully applied.
```

Subsequent `prisma migrate status`:

```text
15 migrations found in prisma/migrations

Database schema is up to date!
```

`prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code`:

```text
No difference detected.
```

## 5. Tie-breaker changes and test adjustments

- `backend/src/trips/trips.service.ts` (`findUserTrips`):
  `orderBy: { createdAt: 'desc' }` → `orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]`.
- `backend/src/members/members.service.ts` (`getTripMembers`):
  `orderBy: { joinedAt: 'asc' }` → `orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }]`.
- Nothing else in either service was changed.
- **Test adjustments: none.** No existing test asserted a particular
  tied-timestamp row order; all three backend suites passed unchanged (§8).
  Generated SQL now includes `ORDER BY "Trip"."createdAt" DESC, "Trip"."id" DESC`
  and `ORDER BY "Member"."joinedAt" ASC, "Member"."id" ASC`.

## 6. Index sizes (local representative fixture, final re-seeded state)

Measured with `pg_relation_size` and `pg_get_indexdef` in the local Compose
`tally` database (24 User, 27 Trip, 97 Member, 5,108 BusinessEvent, 25,269
Posting rows; database size 23 MB / 23,870,487 bytes):

| Index | Bytes | Pretty | Definition |
|---|---:|---:|---|
| `BusinessEvent_refundOfId_idx` | 73,728 | 72 kB | `CREATE INDEX "BusinessEvent_refundOfId_idx" ON public."BusinessEvent" USING btree ("refundOfId")` |
| `Member_tripId_leftAt_joinedAt_id_idx` | 16,384 | 16 kB | `CREATE INDEX ... ON public."Member" USING btree ("tripId", "leftAt", "joinedAt", id)` |
| `Member_userId_leftAt_tripId_idx` | 16,384 | 16 kB | `CREATE INDEX ... ON public."Member" USING btree ("userId", "leftAt", "tripId")` |
| `Posting_createdAt_id_idx` | 2,654,208 | 2,592 kB | `CREATE INDEX ... ON public."Posting" USING btree ("createdAt" DESC, id DESC)` |
| `Trip_createdAt_id_idx` | 16,384 | 16 kB | `CREATE INDEX ... ON public."Trip" USING btree ("createdAt" DESC, id DESC)` |

For reference, immediately after the migration built the indexes on the
already-seeded fixture, `Posting_createdAt_id_idx` was 1,515,520 bytes
(1,480 kB) and `BusinessEvent_refundOfId_idx` was 65,536 bytes (64 kB). After
the suites truncated tables and the fixture re-seeded with the indexes present,
the `Posting` index grew to 2,592 kB due to incremental insert page splits;
this is recorded as observed.

## 7. Write-path timing before/after

**Method (local, controlled, recorded):** two throwaway local Compose sibling
databases were created: `tally_wp2_before` migrated to the 14 existing
migrations (temporary 14-migration schema copy) and `tally_wp2_after` migrated
to all 15 migrations through the repo schema. Both were seeded with the small
`v12perf_` fixture, then the same compiled API build (`backend/dist/main.js`,
`NODE_ENV=test`, `LOG_LEVEL=warn`) was started sequentially against each
database on port 3201. For each round the script logged in as the fixture small
owner, created a new additive trip with three active members (owner plus two
fixture small members), then sequentially timed 200 `POST .../events/shared-expense`
(3 participants, amount 3000) and 40 `POST .../events/refund` (amount 300, two
refunds each for the first 20 sources) requests with Node `performance.now()`
around each fetch plus response-body consumption. Three identical rounds
(240 requests each, 720 total per database) were run; setup requests were not
timed. Both throwaway databases were dropped afterward. No fixture rows in
the working `tally` database were touched by this timing.

| Round | DB (migrations) | Total ms (240 req) | Mean ms | p50 ms | p95 ms | Max ms |
|---|---|---:|---:|---:|---:|---:|
| 1 | before (14) | 882.342 | 3.676 | 3.306 | 5.558 | 15.459 |
| 1 | after (15) | 751.413 | 3.131 | 2.979 | 3.927 | 14.849 |
| 2 | before (14) | 711.740 | 2.966 | 2.821 | 3.476 | 14.767 |
| 2 | after (15) | 757.668 | 3.157 | 3.021 | 3.857 | 14.735 |
| 3 | before (14) | 639.772 | 2.666 | 2.547 | 3.209 | 10.676 |
| 3 | after (15) | 661.139 | 2.755 | 2.698 | 3.205 | 5.607 |
| Median of 3 | before (14) | 711.740 | 2.966 | 2.821 | 3.476 | 14.767 |
| Median of 3 | after (15) | 751.413 | 3.131 | 3.021 | 3.857 | 14.735 |

Observed result: mixed per-round noise; median total/mean +5.6%, p50 +7.1%,
p95 +11.0% (absolute +0.38 ms on a 3.5 ms p95), with round 1 faster after the
indexes because refund-trigger lookups use the new `refundOfId` index. No
material write-path regression was observed on the small event-write batch;
the absolute deltas are sub-millisecond to ~0.4 ms and within round-to-round
variance.

## 8. Backend suite results (verbatim)

All commands used `PATH="$HOME/.nvm/versions/node/v24.22.1/bin:$PATH"`,
`DATABASE_URL='postgresql://tally:tally@localhost:5433/tally'`, and a local test
`JWT_SECRET` (omitted). These ran after the migration was applied to the
working local database, with the tie-breaker changes in place.

### `pnpm --filter backend test:posting-engine`

```text
Test Suites: 8 passed, 8 total
Tests:       108 passed, 108 total
Snapshots:   0 total
Time:        0.805 s, estimated 1 s
Ran all test suites.
```

Shell real: `1.341 total`. Result: **PASS** (8 suites / 108 tests; matches WP0).

### `pnpm --filter backend test:integration`

```text
Test Suites: 8 passed, 8 total
Tests:       113 passed, 113 total
Snapshots:   0 total
Time:        73.566 s, estimated 75 s
Ran all test suites.
```

Shell real: `1:14.01 total`. Result: **PASS** (8 suites / 113 tests; includes
the WP1 query-count suite at unchanged counts).

### `pnpm --filter backend test:e2e`

```text
Test Suites: 8 passed, 8 total
Tests:       94 passed, 94 total
Snapshots:   0 total
Time:        248.356 s, estimated 259 s
Ran all test suites.
```

Shell real: `4:09.00 total`. Result: **PASS** (8 suites / 94 tests; matches WP0).

After the suites (which truncate tables in their own setup), fixtures were
re-seeded additively:

```text
[fixture] dataset=small action=seeded durationMs=73.13 users=3 trips=2 members=5 events=12 postings=29 hotMembers=3 hotEvents=10 hotPostings=25
[fixture] dataset=representative action=seeded durationMs=1794.3 users=20 trips=25 members=92 events=5096 postings=25240 hotMembers=20 hotEvents=5000 hotPostings=25000
[fixture] totalDurationMs=1867.68 userPrefix=v12perf_
```

## 9. Benchmark rerun and the WP1-deferred latency gate

### 9.1 Host conditions and runs

Build: `pnpm --filter backend build` (exit 0). API: compiled
`backend/dist/main.js`, `NODE_ENV=test`, port 3199, local Compose
`DATABASE_URL`, local test `JWT_SECRET`, `LOG_LEVEL=warn`. Benchmark:
`backend/scripts/benchmark-api.ts --base-url http://127.0.0.1:3199 --dataset all`
(5 warmups + 30 measured per route per dataset, nearest-rank percentiles,
response bodies consumed). No data was deleted; fixture state was the
representative dataset described in §2.

Host load was checked before measuring with `uptime` and `ps`:

- Immediately after the suites: load `3.47 3.02 3.13`, with unrelated
  `chrome-headless-shell` at 115% CPU and a `Pdsms.Api` .NET process. Waited
  30 s: load `2.46 2.81 3.05` (Chrome/PDSMS gone). Waited another 30 s: load
  `2.23 2.73 3.01` (WindowServer/OpenCode ambient). Total documented wait
  before first benchmark: 60 s.
- Further waits (60 s, 45 s, 30 s, 120 s) never brought the host below
  roughly load 1.9; unrelated sibling processes reappeared (`Pdsms.Api`,
  Playwright Chromium, `duetexpertd`) and ambient `WindowServer`/`OpenCode`
  remained active (load sequence observed: 1.95, 2.13, 1.98, 1.90, 1.97, 2.05,
  2.21, 2.74). Runs were therefore executed at load ~1.90–2.43, not a truly
  idle host.

Four full after-migration benchmark runs were captured (`run1`–`run4`); the
quietest-load full run is `run3` (load `1.90` at start, `1.91` at end) on the
representative dataset. A **controlled 14-migration "before" benchmark** was
also run back-to-back on a throwaway sibling database seeded with the same
fixture at load `2.21`, using the same build, to separate index effects from
host noise.

### 9.2 Query-count and response-byte gate

In all runs and both datasets, SQL statement counts were constant across all 30
samples and matched WP0 exactly on every route (1, 2, 4, 4, 3, 2, 4, 6, 6, 4,
4; members list 2), and response bytes matched WP0 exactly on every route
(small: 1859, 1047, 8100, 16367, 1840, 782, 579, 4161, 153, 23380, 397;
representative: 29814, 5308, 7221, 136100, 1372, 5035, 3493, 22433, 22400,
43990, 3223). **Gate (a): confirmed exactly.** The WP1 query-count suite also
stayed green at unchanged counts (§8).

### 9.3 Representative dataset p50/p95 vs WP0 baseline (`run3`, load 1.90)

All timings wall ms; baseline from `PERFORMANCE_BASELINE.md` §5.2; `Δp95` is
after vs WP0.

| Route | SQL count | Bytes | Wall p50 WP0 → after | Wall p95 WP0 → after | Δp95 | Controlled before-14 p95 → after-15 p95 |
|---|---:|---:|---:|---:|---:|---:|
| `GET /trips` | 1 | 29814 | 2.313 → 3.285 | 3.900 → 3.799 | −2.6% | 4.160 → 3.799 (−8.7%) |
| `GET /trips/:id` | 2 | 5308 | 1.609 → 1.555 | 2.629 → 1.699 | −35.4% | 2.213 → 1.699 (−23.2%) |
| `GET /trips/:id/summary` | 4 | 7221 | 20.991 → 21.120 | 23.124 → 23.720 | +2.6% | 27.380 → 23.720 (−13.4%) |
| `GET /trips/:tripId/events?page=1` | 4 | 136100 | 6.735 → 8.556 | 8.312 → 10.927 | +31.5% | 12.496 → 10.927 (−12.5%) |
| `GET /trips/:tripId/events/:id` | 3 | 1372 | 1.908 → 2.283 | 2.567 → 2.939 | +14.5% | 2.559 → 2.939 (+14.8%) |
| `GET /trips/:tripId/members` | 2 | 5035 | 1.109 → 1.283 | 1.302 → 1.441 | +10.7% | 1.523 → 1.441 (−5.4%) |
| `GET /trips/:tripId/ledger/balances` | 4 | 3493 | 5.072 → 5.153 | 6.076 → 6.541 | +7.7% | 11.780 → 6.541 (−44.5%) |
| `GET /trips/:tripId/ledger/members/:memberId?page=1` | 6 | 22433 | 2.640 → 2.680 | 2.918 → 3.002 | +2.9% | 3.311 → 3.002 (−9.3%) |
| `GET /trips/:tripId/ledger/members/:memberId?page=20` | 6 | 22400 | 2.802 → 2.895 | 2.934 → 3.168 | +8.0% | 3.877 → 3.168 (−18.3%) |
| `GET /trips/:tripId/ledger` | 4 | 43990 | 12.356 → 3.062 | 14.792 → 3.360 | −77.3% | 16.818 → 3.360 (−80.0%) |
| `GET /trips/:tripId/settlements/suggestions` | 4 | 3223 | 5.758 → 4.881 | 6.518 → 4.973 | −23.7% | 11.036 → 4.973 (−54.9%) |

The controlled before-14 run on the same host also exceeded WP0 baseline on
`events?page=1` (12.496 vs 8.312) and `members` (1.523 vs 1.302), matching the
host-noise pattern recorded in WP1. Representative event detail's +0.38 ms
p95 delta is also within run noise; the underlying `getRefundedTotal` query
improved from 0.900 ms / 231 buffers (Seq Scan) to 0.013 ms / 3 buffers using
`BusinessEvent_refundOfId_idx`.

### 9.4 Small dataset and the conditional Posting-index caveat

The same `run3` small-dataset numbers had p95 above WP0 on a few tiny routes,
and the controlled before-14 vs after-15 comparison isolated one reproducible
index-induced plan change:

- **Small trip ledger plan shift (real, caused by `Posting_createdAt_id_idx`):**
  in a database containing the large hot trip, the planner chooses the global
  `Posting_createdAt_id_idx` scan for the small hot trip's newest-first page
  because it estimates ~782 matching `Posting` rows (3 of 97 members) when the
  small trip actually has 25 postings spread through the 25k-row global order.
  It therefore scans all 25,269 postings. Representative small-trip ledger
  p95 was 4.496 ms at WP0 and 4.429 ms in the controlled 14-migration run, but
  6.576 ms in the after run (+46% vs WP0; p50 3.743 → 5.650). Direct Prisma
  microbenchmark of the small ledger page statement: median 1.505 ms (p95
  1.593) without the new indexes vs median 4.403 ms (p95 5.103) after the
  migration, while `psql EXPLAIN` shows the global index scan at 6.578 ms /
  883 buffers. The old `Posting(memberId, createdAt DESC, id DESC)` plan
  remains the better plan for that route (Member → posting index, 0.133 ms in
  the same database once forced), but the planner no longer selects it when
  `Posting_createdAt_id_idx` is available. Representative trip-ledger latency
  is hugely improved by the same index (14.792 → 3.360 ms p95).
- Other small-dataset p95 deltas (small `/trips` 2.136 → 2.649, summary 2.704 →
  3.614, events page1 3.056 → 3.520, event detail 3.351 → 2.703, members
  1.177 → 1.363, balances 2.930 → 3.395, member ledger page1 2.235 → 2.483,
  page20 2.143 → 2.588, suggestions 2.629 → 2.509) are sub-millisecond-to-~1 ms
  variations on 1–4 ms routes under the non-idle host and largely reproduce in
  the 14-migration control; they are recorded as observed, not hidden.

### 9.5 WP1-deferred gate conclusion

- **Query counts and response bytes: PASS**, identical to WP0 on every route
  and dataset in every run.
- **No route regressed >10% p95 on the representative dataset on a quiet
  host: NOT CONFIRMED strictly against the WP0 absolute table.** The host never
  reached the quiet conditions the WP0 baseline had (documented waits; load
  stayed ~1.9–2.7 with sibling/ambient processes). The controlled 14-vs-15
  back-to-back comparison shows **no representative route regression from the
  new indexes** (all improved or within host noise; trip ledger −80% p95); but
  absolute WP0 p95 on `events?page=1` (+31.5%) and `members` (+10.7%) is
  confounded by the host (the 14-migration control also exceeded WP0 on those
  routes), and the small-dataset trip-ledger route has a reproducible
  planner-induced +46% p95 regression from the conditional `Posting` index.
- **Residual decision for maintainer:** the conditional `Posting` index was
  accepted on the required representative EXPLAIN benefit (§3 row 5), but its
  small-trip plan effect means the strict all-route ≤10% p95 gate cannot be
  claimed on the small dataset. No migration edit was made after applying it
  (any later removal must be a new `DROP INDEX IF EXISTS` migration per plan
  rollback), and no service query beyond the two sanctioned tie-breakers was
  changed.

## 10. Commands and evidence kinds

| Evidence | Commands (Node `v24.22.1` first on `PATH`, local Compose URL) | Kind |
|---|---|---|
| Preconditions / DB / migrations | `git branch --show-current`; `git log --oneline -1`; `git status --short`; `git fetch origin`; `git log --oneline origin/main -1`; `docker compose up -d db`; `prisma migrate status`; `prisma migrate deploy`; `prisma migrate diff --exit-code` | local |
| Fixture | `DATABASE_URL=… pnpm --filter backend exec tsx scripts/seed-fixture.ts` | local additive |
| BEFORE/AFTER plans | `docker compose exec -T db psql -U tally -d tally` with `EXPLAIN (ANALYZE, BUFFERS)` on the actual Prisma SQL shapes, plus forced-planner proofs for small tables | local |
| Fresh DB test | `createdb tally_wp2_fresh`; `DATABASE_URL=…/tally_wp2_fresh prisma migrate deploy`; `prisma migrate status`; `dropdb tally_wp2_fresh` | local |
| Index sizes | `pg_relation_size` / `pg_get_indexdef` queries in `psql` | local |
| Write timing | two throwaway sibling DBs (14 vs 15 migrations), seeded small fixture, compiled API on port 3201, 3 × (200 shared-expense + 40 refund) request batches per DB | local |
| Suites | `pnpm --filter backend test:posting-engine`; `pnpm --filter backend test:integration`; `pnpm --filter backend test:e2e` | automated, local database |
| Benchmark | `pnpm --filter backend build`; `NODE_ENV=test PORT=3199 LOG_LEVEL=warn node dist/main.js`; `pnpm exec tsx scripts/benchmark-api.ts --base-url http://127.0.0.1:3199 --dataset all` | local warm |
| Controlled benchmark control | throwaway 14-migration sibling DB + same fixture/build/API/script on port 3202, dropped afterward | local warm |

## 11. Anomalies and residual notes

1. **Small-dataset trip-ledger plan shift from the conditional `Posting` index**
   (§9.4): reproducible +46% p95 on the small route because the planner picks
   the global newest-first index in a database also containing the large hot
   trip. Representative trip ledger improves −77% p95. Recorded, not hidden;
   the index met the plan's representative-EXPLAIN acceptance condition.
2. **Host never reached quiet**: unrelated processes (`chrome-headless-shell`,
   `Pdsms.Api`, Playwright, `duetexpertd`) and ambient `WindowServer`/`OpenCode`
   kept load ~1.9–2.7 across a documented wait of several minutes. Controlled
   14-vs-15 comparison was used to separate index effects from host noise; the
   strict WP0 absolute ≤10% p95 gate on representative routes is reported as
   not confirmed rather than claimed.
3. **No test adjustments and no service behavior change** beyond the two
   deterministic tie-breakers; all 24 suites / 315 tests passed
   (`test:posting-engine` 8 suites / 108 tests, `test:integration` 8 suites /
   113 tests, `test:e2e` 8 suites / 94 tests).
4. **Fixtures left in place**: after suites and benchmark, the local `tally`
   database contains the additive `v12perf_` small and representative fixtures
   (all 15 migrations applied, status clean, diff clean). All throwaway sibling
   databases created for fresh-db, write-timing, and controlled-benchmark
   evidence were dropped; only `tally` remains.
5. **Nothing in WP2 scope was left incomplete**; residual limitations are
   recorded in §9.5 (host quiet condition and the small-trip `Posting` plan
   trade-off).

# Manual Testing — Tally v1.2

Release verification artifacts for the v1.2 performance release. The plan of
record is [docs/v1.2-plan.md](../../../v1.2-plan.md); WP0 establishes a
reproducible backend and frontend baseline before optimization work. Backend
baseline evidence is recorded in [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md);
frontend baseline evidence is recorded in [FRONTEND_BASELINE.md](FRONTEND_BASELINE.md)
(recorded 2026-12-20, commit `51b7d00`).

## Status

- **WP0 (2026-12-20): CLOSED — backend and frontend baselines RECORDED.**
  Backend: local + automated evidence. Baseline commit `56d7e53` on
  `feat/v1.2`, Node `v24.22.1`, local Docker Compose PostgreSQL 16.16:
  `pnpm install --frozen-lockfile` up to date; 14 migrations applied, status
  up to date and schema diff clean; additive `v12perf_` fixture script seeded
  small (2 trips / 12 events / 29 postings) and representative (25 trips, hot
  trip 20 members / 5,000 events / 25,000 postings) datasets under a
  localhost-only guard; non-production Prisma query instrumentation with Node
  `AsyncLocalStorage` verified (production mode returns no instrumentation
  headers); benchmark on the local compiled API (5 warmups + 30 measured per
  route, both datasets) recorded all 11 routes, with every audited query
  count matched and the previously unmeasured members list at 2; backend
  suites **23 suites / 299 tests passed** (posting-engine 8/108, integration
  7/97, e2e 8/94). Details, inventory, database/index sizes and reproduction
  commands are in [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md). No
  frontend numbers are claimed here; the frontend artifact is still marked
  pending until its lane closes.
- **WP1 (2026-12-20): COMPLETED — query-count proof RECORDED (automated +
  local evidence).** New cardinality-independent integration suite
  (16 tests) locks all 11 read routes to their exact constant query counts
  across small and representative datasets; `attachRefundedTotals` regression
  cases (empty page, mixed refund sources, 50-event page) added; the
  post-guard `trip.findUnique` on balances/suggestions/trip-ledger was
  analyzed, proven existence-only, and **kept** — removal would alter the
  covered direct-service `NotFoundException` contract, so all three are
  documented "Verified bounded, needed". No N+1 existed and none was
  manufactured. Suites: **24 suites / 315 tests passed** (posting-engine
  8/108, integration 8/113 incl. the new suite, e2e 8/94). One transient
  first-run e2e failure (register 404 in `beforeEach`) passed on isolated and
  full reruns with no code change — recorded, not suppressed. **Deferred:**
  the ≤10% benchmark latency no-regression gate could not be confirmed under
  the unrelated host load during WP1 (counts and response bytes identical,
  no backend source changed); a quiet-host rerun is owed and is folded into
  the WP2 lane's verification. Details in
  [WP1_QUERY_PROOF.md](WP1_QUERY_PROOF.md).
- **WP2 (2026-12-20): COMPLETED — read-index migration RECORDED (local
  evidence).** EXPLAIN (ANALYZE, BUFFERS) evidence on the representative
  fixture accepted all five plan indexes — `Member(userId,leftAt,tripId)`,
  `Member(tripId,leftAt,joinedAt,id)`, `Trip(createdAt DESC,id DESC)`,
  `BusinessEvent(refundOfId)`, and the conditional
  `Posting(createdAt DESC,id DESC)` (representative trip ledger p95
  14.79 → 3.36 ms, −77%). **Maintainer disposition 2026-12-20: the
  conditional `Posting` index is KEPT**, accepting the recorded small-trip
  trade-off (small-trip ledger p95 +2.08 ms absolute in mixed-cardinality
  databases; 1.9% of that route's 350 ms budget) with a WP7 live-smoke watch
  item. Migration `20261220124542_add_v1_2_read_indexes` is additive, uses
  standard `CREATE INDEX` (migrate-deploy compatible, matching the recorded
  disposition), applied to the local compose DB only; fresh-DB test applied
  all 15 migrations cleanly; `prisma migrate status` and `migrate diff`
  clean; deterministic `id` sort tie-breaks added to `findUserTrips` and
  `getTripMembers` with zero test adjustments; write-path timing shows no
  material regression (median +7% ≈ +0.2 ms on a ~3 ms write); suites
  **24/315 passed**; benchmark counts/bytes identical on every route. The
  strict quiet-host absolute latency gate remains deferred to WP7 (ambient
  host load); controlled before/after comparisons attribute no regression to
  the new indexes. Production application awaits the deploy gate. Details in
  [WP2_INDEX_EVIDENCE.md](WP2_INDEX_EVIDENCE.md).
- **WP3 (2026-12-20): COMPLETED — bounded reads and compact payloads
  RECORDED (automated + local evidence).** Goldens were captured from the
  pre-rewrite implementation before any code change; the differential suite
  passes **61/61** (30 summary + 29 member-ledger cases, exact JSON
  equality, including fully-refunded and net-negative categories, loan
  refund exclusion, empty history, tied-timestamp page boundaries, and
  past-end pages). Summary now aggregates signed categories in PostgreSQL
  (5,000 rows transferred → 9; representative wall p50 ~21 → 3.2 ms) with
  query count still exactly 4. Member-ledger uses one window query
  (6 → 5 queries, no newer-postings transfer, constant rows-read at any
  page). Opt-in `view=compact` (DTO-validated, 400 on unknown values) ships
  compact trip lists (`memberCount`/`activityCount`) and compact event rows
  — representative 50-event page 18,758 B raw / 1,031 B gzip vs 136,100 B
  full, within the 250 kB/75 kB budget; default responses are byte-exact
  vs goldens. The SPA now requests compact views with the view carried in
  TanStack query keys; full detail loads only on event open. Suites:
  backend 25 suites / 380 tests passed (posting-engine 8/108, integration
  9/178, e2e 8/94), frontend 57 files / 438 tests passed, build + bundle
  checker + lint green (no-Sentry: 567 kB raw WARN / 111.0 kB gzip).
  Benchmark script expected counts re-aligned (member-ledger 5,
  `sqlDeviation: false` verified). Recorded caveats: benchmark wall timing
  was measured at host load ~2.1–2.7 (variance documented, SQL counts/bytes
  constant); the pre-existing unordered trip-list `members` array is
  canonicalized in the golden comparison only. Commits `20b6397`
  (backend), `557753b` (frontend), `0fa026f` (benchmark alignment).
  Details in [WP3_BOUNDED_READS.md](WP3_BOUNDED_READS.md).
- **WP4 (2026-12-21): COMPLETED — cache policy and static headers
  RECORDED (automated + local evidence).** Every query key now comes from one
  module (`frontend/src/lib/queryKeys.ts`; zero inline literals, statically
  enforced), list roots are separated from detail roots, and only stable
  resources get longer TTLs (trip list/detail 5/30 min, members 10/60 min;
  financial reads keep the 2 min default; `refetchOnWindowFocus` stays false;
  in-memory cache only). Invalidation gaps are closed both directions: all
  five event mutations now also invalidate `trips.lists()`, exact
  `trips.detail(tripId)`, and member ledgers; member-add invalidates lists,
  members, exact detail, and balances through one helper (leave stays broad).
  `vercel.json` gains 5 `Cache-Control` routes matching nginx parity (assets
  immutable 1 year, favicon 24 h, theme-init/index/SPA fallback no-cache),
  locked by 3 new header-parity tests. Verification: Vitest **60 files / 457
  tests passed**, lint/build/bundle green (no-Sentry 568 kB raw WARN / 111.3
  kB gzip), new Playwright `cache-policy.spec.ts` **7/7** (light-1440; other
  projects self-skip) proving zero-GET repeat navigation, mutation count
  refresh, archived cached reads, cross-account no-leak, reload, and forced
  401 clear; full Playwright suite **149 passed / 79 skipped**. Recorded
  caveats: no page currently consumes `useMembers` so members list reuse is
  Vitest-proven (browser proof covers list/detail/balances refresh); one
  duplicate shape-only test was folded into `queryKeys.test.ts`. **Deferred
  to WP7:** live deployed Vercel/nginx cache-header verification. Commit
  `0a6ddbd`. Details in [WP4_CACHE_EVIDENCE.md](WP4_CACHE_EVIDENCE.md).
- **WP5–WP7: NOT STARTED.** No frontend loading change, optimistic UI, or
  integrated report has been executed.

Evidence kinds used throughout, never conflated: **local**, **emulated**,
**automated**, **live** (deployed stack), **provider-console**. Nothing is
pre-checked; pending and deferred items remain visibly pending.

## Artifacts

| File | Purpose |
|---|---|
| [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md) | Backend WP0 baseline evidence: environment, migrations/install, fixture footprint, instrumentation, benchmark tables, database/index sizes, route/query inventory, anomaly observations, backend suite results |
| [FRONTEND_BASELINE.md](FRONTEND_BASELINE.md) | Frontend WP0 baseline evidence (commit `51b7d00`): both bundle flavors, per-route first-visit bytes, emulated Web Vitals, lazy-image/static-cache inventory |
| [WP1_QUERY_PROOF.md](WP1_QUERY_PROOF.md) | WP1 query-count proof evidence (commit `e8f4150`): cardinality-independent suite results, per-route inventory dispositions, `trip.findUnique` decision proofs, suite results, benchmark caveat |
| [WP2_INDEX_EVIDENCE.md](WP2_INDEX_EVIDENCE.md) | WP2 read-index evidence (commit `f1672ac`): per-index EXPLAIN before/after and dispositions, migration SQL verbatim, fresh/current-db migrate results, index sizes, write-path timing, benchmark comparison, `Posting`-index trade-off record |
| [WP3_BOUNDED_READS.md](WP3_BOUNDED_READS.md) | WP3 bounded-reads evidence (commits `20b6397`/`557753b`/`0fa026f`): differential golden results, EXPLAIN rows-read before/after, query-count changes, compact payload sizes, default-response compatibility proof, suite and benchmark results |
| [WP4_CACHE_EVIDENCE.md](WP4_CACHE_EVIDENCE.md) | WP4 cache-policy evidence (commit `0a6ddbd`): centralized key map, TTL and invalidation maps, Vercel/nginx header parity, Vitest and Playwright cache-policy proofs (zero-GET repeat navigation, mutation refresh, cross-account, forced 401, reload), deferred live header check |

## Related

- [v1.2 Performance Optimization Plan](../../../v1.2-plan.md)
- [Testing documentation index](../../README.md)
- [v1.1.1 release testing artifacts](../v1.1.1-release/README.md)
- [Release Checklist](../../../operations/RELEASE_CHECKLIST.md)
- [Security Policy](../../../../SECURITY.md)

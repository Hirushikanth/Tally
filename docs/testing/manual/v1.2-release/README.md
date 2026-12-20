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
- **WP2–WP7: NOT STARTED.** No read-index
  migration, bounded read model, cache policy, frontend loading change,
  optimistic UI, or integrated report has been executed.

Evidence kinds used throughout, never conflated: **local**, **emulated**,
**automated**, **live** (deployed stack), **provider-console**. Nothing is
pre-checked; pending and deferred items remain visibly pending.

## Artifacts

| File | Purpose |
|---|---|
| [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md) | Backend WP0 baseline evidence: environment, migrations/install, fixture footprint, instrumentation, benchmark tables, database/index sizes, route/query inventory, anomaly observations, backend suite results |
| [FRONTEND_BASELINE.md](FRONTEND_BASELINE.md) | Frontend WP0 baseline evidence (commit `51b7d00`): both bundle flavors, per-route first-visit bytes, emulated Web Vitals, lazy-image/static-cache inventory |
| [WP1_QUERY_PROOF.md](WP1_QUERY_PROOF.md) | WP1 query-count proof evidence (commit `e8f4150`): cardinality-independent suite results, per-route inventory dispositions, `trip.findUnique` decision proofs, suite results, benchmark caveat |

## Related

- [v1.2 Performance Optimization Plan](../../../v1.2-plan.md)
- [Testing documentation index](../../README.md)
- [v1.1.1 release testing artifacts](../v1.1.1-release/README.md)
- [Release Checklist](../../../operations/RELEASE_CHECKLIST.md)
- [Security Policy](../../../../SECURITY.md)

# Release Checklist

Run through every item before a production release. Anything unchecked is a
blocker. Companion to `docs/operations/DEPLOYMENT.md` (runbook),
`docs/DECISIONS.md` (D1–D8 decisions), and `SECURITY.md` (security posture and
accepted trade-offs).

## Previous release (v1.0.0)

- **Status:** Deployed to production and verified live on **2026-08-03**.
  - SPA: https://tally-spa.vercel.app — API: https://tally-api-f95d.onrender.com
  - Neon DB migrated; restricted `app_runtime` role configured
    (`SELECT/INSERT/UPDATE/DELETE` + sequence usage, future tables via default
    ACLs).
  - Full pipeline green on `main`: migrations → API deploy → SPA deploy → live
    smoke test (register → trip → expense → balances).
- **Known omissions at v1.0.0:** Sentry was **deliberately omitted** (no DSNs
  set anywhere); manual browser QA and the Neon backup restore drill remained
  unchecked. A production D1 role/grant verification was not recorded as a
  completed manual check.

## Release checklist — v1.1.0

> **Status for the v1.1.0 release:** **Not yet tagged.** Re-baselined to
> v1.1.0 on 2026-12-16; the Phase 1 remediation merge `45bfe53` (PR #31,
> `feat/v1.1-phase1-remediation`) landed on `Dev`, not `main` (`main` was still
> at v1.0.0-era `74f96f4`). The v1.1.0 release merged `Dev` → `main` as
> `ba149df` (PR #37, deployed 2026-12-17) and the refund advisory-lock hotfix
> landed on `main` as `ebffdc7` (PR #39). Nothing below is checked until
> sign-off is recorded with evidence against the v1.1.0 build and the deployed
> live stack; do not pre-check.

## 1. Configuration & secrets

- [ ] `backend/.env.example` is the source of truth and matches what is set in
      Render; `frontend/.env.example` matches Vercel/local settings.
- [ ] Set `JWT_SECRET` in Render (fresh for this release, `openssl rand -base64
      48`, **≥ 32 characters** with `NODE_ENV=production`, never committed) and
      verify boot refusal (`node dist/main` exits non-zero with an absent or
      short secret).
- [ ] `DATABASE_URL` in Render is the Neon **pooled** URL using the restricted
      `app_runtime` role (not the owner); `DATABASE_URL_OWNER` is the
      direct/owner URL for migrations.
- [ ] Confirm `REFRESH_REPLAY_GRACE_MS` is configured or defaulted (`10000`
      ms) as intended; duplicate/replay inside grace returns `401` without
      revoking the family, and `0` disables grace (see `SECURITY.md`).
- [ ] **Node 24 everywhere:** `.nvmrc` is `24`; root `engines.node` is `>=24`;
      `.github/workflows/ci.yml` and `.github/workflows/deploy.yml` use
      `node-version: 24`; `backend/Dockerfile` builder/runner and
      `frontend/Dockerfile` builder use `node:24-alpine`.
- [ ] `CORS_ORIGINS` / `FRONTEND_URL` in Render match the SPA origin exactly.
- [ ] `VITE_API_URL` left unset (or `/api`) on Vercel so the SPA uses the
      same-origin `/api` proxy/rewrite.
- [ ] **Confirm CSP headers at both deployment targets:**
      `frontend/vercel.json` and `frontend/nginx/default.conf.template` carry
      the identical strict policy (asserted by
      `frontend/src/lib/csp.test.ts`), including Sentry ingest wildcards and
      the repeated nginx location headers.
- [ ] Confirm `NODE_ENV=production` is set in Render, `backend/Dockerfile`, and
      `docker-compose.yml` backend service (required for production auth
      throttling), and verify the production config checks against the deployed
      service.
- [ ] Record the Sentry decision for v1.1.0. If enabled: set `SENTRY_DSN` on
      Render and `VITE_SENTRY_DSN` in Vercel **before the build**
      (build-time only; unset tree-shakes Sentry out of the bundle), and
      reflect custom/self-hosted Sentry origins in CSP `connect-src`.

## 2. Database

- [ ] Apply `prisma migrate deploy` using the owner connection; verify all
      **13** migrations are applied and `prisma migrate status` is clean:
      - `20260730100000_init`
      - `20260730110000_enforce_invariants`
      - `20260802100000_add_auth_and_roles`
      - `20260802172804_add_refresh_tokens`
      - `20260804000000_add_security_questions_and_password_reset`
      - `20260804120000_add_event_metadata`
      - `20261216120000_enforce_member_leave_zero_balance`
      - `20261216130000_remove_settled_trip_status`
      - `20261216140000_enforce_refund_and_posting_integrity`
      - `20261216150000_add_refresh_token_family_id`
      - `20261216160000_conditional_revoke_append_only_privileges`
      - `20261216170000_drop_balance_snapshot`
      - `20261217090000_add_read_path_indexes`
- [ ] **D1 manual role/grant check on production Neon (owner connection):**
      in the Neon SQL editor (SQL only; `\du`/`\dp` meta-commands are
      unavailable), query `pg_roles` for login roles and
      `information_schema.role_table_grants` for table privileges; confirm
      `app_runtime` has no `UPDATE`/`DELETE` on `Posting`/`BusinessEvent` and
      that the runtime `DATABASE_URL` uses `app_runtime`, not the owner role.
      Migration success alone does not verify production grants. **Remains
      unchecked until performed on production Neon.**
- [ ] Append-only enforcement understood as documented: triggers are
      guaranteed for all connections including owner/superuser; the
      conditional `app_runtime` revoke is defense in depth and no-ops when the
      role is absent.
- [ ] Spot-check migration behavior: leave-zero-balance trigger
      (`20261216120000`), `TripStatus` uses only `ACTIVE`/`ARCHIVED`
      (`20261216130000`), refund source/type and cumulative-cap guards
      (`20261216140000`), refresh-family backfill
      (`20261216150000`), conditional revoke idempotent/no-op
      (`20261216160000`), `BalanceSnapshot` table absent
      (`20261216170000`), and read-path indexes
      `BusinessEvent(tripId, createdAt DESC, id DESC)` plus
      `Posting(memberId, createdAt DESC, id DESC)` present with redundant
      `Posting(memberId)` dropped while `BusinessEvent(tripId, type)` and
      `Posting(businessEventId)` remain
      (`20261217090000_add_read_path_indexes`).

## 3. API health & security

- [ ] Deployed v1.1.0 `GET /health` → 200 and `GET /health/ready` → 200 (DB
      reachable).
- [ ] Rate limits active in production: global 100/min (disabled only when
      `NODE_ENV=test`; `/health` skipped via `@SkipThrottle`) and
      auth-specific 5/min (20/min for refresh/logout) production-only on
      `AuthController`. In-memory per-instance storage limitation is known
      (horizontal scaling needs shared storage such as Redis).
- [ ] CORS allowlist accepts the SPA origin on the live API; verify Helmet
      headers are present and `X-Powered-By` is absent.
- [ ] Confirm live error mapping: duplicate email → 409, invalid trip/missing
      resource → 404, validation → 400, domain/invariant → 422/400 as
      documented; 5xx responses return the masked production body with
      `requestId` and no internal details.
- [ ] Confirm recovery behavior: verification requires all stored security
      questions (partial/duplicate/extra/unknown rejected with 401), reset
      token is single-use/atomic, and public recovery endpoints
      (`/auth/forgot-password`, `/auth/verify-answers`,
      `/auth/reset-password`) do not trigger the SPA 401 redirect and show
      errors inline. Accepted account/question enumeration per D6 is expected.
- [ ] CSP/header smoke on deployed SPA (Vercel and nginx where applicable):
      `curl -sI` on `/`, `/theme-init.js`, and a hashed `/assets/*.js` returns
      the strict `Content-Security-Policy` (matching configs), with no inline
      scripts and the external theme bootstrap present. **Unchecked until run
      against the live deployment.**

## 4. Error reporting (Sentry)

- [ ] Record the Sentry outcome: either deliberately omit Sentry for v1.1.0
      (as in v1.0.0) or enable and verify it. If enabled, trigger a production
      500 (and a frontend render error) and confirm events appear in the
      correct Sentry project with the `production` environment tag.

## 5. Testing & security coverage

- [ ] CI is green on `main` for the v1.1.0 release commit: `pnpm lint`,
      `pnpm test` (all workspace tests: backend posting engine + integration +
      e2e and frontend Vitest), `pnpm --filter frontend test:coverage`,
      `pnpm --filter frontend build`, `pnpm --filter frontend check:bundle`.
- [ ] Recovery coverage passes: complete stored-answer set enforcement,
      partial/duplicate/extra rejection, atomic single-use reset redemption,
      and inline recovery error handling without the session-expiry redirect.
- [ ] Refresh-token coverage passes: reuse detection revokes the family,
      atomic rotation allows one winner under concurrency, and the
      `REFRESH_REPLAY_GRACE_MS` duplicate/replay grace keeps the winning child
      valid without revoking the family.
- [ ] Ledger/domain security coverage passes: leave blocked at non-zero
      balance at service and DB trigger level; archived trips reject all
      writes with `409 Trip is archived and read-only` (archive idempotent,
      reads available); refund allowed only from `SHARED_EXPENSE`/`LOAN` with
      per-refund and cumulative caps enforced in service and raw-SQL DB
      guards; adjustment amount derived from positive postings (caller
      `amount` rejected).
- [ ] D1 automated coverage passes: append-only triggers plus conditional
      `app_runtime` revoke migration, both role-absent no-op and role-present
      revoke/idempotent paths
      (`conditional-revoke-migration.integration-spec.ts`).
- [ ] D2 static/manual check complete: `BalanceSnapshot` model/table and
      `rebuild-snapshots` endpoint are absent; balances read live from
      `Posting` (no dedicated automated test currently).
- [ ] D3 static/manual check complete: Node 24 is set in `.nvmrc`,
      `engines.node`, Dockerfiles (`node:24-alpine`), and CI/deploy workflows
      (no dedicated automated test currently).
- [ ] CSP/config coverage passes: `csp.test.ts` asserts Vercel and nginx
      policies are identical and strict; verify header smoke checks locally and
      on the live deployment.
- [ ] Throttling coverage passes: production vs development auth limits
      (`throttling.e2e-spec.ts`) and deployment `NODE_ENV=production` config
      assertions (`ops-config.spec.ts`).
- [ ] Frontend unit/a11y coverage gates pass; bundle budgets met (initial
      gzip ≤ 160 kB hard fail, total raw JS ≤ 700 kB hard fail);
      `pnpm audit --prod` reports no known vulnerabilities.

### Phase 3 product surface (v1.1.0)

> **Local evidence (2026-12-16/17, `feat/phase3-product-surface` @ `2eb0dab` +
> working-tree modal portal fix — not a v1.1.0 release/live verification):**
> `pnpm lint` passed; backend `pnpm --filter backend test` passed sequentially
> (posting-engine 7 suites / 104 tests, integration 4 suites / 85 tests, e2e 5
> suites / 59 tests); `prisma migrate deploy` applied
> `20261217090000_add_read_path_indexes`, `prisma migrate status` reports 13
> migrations with schema up to date, and `prisma migrate diff` is empty;
> frontend tests passed 41 files / 271 tests, lint/build/bundle check passed
> (total JS 534 kB raw, initial-load 103.4 kB gzip, under the 550 kB / 130 kB
> warning thresholds). Local Phase 3 manual browser verification passed 19/19
> on 2026-12-17 after the modal portal fix (see
> [MANUAL_TEST_REPORT.md](../testing/manual/phase-3/MANUAL_TEST_REPORT.md)).
> Deployed/live manual browser smoke and live Neon/Render/Vercel checks were
> **not** performed.

- [ ] Release-commit automated gate (Phase 3): rerun lint, backend
      unit/integration/e2e, frontend tests/build/bundle check, and migration
      status/diff against the v1.1.0 release commit and Postgres. Passed
      locally on 2026-12-16 as noted above; still unchecked for the release
      commit.
- [ ] Trip summary endpoint verification: `GET /trips/:tripId/summary`
      returns `{ tripId, totalSpent, categories, recentEvents }` with
      `SHARED_EXPENSE`-only spending, refunds reducing only for
      `SHARED_EXPENSE` originals (refund category if present, else original),
      normalized positive categories sorted by amount then category, newest 5
      full recent events ordered `createdAt DESC, id DESC`, `401`
      unauthenticated, `403` non-member/left-member/unknown trip, archived trips
      readable, and no writes; additive `refundedTotal` accurate on event
      list/detail/recent payloads without changing write responses. Automated
      tests passed locally; deployed/live verification not performed.
- [ ] Read-path index migration on production Neon: confirm
      `20261217090000_add_read_path_indexes` applied as one of the 13
      migrations and verify index presence/redundant-index drop. Applied and
      drift-checked on the local test database only, plus local EXPLAIN on
      seeded data (trip ledger hash join plus top-N sort; acceptable at current
      scale, revisit if `Posting` grows much larger); production not yet
      applied/verified.
- [ ] Phase 3 manual browser smoke on the deployed v1.1.0 stack: OWNER archive
      shows the read-only banner and removes write controls while reads still
      work; non-OWNER leave succeeds at zero balance and shows guidance/server
      message at non-zero balance; MEMBER refund creation shows remaining
      amount and surfaces over-cap errors; ADMIN balanced adjustment works,
      unbalanced input is blocked, and MEMBER/VIEWER cannot open it; dashboard
      loads spending/recent events from the summary endpoint without
      event-page fan-out. **Not performed — remains unchecked.**
- [ ] Phase 3 live stack check (Neon/Render/Vercel): summary endpoint,
      dashboard adoption, index migration, and new UI flows verified on the
      deployed v1.1.0 environment. **Not performed — remains unchecked.**

### Phase 4 frontend finish (v1.1.0)

> **Local evidence only (2026-12-17, `feat/phase4-frontend-finish` @ `eac917f`
> plus WP6 docs commit — not a v1.1.0 release/live verification):**
> `pnpm lint` pass; frontend **53 files / 391 tests** pass; coverage **94.19%
> statements / 89.82% branches / 97.16% functions / 96.6% lines** (thresholds
> 40/40/40/30); `pnpm --filter frontend build` pass; `check:bundle` pass —
> **549 kB raw / 103.4 kB gzip** (warn 550/130, fail 700/160); `pnpm install
> --frozen-lockfile` pass. Automated manual-plan execution: **28/29 cases PASS,
> 0 FAIL, 0 PARTIAL** (automated/emulated); 86 real-browser axe scans 0
> violations. WP5 Tier 1 Playwright: **64 view states** (3 widths × 2 themes:
> 9 pages, 2 modals, mobile More sheet) with **0 critical/serious**
> real-browser axe violations in both themes, and `pnpm --filter frontend e2e`
> **128 passed / 16 skipped** on macOS and inside the Playwright v1.66.0 Linux
> container, using committed per-platform baselines (64 PNGs Linux + 64 PNGs
> macOS, ~18 MB). `.github/workflows/visual.yml` is manual-only and has not
> been dispatched on GitHub (workflow requires existence on `main`). Details:
> [MANUAL_TEST_REPORT.md](../testing/manual/phase-4/MANUAL_TEST_REPORT.md),
> [FIX_PLAN.md](../testing/manual/phase-4/FIX_PLAN.md), D8 in
> [DECISIONS.md](../DECISIONS.md). A post-close-out real-user walkthrough on
> 2026-12-17 logged defects N-09 (Add expense modal stale member/draft state)
> and N-10 (`1 people` copy); both since **fixed + re-tested** locally on this
> branch (`b9d04ee`, `a98cf09`) — full frontend suite 397 tests pass, lint and
> `tsc -b` clean; see FIX_PLAN.md. Deployed/live checks and maintainer
> real-device/screen-reader checks were **not** performed.

- [ ] Release-commit automated gate (Phase 4): rerun lint, frontend tests +
  coverage, build, bundle check, and Playwright `e2e` on the v1.1.0 release
  commit. Passed locally on 2026-12-17 as noted above; still unchecked for the
  release commit.
- [ ] Dispatched `.github/workflows/visual.yml` verification on GitHub:
  workflow must exist on the default branch (`main`) before dispatch is
  accepted; confirm a normal run uploads report/diff artifacts and an
  `update_snapshots: true` run uploads `visual-snapshots-linux`. Not performed
  (baselines were generated/verified locally in
  `mcr.microsoft.com/playwright:v1.66.0-noble`). **Remains unchecked.**
- [ ] Phase 4 maintainer manual verification: real screen-reader run
  (SR-01–SR-05), real phone touch targets (VC-07), real notched landscape
  device (VC-08 / F-09), real iOS Safari (VC-09), optional Windows
  forced-colors (VC-12); confirm N-07 (844×390 desktop rail) on the real
  device. Automated/emulated evidence passed; **human/device checks remain
  pending.**
- [ ] Phase 4 live stack check (Neon/Render/Vercel): verified manual/axe
  pass and Playwright suite against the deployed v1.1.0 build, with CSP/header
  behaviour unchanged. **Not performed — remains unchecked.**
- [x] Resolve walkthrough findings N-09 (Add expense modal stale member/draft
  state) and N-10 (`1 people` copy), logged 2026-12-17 in
  [FIX_PLAN.md](../testing/manual/phase-4/FIX_PLAN.md); fixed + re-tested
  locally on 2026-12-17 in `b9d04ee` (N-09: reset on open, participant sync,
  removed-member pruning, regression tests) and `a98cf09` (N-10: singular
  copy, 3 tests) — full frontend suite 397 tests pass, lint and `tsc -b`
  clean. Live-stack re-run not performed.

## 6. Manual QA

> **Prior local evidence (not a v1.1 live verification):** Phase 1 local
> manual verification passed on **2026-12-16** — **36/36 cases**, run against
> local dev and local Docker Compose stacks only. Report:
> [MANUAL_TEST_REPORT.md](../testing/manual/phase-1/MANUAL_TEST_REPORT.md).
> Do not treat this as covering the v1.1.0 live deployment.

On the deployed v1.1.0 stack, in a fresh browser profile (all unchecked until
run):

- [ ] Manual browser journey: register → logout → login (case-insensitive
      email) → stays logged in; recovery flow with complete stored answers,
      inline error on wrong answers, atomic reset revoking old sessions.
- [ ] Create a trip → add a second member by email; record shared expense
      (EQUAL split), loan, repayment, refund, cash movement, and adjustment;
      verify balances/ledger reflect every entry (debit = credit) and a
      settled suggestion appears in the ledger.
- [ ] Archived trip shows read-only rejection for writes; leave at non-zero
      balance is blocked and leave at zero succeeds; refund disallowed
      sources/caps behave as expected in the UI/API.
- [ ] Refresh flow: silent refresh past access-token expiry; logout revokes
      the refresh token; stale/replayed refresh returns 401, with replay grace
      behavior verified for concurrent refreshes.
- [ ] Error states: stop the backend → every page shows an error card with a
      working Retry (never "No X yet"); restore backend → Retry recovers.
- [ ] Responsive: mobile layout (off-canvas sidebar, bottom-sheet modals) and
      keyboard walkthrough of a modal (focus trap, Escape, focus restore).
- [ ] axe scan (devtools or `@axe-core/cli`) on login + trips + dashboard:
      0 critical/serious violations.
- [ ] Reduced-motion: with the OS setting enabled, pages/modals do not animate.
- [ ] Live smoke: deploy workflow smoke (register → trip → shared expense →
      balances) passes on v1.1.0 and CSP/header smoke checks pass on the live
      Vercel/nginx origins.

## 7. Backups & restore drill

- [x] Neon PITR enabled (default) and retention understood. — Verified
      2026-12-18 (18:58 UTC 2026-12-17) on project Tally, branch
      `production`: Backup & Restore shows point-in-time restore enabled with
      a **6 hour history window** (earliest restorable Dec 17, 2026 6:28 pm
      GMT+5:30 / 12:58 UTC); Free plan, not the longer free-tier window
      previously documented in `DEPLOYMENT.md` (now corrected; gap recorded in
      phase-5 README).
- [x] Weekly snapshot exists for the release period (manual maintainer
      rotation: delete the old snapshot and create a new snapshot from
      `production`, named `weekly-YYYY-MM-DD`). — Neon snapshot
      `weekly-2026-12-18` created 2026-12-18 00:28 GMT+5:30
      (2026-12-17 18:58 UTC) from `production` (32.75 MB, expires never,
      stays as the backup); it is a snapshot object, not a branch with
      compute. Free plan allows one manual snapshot and no schedules, so each
      weekly rotation must delete the old snapshot and create its replacement
      (gap recorded in phase-5 README).
- [x] Quarterly restore drill completed within 3 months: restore latest
      snapshot or a past point in time to a throwaway branch via Branches →
      Create branch → Branch data and schema from a past point in time, run
      `prisma migrate deploy` no-op check + read smoke against it, then
      delete the branch. — 2026-12-18: PITR branch
      `restore-drill-2026-12-18` restored to 2026-12-17 18:10 UTC
      (post-hotfix); `prisma migrate deploy` no-op (14 migrations found,
      none pending) and `migrate status` clean; read-only SQL smoke passed
      (User 25, Trip 20, BusinessEvent 41, Posting 94; demo account/trip
      present; refund trigger present; grants match D1); branch deleted,
      production untouched. Full API smoke journey was not replayed
      (read-only SQL smoke used).
- [x] **Honest v1.0.0 status:** the v1.0.0 record left the backup restore drill
      unchecked and no restore drill was recorded; this item remains unchecked
      until actually performed. — Closed by the actual v1.1.0 drill recorded
      above on 2026-12-18; the v1.0.0 record itself remains unchanged.

## 8. Release

- [ ] `docs/operations/DEPLOYMENT.md` matches the actual v1.1.0 topology
      (URLs, service names, deploy flow).
- [ ] Rollback plan known: Render previous deploy; Vercel Promote previous;
      DB via Neon PITR (6-hour Free-plan history window) or snapshot restore
      to a new branch via Branches → Create branch (never roll the DB back
      before the code; API/SPA first).
- [ ] Tag the release only after merge/checks: `git tag v1.1.0 && git push
      origin v1.1.0`.
- [ ] Deploy via the CI/CD pipeline (push to `main` or `workflow_dispatch`) —
      not manually; confirm owner `prisma migrate deploy` ran before the API
      release, Render deploy reached `live`, `/health` passed, SPA deployed,
      and live smoke passed.
- [ ] Post-deploy: `/health` and `/health/ready` green; live smoke journey and
      live CSP/header smoke passed; record verification date/evidence here
      (do not pre-check).

---

### Quick commands

```bash
pnpm lint
pnpm test                                  # all workspace tests: backend + frontend
pnpm --filter frontend test                # frontend unit + a11y suites
pnpm --filter frontend test:coverage       # coverage thresholds
pnpm --filter frontend build
pnpm --filter frontend check:bundle
pnpm --filter frontend e2e                   # Playwright visual + real-browser axe (API-mocked)
pnpm --filter backend exec prisma migrate status
```

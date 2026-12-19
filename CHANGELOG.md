# Changelog

All notable changes to Tally are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions use
[Semantic Versioning](https://semver.org/). Dates are release/deploy dates.

## [v1.1.1] — 2026-12-18

Correctness, UX, and security patch — deployed live through the pipeline on
2026-12-18 with **zero schema migrations** (all 14 existing migrations are
no-ops against production). Evidence and the eighteen-row security register:
[`docs/testing/manual/v1.1.1-release/`](docs/testing/manual/v1.1.1-release/README.md);
the eight findings came from the recorded multi-user live simulation of
v1.1.0.

### Fixed

- **Truthful activity labels (V111-01):** trips with mixed events and shared
  expenses are counted as one kind of thing everywhere — Expenses subtitle,
  sidebar chip, and trip-list card all read `N activities`, never "expenses";
  `totalSpent` is untouched.
- **Settlement feedback (V111-02):** recording a payment announces
  `Recording payment…` while the request is in flight, then shows exactly one
  success toast and a persistent inline confirmation
  (`Payment recorded: <payer> → <payee>` with amount) that survives refetches.
- **Uniform member-invitation errors (V111-03):** duplicate and unknown
  add-member failures (409) surface one non-disclosing message instead of raw
  error bodies; API contract bodies are unchanged.
- **Role/status-aware states (V111-04):** viewers and archived trips see
  read-only copy on dashboard cards, Expenses, and Settle up — no impossible
  call-to-actions.
- **Uniform denied reads (V111-05):** all nine trip-scoped read routes return
  the same `404 "Trip not found"` (no trip data) for unknown, cross-team,
  non-member, and departed cases; unauthenticated stays `401`, privileged
  writes keep `403`, archived writes keep `409`.
- **One money contract (V111-06):** `Rs 103,000.00` / `USD 150.00` —
  international grouping, always two fraction digits, signed
  negatives/zero — across headers, cards, charts, ledgers, modals, and toasts.
- **Usable adjustment field (V111-07):** the adjust-balance input drops unused
  unit padding, clears spinner interference, and goes full-width on small
  screens (`-1000.00` fully visible at 390px).
- **Truthful loading and error states (V111-08):** Expenses subtitle reads
  `Loading activities…` / `Activities unavailable` instead of a fake zero;
  dashboard keeps skeleton/`…`/`—` states with real numbers only after
  success.
- **Slow-request notice on auth pages:** the cold-start notice now mounts in
  the auth layout too (it previously rendered only inside the app shell);
  Expenses shows a truthful error subtitle in the events-error state.
- **Cross-account cache privacy (C4-03, found in the release device pass):**
  the React Query cache is cleared on login and logout (kept on token
  refresh), so a shared tab or device never shows the previous account's
  cached trips or data after an account switch — previously the prior
  owner's trip list rendered until a reload.
- **iOS form-input zoom (C4-01):** form controls use a 16 px font on iOS
  (`@supports (-webkit-touch-callout: none)`), so Safari no longer
  auto-zooms and horizontally clips the page when an input is focused.
- **BalanceChart portrait amounts (C4-02):** the ≤560 px amount column uses
  `clamp(104px, 32vw, 124px)`, so signed grouped amounts
  (`+ Rs 3,920.00`) render fully on phone portrait instead of ellipsizing.

### Security

- **Archive-write race closed:** every event write now takes an in-transaction
  `SELECT … FOR UPDATE` re-check of trip status, so a concurrent archive and
  write fully serialize — an archived trip can no longer accept a racing
  write (`409`, zero rows written).
- **JWT algorithm pinning:** tokens are signed and verified with HS256
  explicitly; malformed, wrong-secret, `alg:none`, tampered, and expired
  tokens are regression-locked.
- **Input bounds on every DTO:** money fields capped to signed 32-bit
  integers (including the derived adjustment total), strings and arrays
  bounded to their documented limits, arrays capped at 50, `page` capped at
  1,000,000; oversized input yields `400`, never a mapped `500`. The
  documented `pageSize` cap-at-200 behavior is deliberately preserved and
  regression-locked.
- **Deploy toolchain integrity:** the Vercel CLI is pinned (`vercel@69.4.0`)
  in `deploy.yml`, the deploy secrets gate fails fast on all seven secrets,
  and Render `autoDeploy` is off so the single migrate-first pipeline is the
  only deploy path.
- **SPA security-header parity:** `X-Content-Type-Options` and
  `Referrer-Policy` now match across Vercel and all three nginx locations,
  locked by the CSP parity test; a hostile-text rendering regression proves
  user-controlled strings render inert.
- **Automation governance:** agent/automation access rules (confirmation
  gates for commit/push/merge/tag/deploy/migrations, signed unattributed
  commits, merge-gated CI, append-only production data) are documented in
  `SECURITY.md` and `CONTRIBUTING.md`.

### Changed

- Backend bootstrap wiring (CORS allowlist, global validation, Helmet,
  body limit) is extracted into a testable `configureApp` harness with
  fail-fast startup validation (proven: the server refuses to boot without
  `JWT_SECRET`).
- 30 paired macOS + Linux visual baselines refreshed for the intentional
  v1.1.1 changes (via the manual visual workflow, human-signed commits).

### Known follow-ups (next release, non-blocking)

Error bodies expose the internal exception class name on 5xx; dashboard
recovery needs one Retry per failed query card; a stale sidebar activity
count until refetch after a recorded settlement; a transient non-archived
empty-state copy on first load of the archived viewer Expenses view; pino
redaction breadth, base-image digest pinning, automated secret scanning,
and a global-guard drift test — all recorded with owners in
`docs/testing/manual/v1.1.1-release/FIX_PLAN.md` and `SECURITY_REVIEW.md`.
Deferred at sign-off (maintainer decisions 2026-12-19): the N-07
landscape-rail acceptance decision, the SR-01–05 screen-reader/keyboard
evidence gap, and SEC-16/SEC-09 provider protections (branch protection,
protected `Production` Environment, secret-scanning toggles) — recorded as
deferrals with owners, never as passes.

## [v1.1.0] — 2026-12-17

Production launch release — deployed live (SPA on Vercel, API on Render,
PostgreSQL on Neon) through the CI/CD pipeline on 2026-12-17. Evidence and
pending follow-ups are recorded in
[`docs/archive/testing/manual/phase-5/`](docs/archive/testing/manual/phase-5/README.md).

### Added

- **Public read-only demo account (L-3):** idempotent seed script
  (`backend/scripts/seed-demo.ts`, `pnpm --filter backend seed:demo`) and
  [`docs/operations/DEMO.md`](docs/operations/DEMO.md). Seeds the archived LKR
  trip `Kandy Weekend — demo` (5 members, 9 events across all six event types,
  4 categories) with additive `--recreate` reset; never deletes journal rows.
- **Cold-start notice (L-2):** after an in-flight API request exceeds 8 seconds
  the SPA shows a dismissible, non-blocking notice explaining Render free-tier
  wake-up time; clears automatically when requests settle.
- **Sentry error reporting (L-1):** API (`SENTRY_DSN`) and SPA
  (`VITE_SENTRY_DSN`, build-time) reporting configured for production; stays a
  no-op without a DSN, and CSP `connect-src` already allows Sentry ingest hosts.
- **Visual regression and real-browser accessibility suites (D8):** Playwright
  Tier 1 matrix (390/820/1440 × light/dark; 9 core pages, 2 modals, mobile More
  sheet — 64 view states) with `@axe-core/playwright` WCAG scans, per-platform
  baselines (`darwin/`, `linux/`), and manual-only
  `.github/workflows/visual.yml` that uploads reports/diffs or regenerated Linux
  baselines as artifacts.
- **Shared share-resolution test vectors** (`docs/testing/vectors/share-resolution.json`)
  consumed by both backend Jest and frontend Vitest suites.

### Changed

- **No materialized balances (D2):** removed the `BalanceSnapshot` model/table
  and `POST /trips/:tripId/ledger/rebuild-snapshots`; balances remain live
  projections of `Posting` rows.
- **Archived trips are read-only and `SETTLED` removed (D4):** archived trips
  reject event and member writes with `409 Trip is archived and read-only`
  (archive stays owner-only and idempotent; reads stay available); removed the
  unused `SETTLED` trip status from schema, API, and UI.
- **Node 24 runtime (D3):** `.nvmrc` `24`, root `engines.node` `>=24`,
  `node:24-alpine` Docker stages, and Node 24 in CI/deploy workflows.
- **Strict CSP and external theme bootstrap:** identical strict policy on Vercel
  (`frontend/vercel.json`) and nginx
  (`frontend/nginx/default.conf.template`), `script-src 'self'` with no inline
  scripts, and `/theme-init.js` as the only theme bootstrap.
- **Auth/session hardening:** security-question recovery requires the complete
  stored answer set; reset tokens are hashed, single-use, and consumed
  atomically; public recovery endpoints show inline errors without the
  session-expiry redirect (D6). Refresh-token families with atomic rotation,
  reuse detection, and `REFRESH_REPLAY_GRACE_MS` replay grace; silent refresh
  remains single-flight in the SPA.
- **Read-path and product surface:** deterministic event/member-ledger ordering
  with read-path indexes, read-only trip summary endpoint adopted by the
  dashboard, archive/leave UI, refund/adjustment modals, and Paper & Copper /
  Night Teal theme and accessibility polish.
- **Production rate limiting:** global 100 req/min plus production-only auth
  limits (5/min register/login/recovery/change-password, 20/min
  refresh/logout), in-memory per API instance.
- **Dependency security patches before launch:** updated `axios`,
  `react-router`, `@nestjs/platform-express`, `multer`, and `follow-redirects`
  plus root `pnpm.overrides` for `proxy-addr`, `body-parser`, `qs`,
  `semver@>=7.0.0 <7.8.6`, and `fast-uri`; remaining CLI/config-time advisories
  are documented deferrals in the Phase 5 plan/FIX_PLAN.

### Fixed

- **Refund integrity (D5):** only `SHARED_EXPENSE` and `LOAN` events are
  refundable; per-refund and cumulative caps enforced in the posting engine,
  service, and database triggers; cross-trip posting/member guards added;
  adjustment amount is derived from postings rather than caller input.
- **Leave-at-non-zero guard:** leaving a trip with a non-zero balance is
  rejected by the service and a database trigger.
- **Launch hotfix — refund advisory-lock trigger (D5 amendment):** migration
  `20261218000000_refund_trigger_advisory_lock` replaces the UPDATE-privileged
  row lock in the refund trigger with a transaction-scoped advisory lock keyed
  on the source event id, so REFUND inserts work under the restricted
  `app_runtime` role after D1 revoked `UPDATE`; regression coverage in
  `backend/tests/restricted-role-refund.integration-spec.ts`.
- **Launch hotfix — Vercel SPA fallback:** catch-all rewrite to `/index.html`
  after the `/api/:path*` rewrite in `frontend/vercel.json`, so deep links and
  page reloads on client routes resolve instead of returning `404`.

### Security

- **Append-only ledger privileges (D1):** `BEFORE UPDATE OR DELETE` triggers on
  `Posting` and `BusinessEvent` enforce immutability for every connection
  (including owner/superuser); conditional migration
  `20261216160000_conditional_revoke_append_only_privileges` revokes
  `UPDATE`/`DELETE` from `app_runtime` when present as defense in depth (no-op
  otherwise, idempotent).
- **Recovery enumeration posture (D6):** `forgot-password` returning account
  existence and question text is documented as an accepted trade-off; recovery
  still requires every stored answer, and member add failures are uniform.
- **Token storage and CSP:** `localStorage` bearer-token trade-off and strict
  CSP rationale documented in [`SECURITY.md`](SECURITY.md).
- **Masked production errors and throttling:** 5xx responses return the masked
  body with `requestId` and no internals; auth throttling is active only in
  production.

## [v1.0.0] — 2026-08-03

Initial production release, deployed live (Vercel SPA, Render API, Neon
PostgreSQL) with the CI/CD pipeline: immutable ledger core built on the pure
Posting Engine and `BusinessEvent`/`Posting` tables with zero-sum and ≥1-posting
database triggers; all six event types; derived balances, member ledger, and
settlement suggestions; JWT access and rotating refresh tokens with
security-question recovery; custom CSS themes and responsive layout;
production hardening H1–H11 (config validation, security headers, throttling,
error handling, logging, health checks, auth hardening, pagination, strict
TypeScript, error boundaries, accessibility, performance, Docker Compose
self-hosting, and optional Sentry wiring); and project documentation/runbooks.

Known omissions recorded at v1.0.0: Sentry was deliberately left unconfigured
(no DSNs), and live manual browser QA, the Neon backup restore drill, and the
production D1 role/grant verification were not recorded as completed until the
v1.1.0 launch phase.

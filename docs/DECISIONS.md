# Decisions

Architecture Decision Records (ADRs) for deliberate choices and divergences from
earlier plans or architecture docs. Each entry records the decision, context,
and consequences.

## Index

| ID | Decision | Status |
|---|---|---|
| D1 | Append-only mechanism: triggers plus conditional `REVOKE` | Accepted — 2026-12-16 |
| D2 | Remove `BalanceSnapshot` | Accepted — 2026-12-16 |
| D3 | Node 24 runtime | Accepted — 2026-12-16 |
| D4 | Archived trips read-only and `SETTLED` removed | Accepted — 2026-12-16 |
| D5 | Refund integrity: allowed sources and caps | Accepted — 2026-12-16 |
| D6 | Recovery flow and enumeration posture | Accepted — 2026-12-16 |
| D7 | Product scope and design direction | Accepted — 2026-12-16 |
| D8 | Visual regression and real-browser a11y approach | Accepted — 2026-12-17 |
| L-1 | Sentry enabled for v1.1.0 | Accepted — 2026-12-17 |
| L-2 | Render cold start: frontend message + docs, no warm-up ping | Accepted — 2026-12-17 |
| L-3 | Public read-only demo trip with non-production credentials | Accepted — 2026-12-17 |
| L-4 | Static self-reported coverage badge | Accepted — 2026-12-17 |
| L-5 | Maintainer SR/VC/N checks folded into Phase 5 sign-off | Accepted — 2026-12-17; human checks carried into v1.1.1 WP0 — 2026-12-18 |

---

## D1 — Append-only mechanism: triggers plus conditional `REVOKE`

- **Status:** Accepted — 2026-12-16
- **Area:** Database integrity, ledger immutability, runtime privileges

### Context

`Posting` and `BusinessEvent` rows are append-only. The database already
installs `BEFORE UPDATE OR DELETE` triggers from
`20260730110000_enforce_invariants/migration.sql`, which reject mutation
attempts for every connection, including the table owner and superuser roles.
Earlier documentation also implied that migrations revoked `UPDATE`/`DELETE`
from the runtime role, but no such migration existed. A restricted runtime role
(`app_runtime`) may or may not exist depending on the deployment, and
privilege revokes cannot restrict an owner or superuser connection.

### Decision

1. **Keep the triggers as the guaranteed enforcement mechanism.** The
   append-only triggers remain the effective floor for all connections,
   including owner/superuser connections where privilege revokes have no effect.
2. **Add a conditional `REVOKE` migration.** When a role named `app_runtime`
   exists, the migration revokes `UPDATE` and `DELETE` on `"Posting"` and
   `"BusinessEvent"` from it as defense in depth. If the role is absent, the
   migration is a clean no-op. The `REVOKE` statements are idempotent and safe
   to re-run.
3. **Document both mechanisms accurately.** Triggers are the official
   enforcement guarantee; the revoke only tightens the non-owner runtime role
   when that role is present and actually used by `DATABASE_URL`.
4. **Keep the operating check explicit.** Against Neon, the owner should query
   the role and table-grant catalogs in the Neon SQL editor (`pg_roles` for
   the role list; `information_schema.role_table_grants` for the privilege
   posture — `\du`/`\dp` meta-commands are unavailable there) and confirm that
   the runtime `DATABASE_URL` uses `app_runtime` rather than the owner role.
   This production/Neon check was not performed as part of this change (no
   credentials were available in this environment); if `app_runtime` is
   absent, the migration no-ops and the triggers remain the official
   guarantee.

### Consequences

- Direct `UPDATE`/`DELETE` attempts fail on owner/superuser connections because
  of the triggers, and additionally fail with a permission error for a
  non-owner `app_runtime` connection when that role exists.
- Environments without `app_runtime` (or whose runtime uses the owner role)
  still rely on the triggers and do not gain privilege-based defense in depth.
- The migration test exercises both the role-absent no-op path and the
  role-present revoke path (including idempotent re-run), without depending on
  production.

---

## D2 — Remove `BalanceSnapshot`

- **Status:** Accepted — 2026-12-16
- **Area:** Ledger read model, database schema, API surface

### Context

`BalanceSnapshot` was a materialized cache of per-member balances, rebuilt from
`Posting` rows through `POST /trips/:tripId/ledger/rebuild-snapshots`. Reads
already computed balances live from `SUM(Posting.amount)`, so the cache added a
table, an endpoint, and maintenance surface without being used as a read source.
It also risked documenting or implying a stored balance that did not match the
append-only journal.

### Decision

1. **Remove the model and table.** Delete `BalanceSnapshot` from
   `schema.prisma` and drop the `"BalanceSnapshot"` table in an idempotent
   migration (`DROP TABLE IF EXISTS`). Member balances remain live projections
   of `Posting` rows.
2. **Remove the rebuild endpoint and service path.** Delete
   `POST /trips/:tripId/ledger/rebuild-snapshots` and
   `LedgerService.rebuildBalanceSnapshots`, along with related tests, mocks,
   fixtures, and test truncate statements.
3. **Update current-behavior docs.** Remove cache/snapshot claims and rebuild
   endpoint references from the ledger/architecture docs and README so they
   describe live balance derivation only. Historical planning timelines and
   backup "snapshot" terminology are out of scope.

### Consequences

- There is one fewer table and write path; balances are always computed from
  the ledger on read.
- Clients can no longer rebuild snapshots, and an archived-trip rebuild test is
  no longer applicable.
- Existing databases lose only the disposable cache table; no ledger data is
  affected.

---

## D3 — Node 24 runtime

- **Status:** Accepted — 2026-12-16
- **Area:** Build/runtime toolchain, Docker images, package metadata

### Context

The repository already standardised on Node 24 in `.nvmrc`, CI and deploy
workflows (`actions/setup-node` with `node-version: 24`), README, and
CONTRIBUTING. However, both Dockerfiles still built and ran on
`node:22-alpine`, and the root `engines.node` field allowed `>=20`. That left
Docker and Render/local installs on a different runtime than the documented and
CI-tested version.

### Decision

1. **Use `node:24-alpine` in all Docker stages.** Update the backend builder
   and runner stages and the frontend builder stage to Node 24 Alpine.
2. **Align the root package engine.** Set `engines.node` to `>=24` so package
   metadata matches the documented runtime.
3. **Keep the rest of the docs sweep out of scope.** README, CONTRIBUTING,
   `.nvmrc`, CI, and deploy workflows already declare Node 24; historical
   planning documents are left as written.

### Consequences

- Docker and CI now build and run on the same Node major version.
- Node 20/22 are no longer declared as supported runtimes by `engines`.
- Local Node 24 builds and Docker image builds were used for verification; no
  production deploy was performed.

---

## D4 — Archived trips read-only and `SETTLED` removed

- **Status:** Accepted — 2026-12-16
- **Area:** Trip lifecycle, API write guards, Prisma schema, database enum

### Context

`TripStatus` included `ACTIVE`, `ARCHIVED`, and `SETTLED`, but `SETTLED` was
unused in the product. At the same time, archived trips still accepted event
and member writes, even though an archived trip is meant to be a read-only
historical record. Postgres cannot drop a single enum value directly, so
removing `SETTLED` needs an enum-recreation migration.

### Decision

1. **Make archived trips read-only at the service write boundary.** A shared
   `assertTripWritable` check runs at the start of every event write
   (`shared-expense`, `loan`, `cash-movement`, `refund`, `adjustment`) and
   member `add`/`leave`. On an archived trip it throws `ConflictException`
   with `409` and message `Trip is archived and read-only` (a missing trip
   remains `404 Trip not found`). Read routes and the ledger stay available.
2. **Keep archive owner-only and idempotent.** `POST /trips/:id/archive`
   requires `OWNER` (`@RequireRole(MemberRole.OWNER)` plus a service owner
   check, `403` for non-owners) and sets the status to `ARCHIVED`. Repeating
   it on an already archived trip returns `200` with `ARCHIVED`.
3. **Drop the unused `SETTLED` status.** Remove `SETTLED` from `TripStatus` in
   `backend/prisma/schema.prisma` and from frontend types, status labels, and
   archived/active filtering. Migration
   `20261216130000_remove_settled_trip_status` prechecks for rows with
   `status = 'SETTLED'` and aborts with an audit message if any exist, then
   recreates the enum as `ACTIVE`/`ARCHIVED`, casts `Trip.status`, and
   preserves the `ACTIVE` default.

### Consequences

- Archived trips reject every event and member write with a consistent `409`
  and write no event or posting rows. Reads and list responses are unchanged.
- `SETTLED` no longer exists as schema, API, or UI state.
- Existing databases with `SETTLED` rows fail the migration closed until an
  operator reconciles them to `ACTIVE` or `ARCHIVED`; the migration never
  rewrites trip statuses automatically.
- `backend/tests/trips-members.integration-spec.ts` covers all event write
  routes, member add/leave, idempotent archive, and read availability.

---

## D5 — Refund integrity: allowed sources and caps

- **Status:** Accepted — 2026-12-16
- **Area:** Ledger invariants, events API, database triggers and constraints

### Context

Refunds were accepted against any existing event in the same trip, and only a
single-refund amount check existed in the posting engine. Multiple partial
refunds could cumulatively exceed the original event amount, and direct SQL
could bypass service checks. Posting rows could also reference a member from
a different trip than the event. These invariants need service guards for
clean HTTP errors and database guards for bypass/concurrency safety. See
[ACCOUNTING.md](accounting/ACCOUNTING.md) §3.5 for the normative refund rule.

### Decision

1. **Restrict refundable source types.** Only `SHARED_EXPENSE` and `LOAN`
   events may be refunded. The service rejects other same-trip types
   (`REPAYMENT`, `SETTLEMENT`, `ADJUSTMENT`, and `REFUND` itself) with `400`
   and `Refunds are only allowed for SHARED_EXPENSE or LOAN events`. Missing
   or cross-trip source events return `404` with
   `Original business event <id> not found in this trip`. The archived-trip
   check runs before source lookup and returns `409`.
2. **Enforce per-refund and cumulative caps.** A refund must be a positive
   integer and no larger than the original event amount. `computeRefundPostings`
   throws `InvalidInputError` (mapped by the global filter to `422`, for example
   `Refund amount cannot exceed original amount`); DTO validation rejects
   non-positive or non-integer amounts with `400`. Before writing, the service
   checks `getRefundedTotal(refundOfId) + refundAmount <= original.amount`,
   rejecting over-cumulative requests with `400`
   `Cumulative refunds cannot exceed the original event amount (<amount>)`.
   An exact full refund is allowed.
3. **Enforce cross-trip posting and member guards.** Services validate that
   referenced posting members are active members of the route trip (`400`
   `One or more member IDs do not belong to active members of this trip`).
   Migration `20261216140000_enforce_refund_and_posting_integrity` installs
   triggers so direct writes cannot break these rules:
   - `trigger_enforce_refund_integrity` (`BEFORE INSERT OR UPDATE` on
     `BusinessEvent`): for `REFUND` rows, acquires a transaction-scoped
     advisory lock keyed on the source event id
     (`pg_advisory_xact_lock(hashtext('refund_cap'), hashtext("refundOfId"))`,
     installed by `20261218000000_refund_trigger_advisory_lock`), then
     re-reads the source event and verifies it exists, is in the same trip,
     has an allowed type, and that cumulative refunds including the new amount
     do not exceed the source amount. The lock is held until transaction end
     and the checks run after it is acquired, so concurrent refunds for the
     same source serialize without requiring UPDATE privilege on
     `BusinessEvent`. A null `refundOfId` remains rejected by the existing
     `check_refund_has_refundof` CHECK constraint.
   - `trigger_posting_member_same_trip` (`BEFORE INSERT OR UPDATE` on
     `Posting`) and `trigger_member_trip_matches_postings` (`BEFORE UPDATE OF
     "tripId"` on `Member`): keep postings and their member in the event's
     trip, including direct member moves.
4. **Precheck historical data without inventing facts.** The migration aborts
   on pre-existing cross-trip postings, missing/cross-trip/disallowed refund
   sources, or cumulative over-refunds, reporting the offending rows for
   operator reconciliation before retrying.
5. **Prove the database guards independently.** Raw-SQL integration tests in
   `backend/tests/refund-integrity.integration-spec.ts` bypass the service to
   verify rejection of cross-trip postings and member moves, cross-trip or
   disallowed refund source types (including a refund of a refund),
   cumulative over-refunds beyond the source amount, and concurrent refund
   serialization so the cap cannot be raced. Restricted-role raw-SQL coverage
   in `backend/tests/restricted-role-refund.integration-spec.ts` proves REFUND
   inserts and concurrent cap serialization succeed under an `app_runtime`-like
   role with SELECT/INSERT only, while direct UPDATE/DELETE on `BusinessEvent`
   and `Posting` fail with permission errors.

### Consequences

- Refunds of non-allowed event types are rejected with `400`; missing or
  cross-trip sources return `404`.
- Single-refund over-cap requests fail with `422`; cumulative over-cap
  requests fail with `400`; exact full refunds succeed.
- The database rejects raw-SQL bypasses and serializes concurrent refunds with
  a transaction-scoped advisory lock keyed on the source event id, so the
  cumulative cap holds under concurrency without requiring UPDATE privilege on
  `BusinessEvent`.
- **v1.1.0 launch finding (fixed 2026-12-17):** the original trigger used a
  row-level `SELECT ... FOR UPDATE` lock on the source `BusinessEvent` row,
  which requires UPDATE privilege. After
  `20261216160000_conditional_revoke_append_only_privileges` revoked UPDATE
  from `app_runtime`, production REFUND inserts failed with
  `42501 permission denied for table BusinessEvent` (observed during
  production demo seeding and affecting live API refunds). Migration
  `20261218000000_refund_trigger_advisory_lock` replaced the row lock with the
  advisory lock, preserving D1 least privilege without restoring any UPDATE
  grant; `backend/tests/restricted-role-refund.integration-spec.ts` is the
  regression suite.
- Migrations fail closed if historical rows violate the invariants; an
  operator must reconcile them rather than relying on silent data changes.

---

## D6 — Recovery flow and enumeration posture

- **Status:** Accepted — 2026-12-16
- **Area:** Authentication, account recovery, member administration

### Context

The recovery flow uses security questions stored per user (bcrypt answer hashes
only) to issue a short-lived, single-use password reset token. Earlier code
validated only the submitted answers, so knowing one answer to one stored
question was enough to obtain a reset token. The question-lookup endpoint also
returns `{ found, questions }`, which discloses both whether an account exists
and the text of its recovery questions. Member invitations similarly look up an
account by email. Fully hiding account existence would require removing the
usable question-lookup flow and reworking member-invitation UX (for example,
email-based recovery and invitations).

### Decision

1. **Require every stored security question.** Recovery verification rejects
   partial answer sets, duplicate question IDs, and extra/unknown IDs, and
   compares the submitted set against the complete stored question set for the
   account. Verification failures return the same `401` response.
2. **Keep the usable question lookup.** `POST /auth/forgot-password` continues
   to return `{ found, questions }` for existing accounts and
   `{ found: false, questions: [] }` for unknown emails.
3. **Accept enumeration explicitly.** Account existence and recovery-question
   disclosure through `forgot-password` are an accepted trade-off for keeping
   the recovery UX simple and usable. These endpoints are **not** treated as
   non-enumerating controls, and no claim should say otherwise.
4. **Use a uniform add-member failure.** `POST /trips/:tripId/members` returns
   the same failure status and message for an unknown account and for an active
   member who is already in the trip. A successful add still proves that an
   account exists, but that is lower risk because the route requires trip
   `ADMIN` or above.
5. **Make reset-token consumption atomic.** A reset token is consumed with a
   conditional update inside the password-reset transaction, so concurrent
   redemption attempts cannot both succeed.

### Consequences

- A caller can determine whether an email has an account and, for existing
  accounts, read the stored security-question text. This is accepted for now.
- Recovery remains usable without an email provider or out-of-band delivery.
- Attackers still need every stored answer, not just one, to obtain a reset
  token.
- Rate limiting helps but does not make enumeration impossible (it is
  best-effort and in-memory per API instance).
- If public-user risk warrants stronger privacy later, revisit email-based
  password reset and remove or redesign the question-lookup response.

---

## D7 — Product scope and design direction

- **Status:** Accepted — 2026-12-16
- **Area:** Product roadmap, prioritization, visual design direction

### Context

Tally targets public real users while being maintained as a portfolio/CV
showcase with no fixed deadline and a capacity of under 5 hours per week. That
makes security, ledger correctness, and operational readiness non-negotiable,
and pushes broad feature or visual expansion behind the safety work. The
current frontend identity is Paper & Copper (light) and Night Teal (dark), as
recorded in [FRONTEND_REDESIGN.md](archive/planning/FRONTEND_REDESIGN.md).

### Decision

1. **Prioritise correctness, security, and operations before feature breadth.**
   Recovery, ledger/database invariants, CSP and throttling, backups/rollback
   readiness, and documentation accuracy come before adding new product
   surface. Public users make these launch requirements, not demo polish.
2. **Keep the current visual identity.** Retain Paper & Copper / Night Teal
   and the custom-CSS design system; finish design-system consistency and
   accessibility polish incrementally rather than resetting the visual design.
3. **Schedule relaunch and UI expansion after Phase 1 and Phase 2.** Ship the
   Phase 1 remediation and Phase 2 documentation reconciliation first, then
   sequence Phase 3 product surface, Phase 4 UI finish, and Phase 5 launch
   readiness from [FEATURE_READINESS_PLAN.md](archive/planning/FEATURE_READINESS_PLAN.md).
   Under 5 hours/week, work proceeds in small tested slices; Phase 3/5 launch
   essentials take priority over broad UI expansion, with Phase 4 polish after
   launch essentials.

### Consequences

- Security/ledger fixes and documentation come before broad UI expansion;
  optional polish does not block launch readiness.
- Paper & Copper / Night Teal remains the design baseline, and current-behavior
  docs describe that identity rather than older Tailwind/Framer Motion or
  deep-space descriptions.
- Scope stays deliberately narrow with no fixed deadline; work is prioritized
  as security/ops essentials, then docs, then product surface and polish.

---

## D8 — Visual regression and real-browser a11y approach

- **Status:** Accepted — 2026-12-17
- **Area:** Frontend regression testing, accessibility evidence, baseline
  ownership, CI workflows

### Context

Phase 4 needed a deterministic visual safety net and real-browser
accessibility checks that cover computed colour contrast and both themes —
neither is meaningful in jsdom axe scans. The repo's CI is merge-gated and
on-demand (`main` pushes and `workflow_dispatch` only), commits must remain
SSH-signed and human-authored with no bot attribution, and Playwright
baselines can differ between operating systems because of font and
anti-aliasing rasterization. GitHub also rejects dispatching a
`workflow_dispatch` workflow that does not yet exist on the default branch
(`main`), and `main` was intentionally left untouched during Phase 4.

### Decision

1. **Use Playwright Chromium, API-mocked.** Add `@playwright/test` and
   `@axe-core/playwright` (dev-only). Tests run against the production build
   served by `vite preview`; every `/api/**` request is routed with deterministic
   fixtures and any unmocked API request fails the test. Auth/theme
   `localStorage`, fixed clock, locale/timezone, reduced motion, and disabled
   animations keep captures deterministic. No backend or database is required.
2. **Tier 1 matrix first.** Three widths (390, 820, 1440) × both themes across
   9 core pages, 2 modals (390/1440), and the mobile More sheet at 390 = 64
   captured view states. Tier 2 (extra widths/states/views) stays deferred.
3. **Real-browser axe on the same matrix.** Run `@axe-core/playwright` with
   WCAG 2.0/2.1/2.2 A/AA tags on every Tier 1 view state in both themes, failing
   on critical/serious impact with no disabled rules. Findings are fixed by
   adjusting accessible names/tokens, never by suppressing rules.
4. **Per-platform baselines committed by a human.** Baselines live under
   `frontend/e2e/__screenshots__/{platform}/{projectName}/{arg}.png`: `linux/`
   is canonical for the Ubuntu CI runner and `darwin/` supports local macOS
   development. Using `maxDiffPixelRatio: 0.002` with per-platform sets avoids
   weakening the threshold for cross-OS font rasterization. Intentional visual
   changes update both sets in a signed commit.
5. **Manual-only CI workflow that never commits.** `.github/workflows/visual.yml`
   uses `workflow_dispatch` only (input `update_snapshots`), `permissions:
   contents: read`, and is non-blocking (separate workflow, not required by
   deploy). With `update_snapshots: true`, it runs `e2e:update` and uploads the
   generated Linux baselines as an artifact for a human-signed commit; normal
   runs execute `e2e` and upload the HTML report, diffs, and traces. It never
   commits or pushes snapshots.
6. **Local Linux-container generation pending workflow dispatch.** Because the
   workflow could not be dispatched until it exists on `main`, Linux baselines
   were generated locally in `mcr.microsoft.com/playwright:v1.66.0-noble` and
   verified there; macOS baselines were generated locally. Both runs passed
   (128 passed / 16 skipped). Dispatching the workflow on GitHub remains a
   post-merge verification item.

### Consequences

- `pnpm --filter frontend e2e` passes on macOS against `darwin/` and inside
  the Playwright Linux container against `linux/`; 64 visual baselines are
  stored per platform (128 PNGs, roughly 18 MB total).
- Ad-hoc local `e2e:update` only regenerates the current OS's baselines; Linux
  refresh should use the workflow artifact once dispatchable. Both platform sets
  must be updated together for intentional visual changes.
- The workflow is non-blocking and cannot be triggered on PRs/feature branches
  until it exists on `main`; CI time and repo size stay bounded to Tier 1.
- `ExpensesPage` is outside Tier 1 and retains an older aria-label pattern; it
  should be checked if added to real-browser `wcag21a` scans later.

---

## Phase 5 launch decisions (L-1–L-5)

These launch decisions were recorded in the Phase 5 plan on 2026-12-17 and are
encoded here at close-out; see the
[Phase 5 completion record](archive/planning/PHASE5_LAUNCH_READINESS_PLAN.md#completion-record-2026-12-18)
for evidence and deferrals.

### L-1 — Sentry enabled for v1.1.0

- **Status:** Accepted — 2026-12-17
- **Area:** Error reporting, Sentry projects and DSNs, CSP `connect-src`

**Decision.** Enable Sentry for v1.1.0 instead of repeating the v1.0.0
omission. Org `tally-rz` hosts projects `tally-api` (NestJS, id
`4512618094723072`) and `tally-spa` (React, id `4512618097344512`);
`SENTRY_DSN` is set in Render and `VITE_SENTRY_DSN` in Vercel **Production**
before the release build (build-time only — unset tree-shakes Sentry out).
Both `frontend/vercel.json` and `frontend/nginx/default.conf.template` already
allow the standard Sentry ingest hosts in `connect-src`, so no CSP change was
needed. DSN values are client-public and are recorded only in the dashboards,
not in this repo.

**Verification — live data flow, not a boot event.** The earlier "boot/startup
event" wording was **corrected**: no `sentry_sdk.init` boot event exists —
the API calls `Sentry.init` without an explicit boot message. Verification is
that live data arrives: the 2026-12-17 dashboard check showed `tally-api`
receiving live transactions/traces, both releases `ba149df54523` and
`ebffdc757a45` tracked (24h adoption 47% / 53%), 100% crash-free, 0 crashes,
0 new issues. No deliberate production 500 or frontend render error was
triggered; `tally-spa` has DSN setup only and showed no events (SPA delivery is
not confirmed by a received event).

**Consequences.** Production API errors/traces and release adoption are
visible live; the SPA remains configured-but-unobserved until a real error or
deliberate check occurs; verification never required fake production errors.

### L-2 — Render cold start: frontend message + docs, no warm-up ping

- **Status:** Accepted — 2026-12-17
- **Area:** Render free-tier cold starts, frontend slow-request notice,
  deployment docs

**Decision.** Address Render free-tier spin-down (first request after idle can
take 30–60 s) with a frontend message plus documentation, not standing
automation. When an in-flight `/api` request exceeds 8 s, the SPA shows a
dismissible, non-blocking notice — *"Tally's free server may be waking up —
this can take up to a minute. Hang tight or try again shortly."* — clearing
when the last slow request settles. It reuses the existing toast container and
semantic tokens, respects reduced motion, and uses no accounting vocabulary.
`DEPLOYMENT.md` gets a "Cold starts (free tier)" subsection and the README
trade-offs section states the limitation and the always-on alternative. No
warm-up ping or scheduler is added. Implementation commit `63b1bb9`; tests
cover threshold, clearing and fast-request non-display.

**Consequences.** No standing pings, extra service or cost; the first request
after idle still waits, now explained to the user. The live notice did not
trigger naturally in the live passes (LQ-13 pending — the 401 → refresh →
retry chain completed ~6.4 s, below 8 s), so the live copy/threshold and
>8 s recovery remain unverified; warm-up automation stays a reversible
option only if real-user feedback warrants it.

### L-3 — Public read-only demo trip with non-production credentials

- **Status:** Accepted — 2026-12-17
- **Area:** Public demo account/trip, seed tooling, security trade-offs

**Decision.** Provide a public, clearly non-production read-only demo: a seeded
demo account owning one richly populated **archived** trip (D4 makes archived
trips read-only for everyone), so there is no write surface and nothing
sensitive in the account. The public credentials — `demo@tally.app` /
`DemoOnly2026` — are published in the README and
[`DEMO.md`](operations/DEMO.md) as *the* demo credential, not leaked secrets.
Seed tooling (`backend/scripts/seed-demo.ts`, `pnpm --filter backend
seed:demo`, `--recreate` additive reset; `71d07c8`) computes postings with the
pure posting-engine functions in one atomic transaction; `--recreate` appends
a new dated archived trip and never deletes, because `Posting`/`BusinessEvent`
are append-only for every role (D1). Production was seeded on 2026-12-17
(`Kandy Weekend — demo`, trip `cmxrunn0k0008czg8jkyxzxii`, LKR, 5 members,
9 events across all six event types, 4 categories); other members are
stand-ins with unpublished random passwords. The public-demo trade-off is
recorded in `SECURITY.md`.

**Consequences.** Anyone can read the demo with the published credentials by
design; direct writes return `409 Trip is archived and read-only` (verified
live in LQ-10); reset is additive, never delete-based; the account holds
nothing sensitive and auth throttling still applies.

### L-4 — Static self-reported coverage badge

- **Status:** Accepted — 2026-12-17
- **Area:** README coverage badge, coverage reporting

**Decision.** Use a static `shields.io` badge in the README carrying the local
coverage numbers with an as-of date — no coverage service and no workflow
change. Values sourced from the Phase 5 WP0 baseline evidence (Node 24,
`pnpm --filter frontend test:coverage`, 54 files / 397 tests, thresholds
40/40/40/30): **94.2% statements / 89.89% branches / 97.16% functions /
96.61% lines**, as of **2026-12-17**, linked to the
[phase-5 baseline record](archive/testing/manual/phase-5/README.md). The README states
explicitly that the badge is static and self-reported, not live CI output.

**Consequences.** The badge is a dated local snapshot, not a live metric; the
as-of date must be updated when coverage is re-recorded, and automating the
badge remains a post-release follow-up rather than a launch dependency.

### L-5 — Maintainer SR/VC/N checks folded into Phase 5 sign-off

- **Status:** Accepted — 2026-12-17; **human checks DEFERRED at sign-off and
  carried into v1.1.1 WP0 — 2026-12-18** (not ticked as pass)
- **Area:** Phase 4 maintainer manual accessibility/device checks, Phase 5
  release sign-off

**Decision.** Fold the Phase 4 maintainer-only checks — SR-01–SR-05 (real
screen reader on the deployed app: dashboard/chart, dialogs, expense rows,
archived banner, settle cards), VC-07/VC-09 (real phone touch targets, real
iOS Safari), VC-08/N-07 (real notched landscape device, including 844×390
desktop-rail confirmation) — into Phase 5 sign-off against the deployed
v1.1.0 app, so they are tracked in one release gate rather than a separate
Phase 4 track.

**Current status — CARRIED INTO V1.1.1 WP0.** At the 2026-12-18 v1.1.0
sign-off the maintainer deferred these human checks. They remain
unchecked/unpassed in the historical [release checklist](operations/RELEASE_CHECKLIST.md)
"Exceptions / deferred at sign-off" block and
[phase-5 manual test report](archive/testing/manual/phase-5/MANUAL_TEST_REPORT.md).
On 2026-12-18 the maintainer approved carrying them, together with
LQ-07/LQ-13/LQ-17, into the v1.1.1 entry gate rather than blocking production of
the plan; see [V1.1.1_PLAN.md](planning/V1.1.1_PLAN.md). Optional VC-12 Windows
forced-colors was also not run. Automated/emulated live checks passed (LQ-14
responsive/keyboard, LQ-15 axe 0 violations, LQ-16 reduced motion), but they do
not substitute for the human/device checks.

**Consequences.** v1.1.0 was released with human/device accessibility checks
explicitly deferred, not claimed as passed. The maintainer has assigned them to
v1.1.1 WP0; blockers found there must be resolved before v1.1.1 implementation
continues, and affected views require a focused re-check after UI changes.

## Phase 5 close-out notes (non-ADR)

v1.1.0 was deployed through `deploy.yml` on 2026-12-17 (runs 50113489192,
50121334056, 50134631637), tagged `v1.1.0` at `749e58a` (PR #47) and published
as a [GitHub release](https://github.com/Hirushikanth/Tally/releases/tag/v1.1.0);
sign-off is recorded on 2026-12-18 in
[RELEASE_CHECKLIST.md](operations/RELEASE_CHECKLIST.md) and the completion
record in
[PHASE5_LAUNCH_READINESS_PLAN.md](archive/planning/PHASE5_LAUNCH_READINESS_PLAN.md).
Two launch defects found by the phase's own verification were fixed and
re-verified live: **F-1** the refund trigger advisory-lock migration
(`e09b6fe`, `20261218000000_refund_trigger_advisory_lock`; the **D5 amendment**
is already recorded in [D5](#d5--refund-integrity-allowed-sources-and-caps)
above — not duplicated here) and **F-2** the Vercel SPA fallback rewrite
(`48d5405`). Checklist evidence, live cases, WP4 ops drills and deferred
items/exceptions are in the [phase-5 records](archive/testing/manual/phase-5/README.md)
and [FIX_PLAN.md](archive/testing/manual/phase-5/FIX_PLAN.md). Release bookkeeping
lives on `Dev`; `main` @ `749e58a` stays the tagged release commit.

---

## Phase 4 implementation notes (non-ADR)

These notes record durable Phase 4 implementation choices without renumbering
D1–D8; see the
[Phase 4 Frontend Finish Plan](archive/planning/PHASE4_FRONTEND_FINISH_PLAN.md) for the
full completion record.

- **F-05 shared dialog behaviour.** `frontend/src/hooks/useDialog.ts` is used by
  both `Modal` and the Sidebar More sheet for focus trapping, topmost-dialog
  Escape, body scroll lock, drag-safe overlay dismissal, focus restore, and
  background `inert` registration (`617f544`, `d6115b4`).
- **F-08 / F-13 shared state, icons, and token cleanup.**
  `frontend/src/components/common/icons/` provides inline SVG icons
  (`aria-hidden`, `currentColor`); `StateMessage` drives empty/error states;
  functional emoji and dead `categoryIcon` were removed; category `<option>`
  labels are plain text; hard-coded inline presentation styles moved to
  token-driven classes (`5f1805e`, `14eb95b`).
- **F-10 action hierarchy.** `Add expense` is the sole primary action on the
  dashboard and expenses page; secondary actions are in an accessible
  `ActionMenu` labelled **More actions** (trigger, menu roles, roving/arrow-key
  handling, Escape, focus restore). The dashboard menu carries `Loan`,
  `Record payment`, `Add member`, and `Adjust balances`, with `Archive trip` /
  `Leave trip` separated as danger items; the expenses menu carries its
  available `Loan`, `Record payment`, and `Adjust balances` actions.
  `permissions.ts` remains the sole client-side gate; backend authorization is
  unchanged (`4b9a228`).
- **F-12 loading skeletons.** `Skeleton`/`LoadingState` replace spinner-only
  initial loading on trips, dashboard/chart, expenses, balances, and ledger
  with a single polite status label and `aria-hidden` shapes; reduced-motion
  still applies (`14eb95b`, `3f1dde8`).
- **F-14 System theme option.** `ThemePreference` is `light | dark | system`;
  first visits and `system` follow `prefers-color-scheme` (with live OS-change
  following while `system` is selected), Settings exposes the third option, and
  the prepaint script treats `system`/missing/invalid values as OS-following
  (`cca7ba7`).
- **Post-audit accessibility fixes.** N-01–N-06/N-08 and SR-02 were fixed in
  signed commits `07be6b3`, `d8f9f6f`, `d465d03`, `72a3463`, `603b8ab`,
  `2d38250`, `43c7644`, and `617f544`; N-07 (844×390 landscape shows the
  desktop rail) was accepted as an observation pending real-device review.
  WP5 real-browser axe findings (`label-content-name-mismatch` on avatar/trip
  rows/balance cards and dark More-sheet active-trip meta contrast) were fixed
  in `77e3024`. Password-toggle `aria-pressed` remains a logged minor
  observation.

---

## Decisions that diverged from the original plan

D1–D8 record the accepted decisions. The remaining Phase 1 pivots from the
original plan, with evidence:

- **P1.1 Recovery hardening (D6):** require the complete stored-answer set
  (`401` on partial, duplicate, or unknown question IDs), consume reset tokens
  atomically inside the reset transaction, and exempt
  `/auth/forgot-password`, `/auth/verify-answers`, and `/auth/reset-password`
  from the frontend refresh/redirect interceptor so failures stay inline on the
  recovery page. See [SECURITY.md](../SECURITY.md) and
  `frontend/src/api/client.ts`.
- **P1.2A Leave requires zero balance:** `POST /trips/:tripId/members/leave`
  rejects a non-zero balance with `400`
  `Cannot leave this trip with a non-zero balance. Settle your balance first.`
  Migration `20261216120000_enforce_member_leave_zero_balance` prechecks
  historical leavers and installs `trigger_member_leave_zero_balance` on
  `Member` as a database backstop. Covered by
  `backend/tests/events.repository.integration-spec.ts` and
  `backend/tests/trips-members.integration-spec.ts`.
- **P1.2B Archived trips read-only; `SETTLED` dropped (D4):** archived trips
  reject event and member writes with `409 Trip is archived and read-only`,
  archive stays owner-only and idempotent, reads stay available, and
  `TripStatus.SETTLED` is removed by
  `20261216130000_remove_settled_trip_status`.
- **P1.2C Refund source types and caps (D5):** restrict refunds to
  `SHARED_EXPENSE`/`LOAN`, enforce per-refund and cumulative caps in the
  service and by
  `20261216140000_enforce_refund_and_posting_integrity` triggers (with
  cross-trip posting/member guards), and prove bypass rejection with raw-SQL
  tests in `backend/tests/refund-integrity.integration-spec.ts`.
- **P1.2D Adjustment amount derived from postings:** `CreateAdjustmentDto`
  removes caller-supplied `amount`; the global `ValidationPipe` (`whitelist`
  and `forbidNonWhitelisted`) rejects it with `400`, and the service stores
  `metadata.amount` as the sum of positive postings. The frontend mapper sends
  only `postings` plus optional `category`/`notes`. Covered by
  `backend/tests/events.e2e-spec.ts`, `backend/tests/events.service.spec.ts`,
  and `frontend/src/api/events.test.ts`.
- **P1.2E Refresh-token families, atomic rotation, and replay grace:**
  migration `20261216150000_add_refresh_token_family_id` backfills family ids;
  rotation uses a conditional update so concurrent refreshes have at most one
  winner; replay of a rotated/revoked token outside the grace window returns
  `401` and revokes every active token in that family. A duplicate rotated-token
  replay inside `REFRESH_REPLAY_GRACE_MS` (default `10000` ms; `0` disables
  grace) returns `401` without revoking the family so the winning child stays
  valid. See [SECURITY.md](../SECURITY.md) and
  `backend/tests/trips-members.integration-spec.ts`.
- **P1.3A Strict CSP and external theme bootstrap:** identical CSP headers are
  set at `frontend/vercel.json` and
  `frontend/nginx/default.conf.template` (`script-src 'self'`, no inline
  scripts; `style-src-attr 'unsafe-inline'` for React style props/theme
  script). The prepaint theme script moved to same-origin
  `frontend/public/theme-init.js`; `frontend/src/lib/csp.test.ts` checks both
  policies, and the `localStorage` token trade-off is documented in
  [SECURITY.md](../SECURITY.md).
- **P1.3B Production-only auth throttling:** the global throttler (100/min) is
  disabled only when `NODE_ENV=test`; the auth bucket is production-only for
  `AuthController` (5/min on register/login/recovery/change-password, 20/min on
  refresh/logout). Storage is in-memory per API instance, so limits are not
  shared across replicas without a shared backend such as Redis. Covered by
  `backend/tests/ops-config.spec.ts` and
  `backend/tests/throttling.e2e-spec.ts` and documented in
  [SECURITY.md](../SECURITY.md).

---

## Phase 3 implementation notes (non-ADR)

These notes record durable Phase 3 implementation choices without renumbering
D1–D7; see the
[Phase 3 Product Surface Plan](archive/planning/PHASE3_PRODUCT_SURFACE_PLAN.md) for the
full completion record.

- **Shared share-resolution test vectors instead of server-provided
  breakdowns.** Backend `resolveShares` remains the accounting authority; the
  frontend `eventBreakdown.resolveShares` stays display-only for persisted
  metadata. Valid-input cases live once in
  `docs/testing/vectors/share-resolution.json`, consumed by both backend Jest
  (`backend/tests/posting-engine.spec.ts`) and frontend Vitest
  (`frontend/src/lib/shareResolution.vectors.test.ts`); backend
  validation-error cases stay in backend unit tests. Event responses are not
  expanded to carry server-computed per-member breakdowns in this phase.
- **Read-only trip summary contract.** `GET /trips/:tripId/summary` (VIEWER+,
  readable on archived trips) is the single server-side source for dashboard
  spending (`totalSpent`, positive net `categories`) and the newest 5 full
  event payloads (`recentEvents`, `createdAt DESC, id DESC`). It replaces the
  frontend event-page fan-out and is read-only (no caching or writes); the
  contract is additive and can be extended later without changing the
  dashboard shape. `refundedTotal` is additive on event list/detail and summary
  recent-event payloads for refund UX; D5 service/database caps remain
  authoritative under concurrency.
- **No `Posting.tripId` denormalization at current scale.** The trip ledger
  joins `Posting` through trip members. Migration
  `20261217090000_add_read_path_indexes` adds composite descending read indexes
  for events and member ledgers only. Local EXPLAIN on seeded data (50 trips,
  500 members, 50,000 events, 100,000 postings; after ANALYZE) showed a hash
  join plus top-N sort acceptable at current scale; revisit a
  denormalized/trip-scoped key or alternate strategy only if `Posting` grows
  much larger.

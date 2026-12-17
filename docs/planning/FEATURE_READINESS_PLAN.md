# Tally — v1.1 Readiness Remediation Plan

> **Initiative name:** Tally v1.1 Readiness Remediation
> **Status:** Decisions recorded 2026-12-16 — ready for execution
> **Baseline:** `74f96f4` — source-equivalent to reverse-engineering snapshot `5ed1c96`
> **Inputs:** reverse-engineered architecture docs, `ANALYSIS.md`, source verification, and the revised Claude plan
> **Target context:** Portfolio/CV showcase with public real users; no fixed deadline; under 5 hours/week; keep Paper & Copper / Night Teal

This plan combines the original feature-readiness proposal with source-verified
findings from the reverse-engineered documentation and a code audit. It is
ordered so that correctness and security come before documentation, product
surface, and launch polish.

---

## 0. How to use this plan

### Source-of-truth rule

- **Code is authoritative for what currently exists.**
- **`docs/accounting/ACCOUNTING.md` remains normative for ledger guarantees**,
  but is revised to record deliberate pivots (for example: triggers instead of
  `REVOKE`).
- If behaviour is wrong rather than merely undocumented, **fix the code, not
  the doc**.
- Every non-trivial divergence gets one entry in `docs/DECISIONS.md` (ADR-style).

### Working conventions

- Each work item lists **decision**, **implementation**, **tests/acceptance**.
- Security and ledger-integrity fixes land before UI expansion or launch polish.
- Tests are required for every code change; database invariants need at least
  one non-mocked integration test against real PostgreSQL.
- Estimates are indicative for one developer working under the recorded D7
  constraints: under 5 hours/week, no fixed deadline.

### Priority implications of the recorded decisions

- **Public real users** means security, backups, abuse controls, and rollback
  readiness are not optional demo polish. Phase 1 and the operational items in
  Phase 5 take priority over broad UI expansion.
- **Portfolio/CV showcase** means the README, live demo, architecture story,
  and visible correctness evidence matter, but Phase 4 visual regression can
  follow the security/ledger work rather than block launch.
- **Under 5 hours/week, no fixed deadline** means ship in small, tested slices
  and keep the critical path narrow: recovery fix → ledger invariants → CSP /
  ops → docs → essential product/launch items → deferred polish.

---

## Phase 0 — Decisions (resolved 2026-12-16)

These choices are now the baseline for implementation. Copy them into
`docs/DECISIONS.md` during Phase 2.

| ID | Decision | Recorded choice | Implementation consequence |
|---|---|---|---|
| D1 | **Append-only mechanism** | **Triggers + optional revoke** | Keep the existing append-only triggers as the guaranteed mechanism. Add a migration that conditionally revokes `UPDATE`/`DELETE` on `Posting` and `BusinessEvent` from `app_runtime` if that role exists. Document both mechanisms; triggers remain the floor if the role is absent or owner-run. |
| D2 | **`BalanceSnapshot`** | **Remove it** | Remove the model, rebuild endpoint, service path, tests, and frontend/API references in a migration. Update docs to stop describing a cache that does not exist. |
| D3 | **Node runtime** | **Node 24** | Update both Dockerfiles to `node:24-alpine` to match `.nvmrc`, CI, README, and `engines`. |
| D4 | **Archived and `SETTLED` trips** | **Read-only; drop `SETTLED`** | Archived trips block all writes (events, member add/leave, and archive itself is idempotent; D2 removes the snapshot rebuild endpoint). Reads stay available. Remove `SETTLED` from Prisma schema, API/frontend types, labels, and tests. Postgres cannot drop a single enum value directly, so use an enum-recreation migration after checking no rows use `SETTLED`. |
| D5 | **Refund rules** | **Cap + restrict types** | Allow refunds only for `SHARED_EXPENSE` and `LOAN`. Enforce single-refund and cumulative cap (`SUM(refunds) <= original.amount`) in the service layer and with a concurrency-safe DB trigger/lock. Add integration tests that bypass services. |
| D6 | **Recovery flow and enumeration posture** | **Fix bypass; accept enumeration** | Require all stored security answers now, but keep the usable question-lookup UX and explicitly document account/question enumeration as an accepted trade-off. Remove false "generic" comments and doc claims. Revisit email-based reset later if public-user risk warrants it. |
| D7 | **Product scope** | **Portfolio/CV; public real users; no fixed deadline; <5 hrs/week; keep Paper & Copper / Night Teal** | Prioritise security/ledger correctness and essential operations before optional feature breadth. Keep the redesign and finish accessibility/polish incrementally. |

**D1 operating note:** when implementing the conditional revoke migration, run
the role/grant check against Neon via SQL catalog queries (`pg_roles`,
`information_schema.role_table_grants`; `\du`/`\dp` meta-commands are
unavailable in the Neon SQL editor) and confirm the runtime `DATABASE_URL`
does not use the role owner. If `app_runtime` is absent, the migration should
no-op cleanly and triggers remain the official enforcement mechanism.

---

## Phase 1 — Correctness and security fixes (highest priority)

Order within this phase matters: recovery first, then ledger invariants, then
hardening.

### P1.1 Recovery flow hardening (first)

**Problems verified in source**

1. `VerifyAnswersDto.answers` allows 1–4 answers, and `AuthService.verifyAnswers`
   validates only submitted answers. Knowing one answer to a stored question is
   enough to obtain a reset token. This is the highest-impact bug.
2. Wrong recovery answers return HTTP 401, but only `/auth/login`,
   `/auth/register`, and `/auth/refresh` are exempted from the Axios
   refresh/redirect interceptor. An unauthenticated user can be redirected to
   `/login` instead of seeing the inline error.
3. `forgot-password` returns `{ found, questions }`, exposing account existence
   and recovery questions. `MembersService.addMember` returns `404 User not
   found` for unknown emails vs `409` for active members, also revealing
   account existence to authenticated trip admins.
4. Reset-token consumption is a read-then-transaction update without a
   conditional check; concurrent redemption can race.

**Implementation**

- Require all stored security questions for the user to be submitted, with no
  duplicate question IDs and no extra unknown IDs. Compare against the complete
  stored set, not just the submitted loop.
- Make reset-token consumption atomic (`updateMany` conditioned on unused,
  unexpired token or equivalent row lock) and reject concurrent reuse.
- Exempt public recovery endpoints (`/auth/verify-answers`,
  `/auth/reset-password`, `/auth/forgot-password`) from the 401 refresh/redirect
  interceptor so inline errors work. Add an interceptor test proving a failed
  verification stays on the recovery page.
- Apply D6's accepted-enumeration decision: keep the current usable question
  lookup, remove the false "deliberately generic" comment/claim from
  `MembersService` and docs, and document the account/question-disclosure
  trade-off in `docs/DECISIONS.md` and `SECURITY.md`. Do not claim a one-line
  uniform response hides existence while real question text is still returned.
- Add-member: use uniform failure messaging where practical without weakening
  the admin workflow; acknowledge that a successful add still proves account
  existence and is lower risk because the route requires trip ADMIN+.
- Add the missing `GET /auth/security-questions` / recovery tests for partial
  answers, duplicate IDs, unknown IDs, replay, and concurrent redemption.

**Tests / acceptance**

- Submitting one correct answer when the user has two stored questions returns
  401.
- Submitting duplicate IDs does not satisfy the answer requirement.
- Wrong answers show an inline error and do not navigate to `/login`.
- A reset token succeeds exactly once even under concurrent requests.
- Unknown-email responses match the documented D6 behaviour and are covered by
  a regression test.

### P1.2 Ledger and domain invariants

**A. Leaving with a non-zero balance**

- Block `leaveTrip` unless the member's current balance is zero.
- Audit existing data for members with `leftAt != null` and non-zero balances;
  settle or reconcile before enabling the guard.
- Add a test asserting active trip `totalSum == 0` after members leave, and
  integration coverage for the leave guard.
- Consider a DB trigger if the invariant must survive direct writes; service
  guard alone is not a database constraint.

**B. Archived trip write policy (D4)**

- Make archived trips read-only across all write routes: event creation and
  member add/leave (D2 removes the snapshot rebuild endpoint). Archive itself is
  idempotent; reads stay available.
- Remove `TripStatus.SETTLED` from Prisma schema, generated client usage,
  backend types, frontend `TripStatus` types/status labels, and tests. Use an
  enum-recreation migration (Postgres cannot drop a single enum value directly)
  after verifying no existing rows use `SETTLED`.
- Add integration tests for write rejection on archived trips and removing all
  `SETTLED` paths.

**C. Refund integrity (D5)**

- Same-trip service validation for posting members and refund sources already
  exists in `EventsService`; add tests for it rather than rediscovering it.
- Restrict refund sources to `SHARED_EXPENSE` and `LOAN` only (D5), in the
  service and database layer.
- Add the missing **database-level** protections:
  - cross-trip guard: `Posting.memberId`'s member must belong to the event's
    trip;
  - refund source must belong to the same trip;
  - cumulative refund total for a source event must not exceed the source
    amount (`SUM(refunds) <= original.amount`), using a locking/trigger approach
    so concurrent refunds cannot race;
  - allowed refund source types per D5.
- Add raw-SQL integration tests that bypass the service layer and prove the
  database rejects each bad write.
- Audit existing refund events before adding the cumulative constraint; resolve
  or document any historical over-refunds.

**D. Adjustment amount semantics**

- Derive `BusinessEvent.amount` from the adjustment postings (for example,
  total positive posting movement) and remove the caller-supplied `amount` from
  the API contract, or validate it strictly against postings. Recommendation:
  derive it.
- Update DTO, frontend types/API mapping, event display logic if needed, and
  add unit + e2e tests for mismatched/missing amounts.

**E. Refresh-token reuse detection**

- Add a `familyId` to `RefreshToken` via a Prisma migration: new family on
  login, inherited on refresh, fresh family on change-password after revoking
  all other sessions.
- On replay of a revoked token, revoke the active tokens in that family and
  return 401.
- Make rotation atomic under concurrency: conditionally revoke the presented
  token inside the transaction and handle two simultaneous refresh requests
  without creating two valid children.
- Add tests for replay, family revocation, and concurrent refresh race.

**F. Schema and runtime decisions (D1–D3)**

- **D1 conditional revoke:** add a migration that checks for role
  `app_runtime` and revokes `UPDATE`/`DELETE` on `Posting` and `BusinessEvent`
  if present. Keep the existing append-only trigger tests and add a migration
  test/check proving the migration succeeds both with and without the role.
  Document that triggers remain the effective guarantee for owner/superuser
  connections.
- **D2 remove `BalanceSnapshot`:** drop model/table, `POST
  /trips/:tripId/ledger/rebuild-snapshots` controller/service path, related
  tests/mocks/fixtures/truncate statements, frontend types/docs references, and
  update docs to remove cache claims.
- **D3 Node 24:** update `backend/Dockerfile` and `frontend/Dockerfile` to
  `node:24-alpine`; verify local CI/build compatibility.

### P1.3 Security hardening

**A. CSP at Vercel and nginx**

- Add a strict `Content-Security-Policy` header for the SPA in both deployment
  targets (Vercel headers/rewrites config and nginx template).
- Account for:
  - the inline theme pre-paint script in `frontend/index.html` (externalise it
    or allow its hash);
  - React inline `style` props (`style-src` will need a deliberate policy or
    refactoring);
  - Sentry ingest endpoints in `connect-src` when `VITE_SENTRY_DSN` is set.
- Add header verification to deployment/CI or a manual smoke check.
- Keep the `localStorage` token trade-off documented; CSP reduces XSS impact
  but does not make `localStorage` equivalent to httpOnly cookies.

**B. Ops verification**

- Confirm production `NODE_ENV=production` (auth throttling is disabled outside
  production, while the global throttler is disabled only in test).
- Document that in-memory rate limiting is per instance and would need shared
  storage if the API scales horizontally.
- Keep `REVOKE` vs trigger decision from D1 reflected in migrations/docs.

---

## Phase 2 — Reconcile documentation (about 2 days)

Treat this as a repository-wide sweep, not one-line edits.

- **Rename `TripLedger` → `Tally`** across `docs/accounting/ACCOUNTING.md`,
  `docs/architecture/ARCHITECTURE.md`, and any other references.
- **Append-only mechanism:** update every mention in README, ACCOUNTING §§3.1,
  3.3, 3.9, 3.9.1, PROJECT_CONTEXT §9.4, ARCHITECTURE, DEPLOYMENT, and
  RELEASE_CHECKLIST to match D1. Do not claim migrations contain revokes unless
  they do.
- **Frontend design drift:** update PROJECT_CONTEXT §13 and README to describe
  Paper & Copper / Night Teal, custom CSS, self-hosted fonts, and no Tailwind or
  Framer Motion.
- **Architecture claims:** fix the folder tree and the "Prisma only in
  repository" claim; read services call Prisma directly, while
  `EventsRepository` owns event/posting writes.
- **`BalanceSnapshot` removal (D2):** remove cache/snapshot claims and endpoint
  references from ACCOUNTING, PROJECT_CONTEXT, ARCHITECTURE, README,
  DEPLOYMENT/RELEASE_CHECKLIST, and docs indexes.
- **Node runtime (D3):** update any Node 22 references in README/DEPLOYMENT to
  Node 24 once Dockerfiles are aligned.
- **Index drift:** update `docs/README.md` and root README from H1–H10 to
  H1–H11; this plan is already linked from `docs/README.md`.
- **DEPLOYMENT.md:** fix duplicate step numbering in Render provisioning.
- **RELEASE_CHECKLIST.md:** re-baseline to the next release (v1.1.0), cover
  recovery/metadata migrations and new security tests, and mark manual QA,
  backup, and restore-drill items honestly. Because Tally targets public real
  users, the restore drill and backup verification should be completed, not
  left permanently unchecked.
- **Add `docs/DECISIONS.md`:** record the resolved D1–D7 choices plus each
  deliberate divergence with one-line rationale (for example: triggers plus
  conditional revoke; `BalanceSnapshot` removed; Node 24; archived trips
  read-only and `SETTLED` dropped; refunds capped/restricted; enumeration
  accepted; Paper & Copper retained).
- **Add a "Decisions that diverged from the original plan" section** to
  ACCOUNTING (or link to DECISIONS) so the read is engineering maturity rather
  than drift.
- If the reverse-engineering docs are imported into
  `docs/reverse-engineering/`, fix their minor issues: the unit-test config
  attribution in doc 02 and the nginx/healthcheck wording in doc 07.
- If `ANALYSIS.md` is kept in the repository, correct its known false claims
  (refund restrictions handled in app code; add-member avoids enumeration) and
  add the partial-answer finding.

---

## Phase 3 — Complete the product surface (about 1 week)

The API supports capabilities the UI does not expose; this looks unfinished in
a demo. Under the under-5-hours/week constraint, do these in priority order:

1. archive trip and leave trip UI (small, existing hooks, plus archived
   read-only guard);
2. refund creation UI (member+) and adjustment creation UI (admin+, role-gated);
3. event/ledger indexes with deterministic `orderBy` tie-breakers;
4. trip-summary endpoint and share-resolution test vectors/server breakdowns.

Details:

- **UI for missing event types and actions:**
  - refund creation (member+), using the existing API method and refund
    metadata display;
  - adjustment creation (admin+), with role-gated controls;
  - archive trip and leave trip, using the existing hooks;
  - add empty/error/confirmation states and tests for each.
- **Trip-summary endpoint:** move dashboard aggregation
  (`summarizeSpending` + refund category/original-event logic) server-side so
  the dashboard no longer fetches every event page in parallel. Keep the
  frontend fallback/tests aligned.
- **Database indexes and deterministic ordering:**
  - events: `(tripId, createdAt DESC, id DESC)` and update list `orderBy` to
    include `id DESC` (an index alone will not help if ordering is ambiguous);
  - member ledger composite index supporting `(memberId, createdAt DESC, id DESC)`;
  - consider trip-ledger ordering/index strategy, noting `Posting` has no
    `tripId` column and joins through `Member`.
- **Share-resolution duplication:** either include server-provided breakdowns
  in event responses or add shared test vectors that both backend
  `resolveShares` and frontend `eventBreakdown.resolveShares` must pass.

---

## Phase 4 — Frontend finish (about 1–2 weeks, scope-dependent)

D7 is decided: keep and finish Paper & Copper / Night Teal. With under 5
hours/week and a portfolio/CV focus, do the manual accessibility pass first and
schedule the Playwright suite after the security/ledger fixes and a working
public launch.

- Finish the Paper & Copper / Night Teal design system consistently across all
  pages, modals, empty/error/loading states, and mobile layouts.
- Run a real manual axe and keyboard walkthrough (focus trap, focus
  restoration, Escape/overlay close, reduced-motion checks) and record results.
- Add Playwright visual regression coverage in both themes at the documented
  breakpoints (about 360, 390, 768, 820, 1024, 1440px) for the key pages: auth,
  trips list, dashboard, balances, ledger, settle-up, settings, event details,
  and modals.
- Trim Playwright coverage to the pages that matter; defer full visual
  regression until core work is done if time is tight.

---

## Phase 5 — Launch readiness (about 3–4 days)

Because Tally targets **public real users**, treat operations and abuse
controls as launch requirements, not optional polish.

- **README:** one-paragraph pitch, screenshots or short GIF, live demo link,
  architecture diagram, "why a ledger" section, design decisions/trade-offs,
  and setup/test commands. The CI badge and `v1.0.0` tag already exist; add a
  coverage badge and tag the next release (for example v1.1.0) after the plan.
- **Demo access:** add a seeded demo account/trip without committing credentials
  or exposing write access. Because D4 makes archived trips read-only, an
  archived demo trip is a natural read-only demo. Include cleanup/reset
  procedure and keep demo credentials clearly non-production.
- **Public operations:** complete a Neon backup/restore drill, verify PITR
  settings, confirm alerting/error visibility (Sentry or logs), and document
  rollback and incident steps. Add shared rate-limit storage only if the API
  scales beyond one instance.
- **Render cold start:** add a slow-loading message/retry on the frontend and
  decide whether to add a warm-up ping or simply document the free-tier
  limitation.
- **Document trade-offs:** lead with the posting engine, immutable journal, and
  database invariants; explain tokens in `localStorage` + CSP, security-question
  recovery (including accepted enumeration trade-off per D6), and free-tier
  constraints honestly.
- **Final verification:** run CI gates locally/remotely, run the live smoke
  journey, update README screenshots, and record release notes.

---

## Suggested sequencing

1. ~~Phase 0 decisions~~ — resolved 2026-12-16.
2. P1.1 recovery + Axios fix (security first).
3. P1.2 ledger invariants (leave balance, archived read-only + drop `SETTLED`,
   refund rules, adjustment amount, refresh families) and P1.3 CSP/ops.
4. Phase 2 documentation sweep.
5. Phase 3 product surface, in the priority order above.
6. Phase 5 public-operations/launch essentials.
7. Phase 4 manual accessibility pass, then visual regression and polish.

## Indicative effort at under 5 hours/week

These are rough planning buckets, not deadlines:

- Phase 1: around 4–6 weeks.
- Phase 2: around 1–2 weeks.
- Phase 3 essentials + Phase 5 launch readiness: around 4–6 weeks.
- Phase 4 continued polish/visual regression: as time allows after launch.

## Remaining execution inputs

No product decisions remain open. When implementing D1's conditional revoke
migration, capture Neon `pg_roles` and
`information_schema.role_table_grants` output to confirm the runtime role name
and grants (`\du`/`\dp` meta-commands are unavailable in the Neon SQL editor);
if `app_runtime` is absent, the migration should no-op and triggers remain
the official guarantee.

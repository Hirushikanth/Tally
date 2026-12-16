# Decisions

Architecture Decision Records (ADRs) for deliberate choices and divergences from
earlier plans or architecture docs. Each entry records the decision, context,
and consequences.

The remaining Phase 0 decisions (D4–D5, D7) are tracked in
[the v1.1 readiness plan](planning/FEATURE_READINESS_PLAN.md) and will be
recorded here during the Phase 2 documentation sweep.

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
4. **Keep the operating check explicit.** Against Neon, the owner should run
   `\du`, `\dp "Posting"`, and `\dp "BusinessEvent"` and confirm that the
   runtime `DATABASE_URL` uses `app_runtime` rather than the owner role. This
   production/Neon check was not performed as part of this change (no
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

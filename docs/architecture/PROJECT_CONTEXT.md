# Tally — Complete Project Context

> **Purpose of this document:** this is the single source of truth for the
> Tally project. It is written so that an agentic AI with no other context
> could implement the entire system correctly from this file alone. Every
> decision recorded here was deliberate; nothing is a placeholder. Where a
> decision is explicitly deferred, it is labeled as such — assume nothing
> beyond what is written.
>
> Companion documents (authoritative and kept consistent with this file):
> [`docs/accounting/ACCOUNTING.md`](../accounting/ACCOUNTING.md),
> [`docs/architecture/ARCHITECTURE.md`](ARCHITECTURE.md),
> [`backend/prisma/schema.prisma`](../../backend/prisma/schema.prisma) (the
> single authoritative database schema), [`docs/DECISIONS.md`](../DECISIONS.md),
> and [`SECURITY.md`](../../SECURITY.md). `docs/archive/planning/DEVELOPMENT_TIMELINE.md`
> is kept as historical planning context.
> If any statement in this document ever conflicts with `docs/accounting/ACCOUNTING.md`
> specifically, `docs/accounting/ACCOUNTING.md` wins — it is the accounting constitution.

---

## 1. Identity

- **Name:** Tally
- **One-line pitch:** A ledger-based collaborative expense management platform for trips, roommates, and groups — built on real accounting principles, not ad-hoc splitting math.
- **Guiding principle:** *A ledger never lies.* Every financial answer the app ever shows must be traceable back to the transactions that produced it.

---

## 2. Problem Statement

Groups of people (trip companions, roommates, clubs) constantly exchange money — one person pays a hotel bill, another lends a friend cash, a debt gets partially repaid, a refund arrives and needs to be redistributed. Existing expense-splitter apps answer "who owes whom right now" but silently discard *how* that number was reached, and they let balances be edited directly, which means mistakes are invisible and unrecoverable.

Tally answers a different, harder question: **what happened, in order, and can every number be proven from that history?** The system is architecturally incapable of losing or silently correcting a financial fact — corrections are new events, not edits.

---

## 3. Core Philosophy

1. **Event-driven.** Every financial fact enters the system as an immutable Business Event. Nothing is ever recorded by directly setting a balance.
2. **Ledger-first.** A single, unified, append-only journal (`Posting` table) per Trip is the one source of truth. Balances, ledger views, and reports are all *derived* from it, never stored as independent truth.
3. **Immutable history.** Nothing is ever deleted or updated once written. Mistakes are corrected by appending a new event that nets out the error, leaving both the mistake and the fix visible forever.
4. **No mistakes by construction, not by convention.** Every invariant that matters (postings sum to zero, every event has at least one posting, refunds reference a real prior event, financial rows are never mutated) is enforced at the database level via constraints and triggers — not merely hoped for via careful application code.

---

## 4. Scope Decisions for v1 (explicit, deliberate)

These were actively chosen, not defaulted into — do not "helpfully" add scope back in without re-reading this section:

| Decision | Chosen | Explicitly NOT doing (v1) |
|---|---|---|
| Currency | Single currency per trip (`Trip.currency`, informational only) | No multi-currency conversion, no FX gain/loss accounts, no historical exchange rates |
| Chart of Accounts | **"Positions only"** — the only account type is a Member Account (one balance per member per trip) | No Expense/Asset/Liability/Equity ledger accounts. Category is metadata for reporting, never a posting target |
| Wallets | Not modeled | No Cash/Bank/Credit Card account tracking; the system does not know where money physically sits |
| Real-time sync | Not implemented | No WebSockets/SSE; client refetches via query invalidation after a successful write |
| Architecture style | Layered monolith with a pure accounting core | No microservices, no message queue/event bus — single synchronous request/response backend |
| Debt simplification | Read-only suggestion feature | Never persisted as a transaction unless the user explicitly acts on it by recording a real `SETTLEMENT` event |

**Future extension path (non-binding, documented so a future rewrite isn't surprised):** if Tally ever needs to answer "where did the trip's money actually go" (true trip-level bookkeeping, not just relative positions), the Chart of Accounts would need to grow to include Expense/Asset/Equity accounts, and the simplified N-party zero-sum invariant (§6 below) would be replaced by a full debit-column = credit-column model. This is not being built now.

---

## 5. Glossary — Exact Meaning of Every Domain Term

- **Trip** — a group/context containing Members and a shared financial history. Functions like a WhatsApp group with a ledger attached.
- **Member** — a User's participation within one specific Trip. One Member row per (Trip, User) pair. Owns exactly one running balance in that Trip.
- **Business Event** — the *only* way a financial fact enters the system. An immutable record of something that happened in the real world, described in human/business terms (never accounting terms: no "debit," "credit," "account" anywhere near a Business Event). See §7 for the exhaustive list of types.
- **Posting** — a single signed amount attributed to one Member, produced by the Posting Engine from a Business Event. The `Posting` table **is** the unified ledger/journal.
- **Ledger** — not a separate stored structure. "A member's ledger" = all Postings where `memberId = X`, ordered by time. It is a filtered *view*, not a table per member.
- **Balance** — `SUM(Posting.amount)` for a given member. Always computed live from Postings, never stored as a separate balance record.
- **Posting Engine** — the pure-function accounting core that turns a Business Event's financial facts into a balanced array of Postings. Has no database access, no HTTP awareness, no side effects.
- **Settlement Suggestion** — a computed, non-persisted recommendation (e.g. "A should pay C $50 to simplify debts"). Never a Business Event. Becomes real only if a user records an actual `SETTLEMENT` event for the suggested payment.
- **Chart of Accounts** — in this system, reduced to a single account type: the Member Account. See §6.

---

## 6. Chart of Accounts & Sign Convention

**The entire Chart of Accounts, v1:**
```
Member Account (one per Member per Trip)
```
No Expense, Asset, Liability, Equity, or Revenue accounts exist. Category (e.g. "Food," "Fuel") is stored as metadata on the Business Event for filtering/reporting only, and must never be visible to, or used by, the Posting Engine.

**Sign convention (absolute, applies everywhere without exception):**
> **Positive balance = this member should RECEIVE money.**
> **Negative balance = this member OWES money.**

**Generalized invariant** (replaces classical two-column debit=credit, since there's only one account type):
> For every Business Event, the signed amounts across all Postings it produces must sum to exactly zero.

---

## 7. Business Event Types — Exhaustive, With Posting Rules

Six types exist in v1. No others. A new financial scenario must be modeled as one of these six, or this document must be amended first.

| Type | Real-world meaning | Posting rule | Notes |
|---|---|---|---|
| `SHARED_EXPENSE` | One or more people paid for something on behalf of a group, split some way | For each payer: `posting = amountPaid − shareOwed`. For each non-paying participant: `posting = −shareOwed`. | Supports **multiple payers** natively — see §7.1 for worked math. Split methods supported: Equal, Percentage, Exact Amount, Shares, Custom. |
| `LOAN` | One person gives another money outside any shared expense | Lender: `+amount`. Borrower: `−amount`. | |
| `REPAYMENT` | Cash moves to reduce a previously created debt | Cash payer: `+amount`. Cash receiver: `−amount`. | **Implemented via the exact same function as `SETTLEMENT`** — see §7.2. Type is a label only. |
| `SETTLEMENT` | Cash moves between members to true up balances | Cash payer: `+amount`. Cash receiver: `−amount`. | Mechanically identical to `REPAYMENT`. Distinguished only by user intent/metadata, never by posting logic. |
| `REFUND` | Money comes back from a third party (vendor, hotel), related to a prior event | Reverses the original event's postings, scaled by `refundAmount / originalAmount`, sign-flipped. Never computed independently of the source event. | **Must** carry `refundOfId` pointing to a prior `SHARED_EXPENSE` or `LOAN` event in the same Trip; missing `refundOfId` is rejected by a `CHECK` constraint, and wrong source type or cross-trip sources are rejected by the service and DB trigger. The per-refund cap (`refundAmount <= original.amount`) is enforced in the Posting Engine/service, and the cumulative cap (`SUM(refunds) <= original.amount`) is enforced in the service and a database trigger (see §9.4 and `docs/DECISIONS.md` D5). See §7.3 for worked math. |
| `ADJUSTMENT` | Admin-entered correction, used only when no other type fits | Free-form postings, entered directly, must still sum to zero. | ADMIN+ only. Should be rare; frequent use signals a missing event type, not normal workflow. The caller supplies only postings; the stored event `amount` is derived as the sum of positive postings. |

### 7.1 Shared Expense — Multi-Payer Netting (worked example)

Hirushi and Kasun jointly pay $100 for a hotel ($60 from Hirushi, $40 from Kasun), split 5 ways ($20 each) among Hirushi, Kasun, Amal, Sahan, Nimal:

| Member | Paid | Owes (share) | Posting |
|---|---|---|---|
| Hirushi | 60 | 20 | **+40** |
| Kasun | 40 | 20 | **+20** |
| Amal | 0 | 20 | **−20** |
| Sahan | 0 | 20 | **−20** |
| Nimal | 0 | 20 | **−20** |

Sum = 40+20−20−20−20 = **0** ✓. If a member is only a payer (not a participant), `shareOwed = 0`. If only a participant, `amountPaid = 0`. Same formula, no special cases.

### 7.2 Cash Movement (Repayment / Settlement) — Single Implementation

```typescript
function createCashMovement(input: {
  tripId: string;
  cashPayerId: string;    // hands over real money
  cashReceiverId: string; // receives real money
  amount: number;
  type: 'REPAYMENT' | 'SETTLEMENT'; // label only — stored on BusinessEvent, never branched on
  notes?: string;
}) {
  const postings = [
    { memberId: input.cashPayerId, amount: input.amount },
    { memberId: input.cashReceiverId, amount: -input.amount },
  ];
  // saveEvent() persists BusinessEvent + postings atomically, validating zero-sum
}
```
**Rule:** if a posting-calculation function ever contains `if (type === 'REPAYMENT')`, that is a specification violation. The UI may show different icons/labels; the backend posting logic must be blind to the difference.

### 7.3 Refund — Proportional Reversal (worked example)

Partial refund of $40 on the original $100/5-way shared expense above (each original participant owed $20, i.e. posting was −20; Hirushi's posting was +80 as sole payer in the simple single-payer version):

Ratio = 40/100 = 0.4. Each original posting is scaled by this ratio and sign-flipped:
- Hirushi: original +80 → refund posting **−32**
- Kasun: original −20 → refund posting **+8**
- Amal: original −20 → refund posting **+8**
- Sahan: original −20 → refund posting **+8**
- Nimal: original −20 → refund posting **+8**

Sum = −32+8+8+8+8 = **0** ✓. This guarantees a refund can never be "invented" — it is always mechanically derived from a real prior transaction via `refundOfId`, never recomputed from scratch with fresh assumptions.

---

## 8. Ledger Rules & Invariants (Non-Negotiable)

1. **Single unified journal per Trip.** No per-member ledger tables. A member's ledger is a filtered query over `Posting`.
2. **Balances always derived live, never stored as truth.** `Balance(member) = SUM(Posting.amount) WHERE memberId = member`. There is no stored balance cache table; every balance read is computed from `Posting` rows.
3. **History is immutable.** Postings and Business Events are never updated or deleted after creation. `BEFORE UPDATE OR DELETE` triggers on `Posting` and `BusinessEvent` are the guaranteed enforcement for all roles and connections, including the table owner and superuser. When the restricted `app_runtime` role exists, a separate conditional migration also revokes `UPDATE`/`DELETE` on both tables from `app_runtime` as defense in depth; if the role is absent that migration is a clean no-op (see `docs/DECISIONS.md` D1).
4. **Zero-sum invariant enforced at write time.** `SUM(Posting.amount WHERE businessEventId = X) == 0`, checked before commit, both in application code and via a deferred Postgres constraint trigger.
5. **Zero-sum validation lives in one shared helper.** Posting calculation functions and `EventsRepository.saveEvent` both call the shared `validateZeroSum` guard; services never persist Business Events or Postings independently.
6. **A Business Event's creation and its Postings are one atomic transaction.** A Business Event must never exist in the database without its Postings, even transiently — both writes succeed together or neither commits.
7. **Corrections never mutate; they append.** Fixing a mistake means creating a new event (`ADJUSTMENT` or a reversal + corrected re-entry), never touching the original rows. The audit trail always shows both the mistake and the fix.
8. **Debt simplification never touches the ledger.** It is a read-model computed on demand from current balances, presented only as a suggestion, and becomes real only when the user records an actual `SETTLEMENT` event.
9. **The UI never constructs a Posting directly**, never displays ledger-account terminology ("debit"/"credit"/"account"; ordinary user-login "account" wording is fine), and never lets the Posting Engine see `category`/`notes`/`attachments` — those are split off as metadata at the Service/Controller boundary before reaching the engine.
10. **The Posting Engine is the only code path permitted to create a Posting.**

### 8.1 Validation Checklist (must hold at all times — map 1:1 to tests)

- [ ] Every Business Event has ≥1 Posting, and postings sum to exactly 0 (application `validateZeroSum` guard plus deferred database constraint triggers).
- [ ] Every Posting references exactly one valid Member and one valid Business Event, and the Member belongs to the same Trip as the event (service validation plus database triggers).
- [ ] No Posting or Business Event row is ever updated after creation: `BEFORE UPDATE OR DELETE` triggers guarantee this for all roles and connections, with a conditional `REVOKE UPDATE, DELETE` from `app_runtime` when that role exists as defense in depth.
- [ ] Every `REFUND` has a valid, non-null `refundOfId` (enforced by a `CHECK` constraint) pointing to a prior `SHARED_EXPENSE` or `LOAN` event in the same Trip; the single-refund cap (`refundAmount <= original.amount`) and cumulative cap (`SUM(refunds) <= original.amount`) hold, enforced by service/Posting Engine checks and database triggers (D5).
- [ ] An archived Trip rejects all trip-scoped writes with 409 `Trip is archived and read-only` while remaining readable; archiving is owner-only and is not a delete. `TripStatus.SETTLED` does not exist (D4).
- [ ] A member cannot leave while their `SUM(Posting.amount)` is non-zero; the owner cannot leave; enforced in the service plus a database trigger.
- [ ] A member's displayed balance always equals live `SUM(Posting.amount)` for that member; no cached or stored balance exists.

---

## 9. Data Model

### 9.1 Entities (high-level summary)

The single authoritative schema is
[`backend/prisma/schema.prisma`](../../backend/prisma/schema.prisma); do not
duplicate it here. At a high level it defines:

- `User` — a registered account (`id`, `name`, unique `email`, bcrypt `passwordHash`, `createdAt`) linked to memberships, created trips/events, refresh tokens, security questions, and password-reset tokens.
- `RefreshToken` — opaque rotating refresh token stored as a SHA-256 `tokenHash` only, with `familyId` grouping a rotation chain, `expiresAt`, optional `revokedAt`, and optional unique `replacedByTokenId` linking a rotated token to its successor.
- `SecurityQuestion` — per-user recovery question and bcrypt-hashed `answerHash`, unique per `(userId, question)`.
- `PasswordResetToken` — single-use recovery token stored as a SHA-256 `tokenHash` with `expiresAt` and optional `usedAt`.
- `Trip` — a group plus shared financial context (`id`, `name`, optional `description`, `currency` default `LKR`, `status`, `createdBy`, `createdAt`).
- `Member` — a User's participation in one Trip, unique per `(tripId, userId)`, with `role` (`MemberRole`), `joinedAt`, and optional `leftAt`.
- `BusinessEvent` — the human-facing "what happened" record (`id`, `tripId`, `type`, optional `notes`/`category`, `amount` in integer minor units, `createdBy`, `createdAt`, optional self-relation `refundOfId`, attachments, and JSON `metadata` for human-facing detail such as payers/split/lender/borrower; `metadata` is display-only and never consumed by the Posting Engine).
- `Attachment` — receipt/image/PDF metadata linked to a BusinessEvent (`url`, `fileType`, `uploadedAt`).
- `Posting` — the accounting-facing "what moved" journal row (`id`, `businessEventId`, `memberId`, signed `amount` in integer minor units, `createdAt`).

Enums: `TripStatus` is `ACTIVE | ARCHIVED` (`SETTLED` was removed);
`MemberRole` is `OWNER | ADMIN | MEMBER | VIEWER`; `BusinessEventType` is
`SHARED_EXPENSE | LOAN | REPAYMENT | SETTLEMENT | REFUND | ADJUSTMENT`.
For `ADJUSTMENT`, the stored event `amount` is derived from the sum of positive
postings rather than supplied by the caller.

### 9.2 Key Relationships

- `User 1—N Member` and `Trip 1—N Member` — one Member row per participant, unique per `(tripId, userId)`; role lives on Member.
- `User 1—N RefreshToken`, `User 1—N SecurityQuestion`, `User 1—N PasswordResetToken` — auth/recovery records (cascade on user delete).
- `RefreshToken` rotation chain — `replacedByTokenId` points to the successor and `familyId` groups the chain for reuse detection.
- `Trip 1—N BusinessEvent` — every event belongs to exactly one Trip.
- `BusinessEvent 1—N Posting` — every event produces one or more Postings.
- `BusinessEvent 0—1 BusinessEvent` (self-relation, `refundOfId`) — a `REFUND` event points back at the original event it reverses.
- `Member 1—N Posting` — a member's ledger is `Posting` filtered by `memberId`.
- `BusinessEvent 1—N Attachment` — receipts/images/PDFs linked to an event.

### 9.3 Authoritative Schema and Migrations

The full schema lives in
[`backend/prisma/schema.prisma`](../../backend/prisma/schema.prisma), and SQL
migrations live in `backend/prisma/migrations/` (14 migrations, applied with
`prisma migrate deploy`; the full list is in §10.5). Do not duplicate the
schema in this document. If models change, update the canonical schema and the
high-level summary above together. `docs/DECISIONS.md` records the decisions
behind recent migrations (D1 conditional revoke, D2 removal of the old balance
cache table, D4 `TripStatus.SETTLED` removal and archived read-only, D5
refund/posting integrity). Migration `20261217090000_add_read_path_indexes`
adds the read-path indexes `BusinessEvent(tripId, createdAt DESC, id DESC)` and
`Posting(memberId, createdAt DESC, id DESC)`, drops the redundant
`Posting(memberId)` index, and leaves `Posting` without a `tripId` column.
Migration `20261218000000_refund_trigger_advisory_lock` replaces the refund
trigger's source-row lock with a transaction-scoped advisory lock so restricted
append-only roles (`app_runtime`, no UPDATE grant) can insert refunds.

### 9.4 Database-Level Invariant Enforcement

Applied via the Prisma migrations in `backend/prisma/migrations/`:

1. **Append-only enforcement (D1):** `BEFORE UPDATE OR DELETE` triggers on `Posting` and `BusinessEvent` (`20260730110000_enforce_invariants`) are the guaranteed mechanism for all connections, including owner/superuser. When the restricted runtime role `app_runtime` exists, the conditional migration `20261216160000_conditional_revoke_append_only_privileges` also revokes `UPDATE`/`DELETE` on both tables from it as defense in depth; if the role is absent the revoke no-ops.
2. **Zero-sum trigger:** a `DEFERRABLE INITIALLY DEFERRED` constraint trigger on `Posting`, firing at transaction commit, checking `SUM(amount) WHERE businessEventId = X == 0`. Deferred so multiple Posting rows from one event can be inserted within a single transaction without tripping the check on intermediate states.
3. **"≥1 posting" trigger:** a separate deferred constraint trigger on `BusinessEvent`, closing the gap where an event with zero postings would otherwise pass the zero-sum check vacuously (empty sum = 0).
4. **Refund reference constraint:** a `CHECK` constraint on `BusinessEvent`: `type != 'REFUND' OR refundOfId IS NOT NULL`.
5. **Refund integrity trigger (D5):** `trigger_enforce_refund_integrity` on `BusinessEvent` (`20261216140000_enforce_refund_and_posting_integrity`, serialization updated in `20261218000000_refund_trigger_advisory_lock`) acquires a transaction-scoped advisory lock keyed on the source event id, re-reads the source event, and requires the source to exist, belong to the same Trip, and be a `SHARED_EXPENSE` or `LOAN`; it also rejects cumulative refunds exceeding `source.amount`. The advisory lock preserves concurrent-refund serialization without requiring UPDATE privilege on `BusinessEvent`, so restricted roles under D1 can still insert refunds. The service/Posting Engine separately enforces the single-refund cap (`refundAmount <= original.amount`) and returns clean domain errors before the DB is reached.
6. **Cross-trip posting guards:** `trigger_posting_member_same_trip` on `Posting` verifies that the event and member exist and belong to the same Trip on insert/update, and `trigger_member_trip_matches_postings` on `Member` prevents moving a member to another Trip while existing Postings belong to a different Trip.
7. **Leave-zero guard:** `trigger_member_leave_zero_balance` on `Member` (`20261216120000_enforce_member_leave_zero_balance`) rejects setting `leftAt` while `SUM(Posting.amount) != 0` for that member. The service returns a 400 first and also blocks the owner from leaving.
8. **Archived trips read-only (D4):** every trip-scoped business/membership write service (event creation, member add/leave) calls `assertTripWritable`, which rejects writes to an `ARCHIVED` trip with 409 `Trip is archived and read-only`; reads still work, archiving is owner-only (and idempotent), and no rows are deleted. `TripStatus.SETTLED` was removed in `20261216130000_remove_settled_trip_status`.
9. **No balance cache (D2):** the obsolete balance-cache table was dropped in `20261216170000_drop_balance_snapshot`; balances are always computed live from `Posting` rows.

These database guards are backstops, not the first line of defense — application code should still validate before attempting a write, so users see clean error messages rather than raw Postgres exceptions. But the triggers exist so correctness is guaranteed even if application code has a bug.

---

## 10. System Architecture

### 10.1 Layering (strict, one-directional dependency)

```
Controllers → Application Services → Posting Engine → Repository Layer → PostgreSQL
```

- **Controllers** (HTTP layer): parse/validate requests, authenticate via JWT guard, delegate to Services. No accounting logic, no direct Prisma access.
- **Application Services** (orchestration): authorization checks, splitting incoming payloads into financial facts (→ Posting Engine) vs. metadata (→ BusinessEvent row directly), calling the Repository to persist atomically, translating domain errors into HTTP errors. Services also use `PrismaService` directly for reads, lookups, and non-event persistence.
- **Posting Engine** (pure accounting core): pure functions only — no database access, no HTTP awareness, no side effects. One function per event type, all funneled through a shared `validateZeroSum` guard. This is the one layer designed to be extractable into its own package/framework-agnostic module.
- **Repository Layer (`EventsRepository`)**: the atomic write boundary for `BusinessEvent` + `Posting[]` — it validates zero-sum and wraps the event create plus postings `createMany` in one Prisma `$transaction` (single commit or full rollback). `PrismaService` (the shared `PrismaClient` provider, in `backend/src/common/prisma/prisma.service.ts`) is not imported only by the repository: `EventsService`, `LedgerService`, `TripsService`, `MembersService`, `AuthService`, `RolesGuard`, and health checks inject it directly for reads, lookups, and non-event persistence. Only `EventsRepository` creates event/posting rows.

### 10.2 Request Flow (traced example: $100 dinner, Hirushi pays, split 5 ways)

```
1. UI → POST /trips/:tripId/events/shared-expense { amount, payers, split: { method: EQUAL, participantIds }, category, notes }
2. Controller → validates DTO, extracts `userId` from the authenticated JWT user, calls Service
3. Service → checks archived-trip writability and active membership, splits payload into financialFacts vs metadata
4. Posting Engine → computeSharedExpensePostings(financialFacts) → [{Hirushi:+80},{Kasun:-20},{Amal:-20},{Sahan:-20},{Nimal:-20}] → validateZeroSum passes
5. Service → calls `EventsRepository.saveEvent({ tripId, type, metadata: { amount, createdById, ... }, details, postings })`
6. Repository → opens transaction: INSERT BusinessEvent, INSERT Posting × 5 → commits
   → Postgres deferred triggers verify zero-sum and ≥1-posting → pass
7. Response → 201 Created
8. UI → TanStack Query invalidates balance query → refetches → Zustand/UI updates
```

This is the **only** path by which a Posting is ever created — no admin panel, script, or "quick fix" endpoint bypasses Service → Posting Engine → Repository.

### 10.3 Read Paths (lightweight CQRS split, no full event-sourcing ceremony)

- **Balance:** `LedgerService.getTripBalances` computes `SUM(Posting.amount)` per member live from Postings via a Prisma `groupBy`; there is no stored balance cache.
- **Ledger view:** `LedgerService.getMemberLedger` paginates `Posting` filtered by `memberId`, joined to `BusinessEvent`, with running balances derived from the live aggregate; `getTripLedger` exposes the unified journal.
- **Trip summary:** `GET /trips/:tripId/summary` (readable on archived trips by any active member; `401` unauthenticated; uniform `404` `"Trip not found"` with no trip data for unknown trips, cross-team users, non-members, and departed members via `TripReadGuard`) returns `{ tripId, totalSpent, categories: [{ category, amount }], recentEvents }`. `backend/src/trips/trip-summary.ts` mirrors the former frontend spending rules: only `SHARED_EXPENSE` adds spending; refunds reduce only when the original is a `SHARED_EXPENSE` (refund category if present, else original); categories normalize like the frontend known labels/fallback, non-positive totals drop, sorted amount descending then category. `recentEvents` are the newest 5 full event payloads ordered `createdAt DESC, id DESC`. The read path is read-only with one minimal-column aggregation query and one limited recent-events query.
- **Event payloads:** `GET /trips/:tripId/events` items, `GET /trips/:tripId/events/:id`, and summary `recentEvents` include an additive `refundedTotal` (cumulative refund amount for that event, `0` when none), computed with one batched `groupBy` for lists and an aggregate for detail via the shared `events/event-payload.ts`; write endpoint responses are otherwise unchanged.
- **Deterministic ordering and indexes:** event lists, summary recent events, member ledger, and trip ledger order by `createdAt DESC, id DESC`. Migration `20261217090000_add_read_path_indexes` backs event and member-ledger reads with composite descending indexes while preserving `BusinessEvent(tripId, type)` and `Posting(businessEventId)`. Trip-ledger reads join through trip members (no `Posting.tripId` denormalization at current scale; see the Phase 3 plan completion record for the EXPLAIN finding).
- **Settlement suggestions:** computed on demand by the pure `SettlementSuggestionService.computeSuggestedSettlements` (greedy min-cash-flow) from current balances; it reads balances but never writes Postings or BusinessEvents.

### 10.4 Permissions Model

Roles are ordered ascending by privilege: `VIEWER < MEMBER < ADMIN < OWNER`.
Trip-scoped reads require any active membership (VIEWER is the read floor) and
use `TripReadGuard` (with the equivalent trips-service check for trip detail):
unknown trips, cross-team users, non-members, and departed members receive the
same `404` `"Trip not found"` with no trip data, while unauthenticated callers
get `401`. Writes use `@RequireRole(...)` + `RolesGuard` to require an active
membership (`leftAt` is null) and enforce the minimum role (`403` for an active
member denied a privileged write); services add trip-aware checks (owner-only
archive/leave rules, zero-balance leave, archived-trip read-only `409`).

| Role | View trip/events/ledger | Create events (`shared-expense`, `loan`, `cash-movement`, `refund`) | Create `ADJUSTMENT` | Add members | Leave trip (self) | Archive trip |
|---|---|---|---|---|---|---|
| Owner | Yes | Yes | Yes | Yes | No (owner cannot leave) | Yes (owner only) |
| Admin | Yes | Yes | Yes | Yes | Yes (zero balance) | No |
| Member | Yes | Yes | No | No | Yes (zero balance) | No |
| Viewer | Yes | No | No | No | Yes (zero balance) | No |

- `POST /trips/:tripId/members` requires ADMIN+; it resolves an existing user by email, refuses assigning OWNER, and returns a uniform conflict for unknown accounts and already-active duplicate members; re-adding a departed member re-joins them. There is no member-removal endpoint in current code; members can only self-leave via `POST /trips/:tripId/members/leave` (VIEWER+, owner blocked, non-zero balance rejected with 400, plus the DB leave-zero trigger).
- Trip creation (`POST /trips`) is available to any authenticated user, who becomes the trip OWNER. Trip list returns only active memberships; every trip-scoped read returns the uniform `404` `"Trip not found"` with no trip data to unknown trips, cross-team users, non-members, and departed members (unauthenticated stays `401`).
- `POST /trips/:id/archive` is OWNER-only and sets `Trip.status = ARCHIVED` (idempotent); it is not a delete. There are no hard-delete endpoints for trips, members, or events, and archived trips reject trip-scoped writes with 409 `Trip is archived and read-only` while remaining readable.
- Unauthenticated requests are rejected with 401 by `JwtAuthGuard`. Denied trip-scoped reads (unknown trip, cross-team, non-member, departed member) return the uniform 404 `"Trip not found"` with no trip data via `TripReadGuard` or the trips service; active-member writes below the required role stay 403 via `RolesGuard` (or a service exception), and archived writes stay 409.
- **Frontend role/status behavior:** `frontend/src/lib/permissions.ts` mirrors `VIEWER < MEMBER < ADMIN < OWNER` and treats missing/departed members or archived trips as no write access. Trip pages show the shared `ArchivedTripBanner` read-only notice and gate controls/modals by role and status; archived trips hide all writes while reads stay available. The dashboard header wires `ArchiveTripModal` (OWNER, active, confirmation via `useArchiveTrip`), `LeaveTripModal` (non-OWNER, active, zero-balance guidance and server `400` surfacing via `useLeaveTrip`), `RefundModal` (MEMBER+, active, remaining cap from `refundedTotal`), and `AdjustBalancesModal` (ADMIN+, signed per-member allocations, live zero-sum validation, never sends `amount`). `ExpensesPage` offers refund from eligible event details and admin adjustments; `EventDetailsModal` shows refund status/action and falls back to event postings for adjustment detail. These checks are UX convenience; backend guards remain authoritative.

### 10.5 Backend Folder Structure

```
backend/
├── src/
│   ├── main.ts, app.module.ts, app.controller.ts, app.service.ts, app.controller.spec.ts
│   ├── auth/            (auth.controller.ts, auth.service.ts, auth.dto.ts, auth.module.ts,
│   │                     jwt.strategy.ts, jwt-auth.guard.ts, roles.decorator.ts, roles.guard.ts)
│   ├── common/
│   │   ├── constants.ts
│   │   ├── filters/all-exceptions.filter.ts
│   │   ├── pagination/  (paginate.ts, pagination.dto.ts)
│   │   └── prisma/      (prisma.module.ts, prisma.service.ts — shared PrismaClient provider)
│   ├── config/          (env.validation.ts, throttling.ts)
│   ├── events/          (events.controller.ts, events.service.ts, events.repository.ts,
│   │                     event-payload.ts, events.module.ts, dto/events.dto.ts)
│   ├── health/          (health.controller.ts, health.module.ts)
│   ├── ledger/          (ledger.controller.ts, ledger.service.ts, ledger.module.ts)
│   ├── members/         (members.controller.ts, members.service.ts, members.module.ts, members.dto.ts)
│   ├── posting-engine/  (posting-engine.ts, posting-engine.types.ts, errors.ts,
│   │                     compute-shared-expense.ts, compute-loan.ts, compute-cash-movement.ts,
│   │                     compute-refund.ts, compute-adjustment.ts, resolve-shares.ts,
│   │                     validate-zero-sum.ts — pure functions, NO Nest decorators, NO Prisma)
│   ├── settlements/     (settlements.controller.ts, settlement-suggestion.service.ts,
│   │                     settlements.module.ts)
│   └── trips/           (trips.controller.ts, trips.service.ts, trips.module.ts,
│                         trips.dto.ts, trip-summary.ts, trip-writable.ts)
├── prisma/
│   ├── schema.prisma    (single authoritative schema; see §9.3)
│   └── migrations/
│       ├── 20260730100000_init/
│       ├── 20260730110000_enforce_invariants/
│       ├── 20260802100000_add_auth_and_roles/
│       ├── 20260802172804_add_refresh_tokens/
│       ├── 20260804000000_add_security_questions_and_password_reset/
│       ├── 20260804120000_add_event_metadata/
│       ├── 20261216120000_enforce_member_leave_zero_balance/
│       ├── 20261216130000_remove_settled_trip_status/
│       ├── 20261216140000_enforce_refund_and_posting_integrity/
│       ├── 20261216150000_add_refresh_token_family_id/
│       ├── 20261216160000_conditional_revoke_append_only_privileges/
│       ├── 20261216170000_drop_balance_snapshot/
│       ├── 20261217090000_add_read_path_indexes/
│       └── 20261218000000_refund_trigger_advisory_lock/
├── test/                (jest-e2e.json, jest-integration.json, jest-posting-engine.json,
│                         setup-e2e.ts, app.e2e-spec.ts)
└── tests/
    ├── posting-engine.spec.ts, ledger-settlements.spec.ts, events.service.spec.ts,
    │   trip-summary.spec.ts, all-exceptions.filter.spec.ts, env-validation.spec.ts,
    │   ops-config.spec.ts                                                        (unit)
    ├── events.repository.integration-spec.ts, refund-integrity.integration-spec.ts,
    │   conditional-revoke-migration.integration-spec.ts,
    │   restricted-role-refund.integration-spec.ts,
    │   trips-members.integration-spec.ts                                         (integration)
    └── events.e2e-spec.ts, read-path-and-journey.e2e-spec.ts, health.e2e-spec.ts,
        throttling.e2e-spec.ts                                                     (e2e)
```

### 10.6 Frontend Folder Structure

```
frontend/
├── index.html          (loads external same-origin /theme-init.js before first paint;
│                        viewport-fit=cover, single theme-color meta)
├── public/             (favicon.svg, theme-init.js)
├── nginx/default.conf.template, vercel.json
├── e2e/                (playwright.config.ts, tsconfig.json, visual.spec.ts,
│                        a11y.spec.ts, fixtures/{api,data,session,test,views}.ts,
│                        __screenshots__/{linux,darwin}/ for per-platform baselines)
├── src/
│   ├── main.tsx, App.tsx, index.css   (semantic design tokens — Paper & Copper / Night Teal)
│   ├── a11y/axe.test.tsx
│   ├── api/            (client.ts + client.test.ts w/ Bearer injection, single-flight 401
│   │                    refresh, auth-exempt endpoints; auth.ts, errors.ts, events.ts +
│   │                    events.test.ts, ledger.ts, members.ts, settlements.ts, trips.ts, types.ts)
│   ├── components/
│   │   ├── common/     (ActionMenu, Avatar, BrandMark, Button, ErrorBoundary, GlassCard,
│   │   │                Modal, MonoAmount, PasswordInput, QueryErrorState, Skeleton,
│   │   │                StateMessage, icons/ + component tests)
│   │   ├── events/     (EventDetailsModal.tsx, .css, .test.tsx)
│   │   ├── layout/     (AppShell, Sidebar, ToastContainer + .css/.tests)
│   │   ├── ledger/     (BalanceChart.tsx, .css, .test.tsx)
│   │   └── trips/      (ArchivedTripBanner.tsx, .css, .test.tsx)
│   ├── hooks/          (useDialog, useDocumentTitle, useEvents + test, useLedger,
│   │                    useMembers + test, useSettlements, useTrips + test — shared dialog
│   │                    behaviour + TanStack Query server-state hooks)
│   ├── lib/            (balanceChart, backgroundInert, categories + test, csp.test,
│   │                    eventBreakdown, password, permissions + test,
│   │                    shareResolution.vectors.test, utils + test)
│   ├── pages/
│   │   ├── auth/       (AuthLayout, AuthPages.css, LoginPage, RegisterPage,
│   │   │                ForgotPasswordPage, securityQuestions + tests)
│   │   ├── settings/   (SettingsPage.tsx, .css, .test.tsx)
│   │   └── trips/      (TripsListPage, TripDashboardPage + summary test, ExpensesPage,
│   │                    BalancesPage, SettleUpPage, LedgerPage + .css/.tests;
│   │                    modals/AddExpenseModal, AddLoanModal, AddCashMovementModal,
│   │                    AddMemberModal, ArchiveTripModal, LeaveTripModal, RefundModal,
│   │                    AdjustBalancesModal, Modals.css + tests)
│   ├── store/          (auth.store.ts, theme.store.ts, ui.store.ts + tests — Zustand)
│   └── test/           (fixtures.ts, setup.ts, testUtils.tsx)
├── vite.config.ts, vitest.config.ts, scripts/check-bundle-size.mjs
└── package.json
```

Routes: `/login`, `/register`, `/forgot-password`, `/settings`, `/trips`,
`/trips/:tripId` (overview), `/trips/:tripId/expenses`, `/trips/:tripId/balances`,
`/trips/:tripId/ledger`, `/trips/:tripId/settle`.

**State split rule:** Zustand owns `auth.store` (session/user/tokens, persisted in `localStorage` under `tally-auth` as a documented trade-off in [`SECURITY.md`](../../SECURITY.md)), `theme.store` (preference `tally-theme`: `light`/`dark`/`system`, resolved theme, and `theme-color` sync), and client-only UI state (`ui.store`: active trip, open modals, toasts). TanStack Query owns everything from the API (trips, events, balances, ledger entries, members, trip summary, settlement suggestions) through the hooks in `hooks/`, including caching/invalidation. The dashboard uses `useTripSummary` (`['trips', tripId, 'summary']`) instead of fetching all event pages; event mutations (including refund and adjustment) invalidate the summary key, and archive/leave/member hooks invalidate `['trips']` prefixes. Never store fetched server data in Zustand — that reintroduces manual cache-sync bugs.

**Vocabulary rule:** no frontend code ever references "debit," "credit," "posting," or "journal entry." UI vocabulary is strictly: paid, owes, is owed, lent, borrowed, refunded, settled.

### 10.7 Error Handling

| Origin | Example | HTTP response |
|---|---|---|
| DTO validation (`ValidationPipe`: whitelist, forbid non-whitelisted, transform) | Missing `amount` or unknown field | 400 Bad Request, validation message(s) |
| Authentication (`JwtAuthGuard` / auth service) | Missing/expired JWT, invalid credentials | 401 Unauthorized |
| Authorization (`RolesGuard` / service checks) | Viewer attempts a write; non-owner archives | 403 Forbidden |
| Denied trip read (`TripReadGuard` / trips service) | Unknown trip, cross-team user, non-member, departed member on any trip-scoped read | 404 Not Found — uniform `"Trip not found"`, no trip data (unauthenticated stays 401) |
| Domain conflicts (`HttpException` from services) | Archived trip write; duplicate email/active member; non-zero-balance leave | 400/409 as thrown (`409` for archived trip `Trip is archived and read-only` and uniqueness conflicts) |
| Posting Engine (`PostingEngineError` / subclasses) | Zero-sum failure, single refund over original amount, invalid input | 422 Unprocessable Entity |
| Prisma known request error | `P2002` unique violation; `P2025` missing record; `P2003`/`P2014` relation/constraint violation | `P2002` → 409; `P2025` → 404; `P2003`/`P2014` → 400 |
| Not found (`NotFoundException`) | Invalid `tripId`/`memberId`/event; denied trip reads return uniform `Trip not found` | 404 Not Found |
| Unknown/unhandled error or raw DB trigger rejection | Bug bypassing service validation; constraint trigger fires | 500 Internal Server Error; message masked to `Internal server error` when `NODE_ENV=production`; logged with path/timestamp/requestId and reported to Sentry if configured |

A single global `AllExceptionsFilter` is registered via `APP_FILTER` in
`AppModule` — controllers never hand-roll try/catch. It preserves `HttpException`
status/payload, maps known Prisma codes as above, returns `422` for
`PostingEngineError`, and appends response context (`path`, `timestamp`,
`requestId`) alongside `statusCode`, `error`, and `message`; domain/Prisma/
unknown branches also include `name`. Request IDs come from an inbound
`x-request-id` or a generated UUID, are echoed in the response header, and are
included in logs/Sentry context.

### 10.8 Testing Strategy

| Layer | Suites / tools | Notes |
|---|---|---|
| Posting Engine unit | `tests/posting-engine.spec.ts` (plus `ledger-settlements.spec.ts`) | Pure, table-driven against §7 rules, no mocks/DB; split methods, rounding, zero-sum validation, settlement suggestions; valid share-split cases consumed from `docs/testing/vectors/share-resolution.json` (also consumed by `frontend/src/lib/shareResolution.vectors.test.ts`; backend validation errors stay in unit tests) |
| Backend unit/config/filter | `tests/events.service.spec.ts`, `tests/trip-summary.spec.ts`, `tests/ledger-settlements.spec.ts`, `tests/all-exceptions.filter.spec.ts`, `tests/env-validation.spec.ts`, `tests/ops-config.spec.ts` | Mocked service dependencies for refund rules/same-trip checks; trip-summary spending/category rules; global filter mapping; fail-fast env and production ops-config assertions |
| Repository / DB integration | `tests/events.repository.integration-spec.ts`, `tests/refund-integrity.integration-spec.ts`, `tests/conditional-revoke-migration.integration-spec.ts`, `tests/trips-members.integration-spec.ts` | Real (test) Postgres (`DATABASE_URL`); raw SQL proves append-only triggers, zero-sum/≥1-posting, refund/cross-trip/leave-zero guards, conditional `app_runtime` revoke present/absent/idempotent, auth/trips/members/roles. Must NOT mock Prisma |
| Backend E2E | `tests/events.e2e-spec.ts`, `tests/read-path-and-journey.e2e-spec.ts`, `tests/health.e2e-spec.ts`, `tests/throttling.e2e-spec.ts`, plus `test/app.e2e-spec.ts` | Supertest against Nest app + test DB; full event HTTP round trips and rejection paths, full user journey, health liveness/readiness, production vs non-production throttling |
| Frontend unit/component | Vitest + Testing Library + jsdom (`frontend/vitest.config.ts`), colocated `*.test.ts(x)` | API client auth/refresh/exempt endpoints, stores/theme, pages, modals (including archive/leave/refund/adjustment), permissions, trip summary dashboard, shared share vectors, components, lib/csp; coverage thresholds configured for `lib/` and `components/common/` (`pnpm --filter frontend test`, `test:coverage`) |
| Frontend accessibility | `frontend/src/a11y/axe.test.tsx` | axe-core wcag2a/wcag2aa scans failing on critical/serious violations for login, trips list (incl. empty/error), trip overview, expenses, balances, settle up, ledger, settings (incl. System theme), register, every forgot-password step, archived banners, action menus, mobile More sheet, and add-expense/archive/leave/refund/adjustment/new-trip/loan/record-payment/add-member/event-details dialogs |
| Frontend visual/a11y E2E | `frontend/e2e/visual.spec.ts`, `frontend/e2e/a11y.spec.ts`, `frontend/e2e/fixtures/` | Playwright Chromium against the API-mocked production build (`vite preview`); Tier 1 matrix = 3 widths (390/820/1440) × 2 themes covering 9 pages, 2 modals, mobile More sheet (64 view states); per-platform baselines in `e2e/__screenshots__/{linux,darwin}`; real-browser `@axe-core/playwright` (wcag2a/2aa/21a/21aa/22aa, no disabled rules) passes with 0 critical/serious. Run with `pnpm --filter frontend e2e`; manual-only `.github/workflows/visual.yml` (D8) |

Backend `pnpm test` runs the unit config (`test:posting-engine`),
`test:integration`, and `test:e2e`. CI runs these against a Postgres 16 service
container, along with lint, builds, frontend tests/coverage, and the frontend
bundle-size check.

**Rule of thumb:** if testing the Posting Engine ever requires mocking Prisma, the Posting Engine has a dependency it shouldn't have.

---

## 11. Tech Stack

| Layer | Choice | Rationale |
|---|---|---|
| Database | PostgreSQL (Neon in production; Postgres 16 in CI/Compose) | Required for real constraint triggers and privilege-based immutability enforcement |
| ORM | Prisma 6 | Canonical schema in `backend/prisma/schema.prisma`, applied via `prisma migrate deploy` |
| Backend | Node.js 24 + TypeScript + NestJS 11 | Nest's module/controller/service/provider structure maps directly onto the required layering, enforcing the architecture via the framework rather than discipline alone |
| Frontend | React 19 + Vite + TypeScript + custom CSS design system | Semantic tokens in `frontend/src/index.css`; self-hosted `@fontsource/bricolage-grotesque` (UI) and `@fontsource/spline-sans-mono` (mono) imported in `main.tsx`; no utility-class framework (see §13) |
| Client state | Zustand (auth/theme/UI state) + TanStack Query (server state/caching) | See §10.6 state-split rule |
| Auth | JWT access token (default 15m) + rotating opaque refresh tokens stored hashed (SHA-256) with `familyId` reuse detection, atomic rotation, `REFRESH_REPLAY_GRACE_MS` replay grace (default 10000 ms), and security-question recovery (all stored questions required; single-use hashed reset tokens), kept decoupled from ledger logic | See [SECURITY.md](../../SECURITY.md); auth has nothing to do with accounting invariants |

---

## 12. Hosting (Free-Tier, verified as of mid-2026)

| Layer | Provider | Notes |
|---|---|---|
| Database | Neon | Production Postgres: permanent free tier, no card required; scales to zero after inactivity; standard Postgres connection string, so trigger/constraint SQL runs unmodified. Runtime uses the pooled URL with restricted `app_runtime`; migrations use the owner connection (`DATABASE_URL_OWNER`). Append-only triggers enforce immutability for all roles; when `app_runtime` exists the conditional `REVOKE UPDATE, DELETE` adds defense in depth (D1). |
| Backend | Render | `render.yaml` blueprint (Node 24, `node dist/main`, health check `/health`); free web service tier sleeps after 15 min idle, ~30–60s cold start on next request. Brace for cold start with a pre-demo ping or document the limitation. The API image (`backend/Dockerfile`, Node 24 Alpine) can also be self-hosted. |
| Frontend | Vercel | Static SPA hosting with `frontend/vercel.json` `/api` rewrite and strict CSP headers; no cold-start penalty. The alternative self-hosted path is the nginx container (`frontend/Dockerfile`, Node 24 build → nginx) served by `docker-compose.yml`, which proxies `/api` to the API. |

**Deployment and migration flow:** `.github/workflows/deploy.yml` triggers on
pushes to `main` and `workflow_dispatch` (concurrency group
`deploy-production`, no cancel-in-progress; deploy steps are skipped cleanly
when required secrets are absent). With secrets configured it runs, in order:
owner-connection `pnpm --filter backend exec prisma migrate deploy` → trigger
Render API deploy and wait until live → poll `/health` → deploy the SPA to
Vercel (`vercel --prod`) → live smoke journey (register → login → create trip →
shared expense → read balances). Migrations are not run in Render's build.
Locally, `docker-compose.yml` has a one-shot `migrate` service that runs
`prisma migrate deploy` after Postgres is healthy and before the API starts.
`.github/workflows/ci.yml` runs on `main` pushes and `workflow_dispatch` only
(not pull requests), with a Postgres 16 service container: install, Prisma
generate/migrate deploy, lint, backend build, frontend build (Sentry-included)
+ bundle check, frontend tests + coverage, production fail-fast without
`JWT_SECRET`, and the backend test suite.

**Known accepted limitation:** Render free-tier cold start (~30–60s) after idle. Mitigate with a pre-demo ping, or document explicitly as a limitation rather than hide it.

---

## 13. Visual/UI Design Direction

The shipped frontend uses two themes built from one custom CSS design system:
**Paper & Copper** (light base) and **Night Teal** (dark override via
`:root[data-theme='dark']`). Semantic CSS variables in `frontend/src/index.css`
cover surfaces, ink, glass panels, copper accent, owe/owed status colours,
chart/category colours, radii, typography, focus rings, scrollbars, and native
`color-scheme`. The active theme is applied as `data-theme` on `<html>`; the
saved preference in `localStorage` under `tally-theme` is `light`, `dark`, or
`system` (first visits/missing values and `system` follow the OS, with live OS
changes followed while `system` is selected). A blocking same-origin external
`/theme-init.js` loaded in `frontend/index.html` applies the saved/OS theme
before first paint so there is no flash while the CSP forbids inline scripts;
`theme.store.ts` keeps later toggles and the single `theme-color` meta in sync.
A branded SVG favicon matches the BrandMark geometry.

Typography is self-hosted through `@fontsource/bricolage-grotesque` for UI copy
and `@fontsource/spline-sans-mono` for tabular amounts (imported in
`frontend/src/main.tsx`). Surfaces use 22px-radius glass cards. Copper means
**owes** and teal means **is owed** (positive balance = is owed, negative =
owes), including the reusable `BalanceChart` with screen-reader sentences and
reduced-motion support. Motion is CSS keyframes/transitions only (no JS
animation library), with a global `prefers-reduced-motion` rule collapsing
animation and transition durations while keeping loading spinners turning.
`viewport-fit=cover` plus `env(safe-area-inset-*)` covers notched-device
landscape edges on the app main area, bottom nav, More sheet, modals, and
toasts.

Shared UI primitives keep presentation consistent: `useDialog` (also used by
`Modal` and the Sidebar More sheet) handles focus trap, topmost-dialog Escape,
body scroll lock, drag-safe overlay dismissal, background `inert`, and focus
restore; `StateMessage` + a small inline-SVG icon set handle empty/error states
without functional emoji; `Skeleton`/`LoadingState` cover initial loading;
`ActionMenu` groups secondary trip actions behind an accessible **More actions**
menu with danger separation (`Add expense` remains the sole primary action).
Accessibility also includes a skip link with focusable target, route-change
focus/heading management, visible focus rings, labelled dialogs/sheets,
`aria-pressed` chips/tabs, pausable toast live regions, and expanded axe-core
scans in Vitest. Playwright E2E locks the result with API-mocked Chromium
visual snapshots and real-browser axe scans (WCAG 2 A/AA, both themes, 64 Tier 1
view states, 0 critical/serious), using per-platform baselines (`linux/` CI,
`darwin/` local). The design applies consistently across auth, trips,
dashboard, expenses, balances, settle up, ledger, and settings. See
[Frontend Redesign](../archive/planning/FRONTEND_REDESIGN.md) for the full record and
remaining backlog (Tier 2 snapshots, optional trip-list summary, PWA notes).
Visual polish is layered onto proven components rather than built
simultaneously with accounting behavior.

---

## 14. Definition of Done

A feature, or the project as a whole, is not complete until:

1. Every rule in §8's Validation Checklist has a corresponding, passing, non-mocked test.
2. Every Business Event type in §7 can be created through the full HTTP stack and produces exactly the postings specified in its rule.
3. A deliberately malformed write (non-zero sum, missing refund reference, attempted update/delete of a Posting or BusinessEvent) is rejected by the database itself, verified by an integration test that does not mock Prisma.
4. No frontend code, component name, or user-facing string uses ledger-accounting vocabulary ("debit," "credit," "posting," "journal," or ledger "account"); ordinary user-login "account" wording is fine.
5. The settlement-suggestion feature has a test proving it performs zero writes to `Posting`/`BusinessEvent` under any input.
6. The full user journey (create trip → add members → record a shared expense, a loan, and a settlement → view correct resulting balances) works end to end in the deployed (not just local) environment.

---

## 15. Roadmap Reference

See `docs/archive/planning/DEVELOPMENT_TIMELINE.md` for the full phase-by-phase implementation schedule (~10 weeks, 12 phases). Critical path: Foundation → Posting Engine → Persistence Layer → Core Domain APIs → Business Event APIs → Read Path → Frontend Features → Testing & QA → Deployment. The Posting Engine (Phase 1) is the highest-priority phase in the entire project — it has zero external dependencies, is the fastest thing to get provably correct, and everything else in the system is built on top of it being right first.

---

## 16. Key Decisions Log (chronological, for context on why, not just what)

1. Single unified ledger per Trip, not one ledger per member — eliminates synchronization/consistency risk between duplicated books.
2. "Positions only" chart of accounts chosen over full trip-level bookkeeping — this is a relative-position tracker, not a business filing taxes; category is metadata, not an account.
3. Sign convention fixed as: positive = should receive, negative = owes.
4. Business Event → Posting Engine → Journal Entries separation adopted specifically to keep the UI ignorant of debit/credit and to make the posting engine unit-testable in total isolation.
5. Repayment and Settlement collapsed into one `createCashMovement` implementation — identical posting logic, differentiated only by a label, to prevent future logic drift between two conceptually identical operations.
6. Refunds must reference their source event (`refundOfId`) and are always proportionally derived from it — refunds are never independently invented.
7. Zero-sum and append-only invariants enforced at the database level (triggers, plus conditional revoked privileges for `app_runtime`), not only in application code, because the project's explicit goal is that users "can make no mistakes" — application-only validation can be bypassed by a bug or an unreviewed code path; a database constraint cannot.
8. Business Event creation and Posting creation must be one atomic transaction — a partial write (event without postings) would itself violate the system's core invariant.
9. Multi-currency explicitly dropped for v1, simplifying the chart of accounts, removing FX concerns, and allowing plain integer minor-unit (cents) arithmetic everywhere.
10. NestJS chosen over plain Express specifically because its structural conventions reinforce the required Controller/Service/Engine/Repository layering rather than relying purely on developer discipline.
11. Hosting chosen for free-tier availability and Postgres-compatibility (Neon), accepting a documented cold-start tradeoff on the backend (Render) as a reasonable cost for a project at this stage.
12. Project named Tally (formerly referred to as "TripLedger" during design discussions — TripLedger was a working title, not the final name).

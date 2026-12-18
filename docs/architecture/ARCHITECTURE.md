# Tally — System Architecture

> This document describes how Tally is built, not what it must guarantee.
> For the non-negotiable accounting rules this architecture must never violate,
> see [`docs/accounting/ACCOUNTING.md`](../accounting/ACCOUNTING.md). If this document and `docs/accounting/ACCOUNTING.md` conflict, `docs/accounting/ACCOUNTING.md` wins.

Version: 1.1
Stack: React 19 / Vite / TypeScript with a custom CSS design system (Paper & Copper / Night Teal) · NestJS / TypeScript · PostgreSQL via Prisma · Neon / Render / Vercel (or self-hosted Docker Compose)

---

## 1. Architectural Goals, in priority order

1. **Correctness of the ledger above all else.** Every other goal below is subordinate to this one.
2. **A single, unmistakable path from user action to Posting.** No shortcuts, no second way to create financial state.
3. **Replaceability of every layer except the ledger itself.** UI framework, hosting provider, even the backend framework should be swappable without touching accounting logic.
4. **Boring, traceable request flow.** A senior engineer new to the codebase should be able to trace "user clicks Save" all the way to "rows in Postgres" without guessing.
5. **Testability of the accounting core in complete isolation** from HTTP, the database, and the UI.

These goals are ordered deliberately — when in doubt, correctness wins over developer convenience, and traceability wins over cleverness.

---

## 2. High-Level System Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                            CLIENT (Browser)                         │
│   React 19 + Vite + TypeScript + custom CSS (no Tailwind)           │
│   Paper & Copper (light) / Night Teal (dark), self-hosted fonts     │
│   Zustand (client state)  ·  TanStack Query (server state/caching)  │
└───────────────────────────────┬─────────────────────────────────────┘
                                  │  HTTPS / REST (JSON)
                                  ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         BACKEND (NestJS)                            │
│                                                                      │
│  ┌────────────┐   ┌──────────────────┐   ┌─────────────────────┐    │
│  │ Controllers │──▶│  Application      │──▶│  Posting Engine     │    │
│  │ (HTTP layer)│   │  Services         │   │  (pure accounting   │    │
│  │             │   │  (orchestration,  │   │   logic, no I/O)    │    │
│  │             │   │   auth checks)    │   │                     │    │
│  └────────────┘   └──────────────────┘   └──────────┬──────────┘    │
│                                                       │              │
│                                                       ▼              │
│                                            ┌──────────────────────┐  │
│                                            │  EventsRepository    │  │
│                                            │  (atomic Prisma      │  │
│                                            │   event/posting tx)  │  │
│                                            └──────────┬───────────┘  │
└───────────────────────────────────────────────────────┼────────────--┘
                                                          ▼
┌─────────────────────────────────────────────────────────────────────┐
│                     POSTGRESQL (Neon, serverless)                   │
│   User · RefreshToken · SecurityQuestion · PasswordResetToken       │
│   Trip · Member · BusinessEvent · Attachment · Posting              │
│   + deferred constraint triggers (zero-sum, >= 1 posting)            │
│   + append-only triggers (+ conditional app_runtime revoke, D1)      │
│   + leave-zero, refund-integrity and cross-trip guards               │
│   (see backend/prisma/migrations/)                                   │
└─────────────────────────────────────────────────────────────────────┘
```

Four layers, one direction of dependency: **Controllers → Services → Posting Engine → Repository → Database**. Nothing below a layer is allowed to depend on anything above it. In particular: **the Posting Engine never imports Prisma, Nest decorators, or HTTP types.** It is pure functions in, data out.

---

## 3. The Four Backend Layers, in Detail

### 3.1 Controllers (HTTP layer)

- Parse and validate the HTTP request shape (DTOs via the global `ValidationPipe` with `whitelist`, `forbidNonWhitelisted`, and `transform`).
- Perform authentication (who is this?) via `JwtAuthGuard` reading the JWT.
- Declare the minimum trip role with `@RequireRole(...)`, enforced by `RolesGuard` from the caller's active `Member` row.
- Delegate everything else to a Service. A controller method should be almost entirely boilerplate — if a controller has accounting logic in it, that's a bug in this architecture.
- Never touch Prisma directly.

### 3.2 Application Services (orchestration layer)

This is where request handling actually happens:

- **Authorization** (can *this* member perform *this* action on *this* trip? — see §7 Permissions). The `@RequireRole` guard is the coarse minimum-role gate; services re-check domain rules such as trip writability/archived state, owner-only archive, non-owner leave, and zero-balance leave.
- **Splitting up the incoming payload** into (a) financial facts passed to the Posting Engine and (b) metadata (`category`, `notes`, and the `BusinessEvent.metadata` JSON display facts) attached directly to the `BusinessEvent` row — this is docs/accounting/ACCOUNTING.md §3.8.1's data-isolation rule, enforced structurally here.
- **Calling the Posting Engine** to compute postings.
- **Calling `EventsRepository`** to persist the `BusinessEvent` + `Posting[]` atomically.
- Raising Nest HTTP exceptions (e.g. `BadRequestException`, `ConflictException`, `NotFoundException`, `ForbiddenException`) for request/domain failures; those are translated centrally by `AllExceptionsFilter` (§11).

Services are the only layer allowed to know about both "the outside world" (HTTP, auth) and "the accounting core" (Posting Engine). They are the seam.

### 3.3 Posting Engine (the accounting core)

- **Pure functions.** Given a Business Event's financial facts, return an array of `{ memberId, amount }` postings. No database access, no HTTP, no side effects.
- One function per event type (`computeSharedExpensePostings`, `computeLoanPostings`, `computeCashMovementPostings`, `computeRefundPostings`, `computeAdjustmentPostings`), all funneled through a single `validateZeroSum(postings)` guard before anything is returned (docs/accounting/ACCOUNTING.md §3.4.1).
- **Repayment and Settlement share `computeCashMovementPostings`** — the event `type` string is passed through only as a label for the DB row, never branched on inside the function (§3.5.1).
- Refund computation enforces allowed source types (`SHARED_EXPENSE` or `LOAN`), the single-refund cap, and same-trip membership validation in the service, with cumulative-refund and source-type guards backed up by database triggers (D5; see §5 and §6).
- Adjustment computation requires zero-sum, non-empty postings; the stored event `amount` is derived from the sum of positive postings rather than accepted from the caller.
- This layer is the easiest to unit-test exhaustively (see §8) precisely because it has no side effects — every test is `input in → postings out`, no mocking required.

### 3.4 Repository Layer and Prisma boundary (persistence)

- **`PrismaService`** (`backend/src/common/prisma/prisma.service.ts`) extends `PrismaClient` and is exported globally by `PrismaModule`. It is the single shared Prisma client instance.
- **`EventsRepository`** (`backend/src/events/events.repository.ts`) is the only place that **writes events and postings**. It owns the atomic transaction: `BusinessEvent` create + `Posting[]` `createMany` inside one `prisma.$transaction(...)` block (docs/accounting/ACCOUNTING.md §3.4.2), returning the event with its postings. If the Posting Engine guard or anything inside the transaction throws, the transaction rolls back — no partial state, ever. It also exposes lookup helpers: `findById` (used by integration tests), and `findOriginalEventForRefund` and `getRefundedTotal` (used by `EventsService`).
- **Other services use `PrismaService` directly for reads, lookups, and non-event persistence.** `EventsService` uses it for trip-writable checks, active-member validation, and event queries; `LedgerService`, `TripsService` (and the `assertTripWritable` helper), `MembersService`, `AuthService`, `RolesGuard`, and the health readiness controller all inject `PrismaService` directly. There is no claim that `EventsRepository` is the only place Prisma is imported.
- Never calls `.update()` or `.delete()` on `Posting` or `BusinessEvent` — repository code only appends, and the database guarantees immutability with append-only triggers for all connections (plus a conditional `REVOKE UPDATE, DELETE` from `app_runtime` when that role exists as defense in depth; see [`docs/DECISIONS.md`](../DECISIONS.md) D1). Defense in depth, not redundancy for its own sake.

---

## 4. Request Flow, Traced End to End

Concrete example: a user records a $100 dinner, paid by Hirushi, split 5 ways.

```
1. UI:         User fills "Add Expense" form → POST /trips/:tripId/events/shared-expense
               body: { amount: 10000, payers: [...], split: {...},
                       category: "Food", notes: "..." }

2. Controller: EventsController.createSharedExpense()
               - Matches @RequireRole(MEMBER): JwtAuthGuard authenticates,
                 RolesGuard loads the caller's active Member row for this trip
                 and rejects non-members / VIEWER with 403
               - Validates DTO shape with the global ValidationPipe (class-validator)
               - Calls EventsService.createSharedExpense(tripId, userId, dto)

3. Service:    EventsService.createSharedExpense()
               - assertTripWritable() rejects an ARCHIVED trip with
                 409 "Trip is archived and read-only"
               - Validates every payer/participant is an active member of this
                 trip (400 on any cross-trip or inactive member)
               - Splits payload:
                   financialFacts = { totalAmount, payers, split }  → Posting Engine
                   metadata       = { category, notes } + details  → BusinessEvent row
               - Calls computeSharedExpensePostings(financialFacts)

4. Posting     computeSharedExpensePostings() returns:
   Engine:       [{Hirushi:+8000}, {Kasun:-2000}, {Amal:-2000},
                   {Sahan:-2000}, {Nimal:-2000}]
               - validateZeroSum() passes (sums to 0)
               - Returns postings array to the Service (still no DB write yet)

5. Service:    Calls EventsRepository.saveEvent(tripId, type, metadata,
                                               details, postings)

6. Repository: Validates zero-sum, then opens a Prisma transaction:
                 a. INSERT INTO "BusinessEvent" (...)
                 b. INSERT INTO "Posting" (...) × 5
                 c. Reads back event with postings and commits
               Postgres deferred constraint triggers verify:
                 - postings sum to zero for this businessEventId
                 - the BusinessEvent has ≥1 posting
               If either backstop check fails, Postgres raises and the whole
               transaction rolls back; the unexpected database error is logged
               and reported (500), never silently accepted.

7. Response:   201 Created, event + postings returned to client.
               (A PostingEngineError, e.g. payer amounts not summing to the
               total, is mapped to 422 by AllExceptionsFilter — see §11.)

8. UI:         TanStack Query invalidates the trip/events/balances queries →
               refetches → UI re-renders. Zustand owns only client/UI state.
```

This is the *only* path by which a Posting is ever created. There is no admin panel, no script, no "quick fix" endpoint that bypasses steps 2–6. If one is ever needed, it still goes through the same Service → Posting Engine → Repository chain — it just becomes a new controller route, not a new write path.

---

## 5. Read Paths (Balances, Reports, Ledger Views)

Reads are architecturally simpler and deliberately kept separate from the write path (a lightweight CQRS split, without the full ceremony of a separate read database):

- **Member balance** = `SELECT SUM(amount) FROM "Posting" WHERE "memberId" = X`, computed live from Postings on every read (docs/accounting/ACCOUNTING.md §3.2). There is no stored balance cache.
- **Member ledger view** = the member's `Posting` rows ordered newest-first with `BusinessEvent` context, paginated with running balances computed from the postings. This *is* "the member's ledger" — a filtered query, not a separate stored structure (§3.1 of docs/accounting/ACCOUNTING.md).
- **Debt simplification / settlement suggestions** = computed on demand from current balances by `SettlementSuggestionService`, never persisted as a transaction unless the user actually acts on it (docs/accounting/ACCOUNTING.md §3.7). It reads balances but never writes postings.
- **Trip summary** = read-only `GET /trips/:tripId/summary` (readable on archived trips by any active member; `401` unauthenticated, and the uniform `404` `"Trip not found"` with no trip data for unknown trips, cross-team users, non-members, and departed members via `TripReadGuard`) returns `{ tripId, totalSpent, categories: [{ category, amount }], recentEvents }`. Aggregation lives in `backend/src/trips/trip-summary.ts` and mirrors the former frontend rules: only `SHARED_EXPENSE` adds spending; `REFUND` reduces only for `SHARED_EXPENSE` originals (using the refund category if present, otherwise the original); category labels normalize against the frontend known categories/fallback; non-positive categories are dropped; categories sort by amount descending then category. `recentEvents` are the newest 5 full event payloads ordered `createdAt DESC, id DESC`. Reads use one minimal-column spending query and one limited recent-events query; no caching or writes.
- **Event payloads** = `GET /trips/:tripId/events` items, `GET /trips/:tripId/events/:id`, and summary `recentEvents` add an additive `refundedTotal` field (cumulative `REFUND.amount` for that event, `0` when none), computed with one batched `groupBy` for event lists and an aggregate for detail via the shared `events/event-payload.ts` include/helper. Write endpoint responses are otherwise unchanged.
- **Read endpoint list:** trip list/detail, trip summary, event list/detail, balances, member ledger, trip ledger, settlement suggestions, and members list. Trip list returns only trips where the caller has an active membership. Every trip-scoped read uses `TripReadGuard` (trip detail uses the equivalent trips-service check): unauthenticated callers get `401`, while unknown trips, cross-team users, non-members, and departed members all get the same `404` `"Trip not found"` with no trip data; active members (VIEWER+) read normally, including archived trips.
- **Deterministic ordering and indexes:** event lists, summary recent events, member ledgers, and trip ledgers order by `createdAt DESC, id DESC`. Migration `20261217090000_add_read_path_indexes` adds `BusinessEvent(tripId, createdAt DESC, id DESC)` and `Posting(memberId, createdAt DESC, id DESC)`, drops the redundant single-column `Posting(memberId)` index, and preserves `BusinessEvent(tripId, type)` and `Posting(businessEventId)`. `Posting` has no `tripId` column; the trip ledger joins postings through trip members (see the local EXPLAIN finding in the Phase 3 plan completion record) and no denormalized key is added at current scale.

### Canonical Data Model

[`backend/prisma/schema.prisma`](../../backend/prisma/schema.prisma) is the single authoritative schema; this document does not inline a copy. At a high level it defines:

- **Identity, recovery, and sessions:** `User` (unique normalized email, bcrypt `passwordHash`), `RefreshToken` (opaque token stored as a SHA-256 hash with `familyId`, `replacedByTokenId`, `revokedAt`, and expiry for atomic rotation/reuse detection), `SecurityQuestion` (bcrypt-hashed answer, unique per user and question), and `PasswordResetToken` (hashed, expiring, single-use via `usedAt`).
- **Trip and membership:** `Trip` (`TripStatus` has only `ACTIVE` and `ARCHIVED`), `Member` with `MemberRole` (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`), `joinedAt`, and `leftAt`.
- **Ledger:** `BusinessEvent` (`SHARED_EXPENSE`, `LOAN`, `REPAYMENT`, `SETTLEMENT`, `REFUND`, `ADJUSTMENT`) with `amount`, `notes`, `category`, human-facing `metadata` JSON, optional `refundOfId` self-relation, and `attachments`; `Attachment` (url/fileType); `Posting` (event, member, signed integer `amount`, timestamp).
- **Database-enforced invariants (migrations under `backend/prisma/migrations/`):**
  - deferred constraint triggers for per-event zero-sum and ≥1 posting;
  - `BEFORE UPDATE OR DELETE` append-only triggers on `Posting` and `BusinessEvent` for all connections, plus a conditional privilege revoke from `app_runtime` when that role exists (D1 defense in depth);
  - refund reference CHECK constraint, allowed-source-type/same-trip rules, and cumulative refund cap enforced with locking/triggers;
  - same-trip posting/member guards and a zero-balance member-leave trigger;
  - trip-status enum cleanup and removal of the obsolete balance-cache table.

See [`docs/DECISIONS.md`](../DECISIONS.md) for the decisions and divergences behind these rules.

---

## 6. Backend Folder Structure

```
backend/
├── src/
│   ├── main.ts                        # bootstrap: Sentry (optional), pino, x-request-id,
│   │                                  # helmet, CORS, JSON body limit, ValidationPipe
│   ├── app.module.ts                  # ConfigModule (zod validation), ThrottlerModule,
│   │                                  # global APP_GUARD + APP_FILTER, feature modules
│   ├── app.controller.ts
│   ├── app.service.ts
│   ├── app.controller.spec.ts
│   │
│   ├── auth/
│   │   ├── auth.controller.ts         # register/login/forgot/verify/reset/refresh/logout,
│   │   │                              # security questions, change password
│   │   ├── auth.dto.ts
│   │   ├── auth.module.ts
│   │   ├── auth.service.ts            # bcrypt, JWT, hashed refresh rotation/reuse
│   │   │                              # detection + replay grace, recovery flow
│   │   ├── jwt-auth.guard.ts
│   │   ├── jwt.strategy.ts
│   │   ├── roles.decorator.ts         # @RequireRole(minimumRole)
│   │   └── roles.guard.ts             # resolves trip membership/role via PrismaService
│   │
│   ├── common/
│   │   ├── constants.ts               # pagination defaults/max
│   │   ├── filters/
│   │   │   └── all-exceptions.filter.ts   # global error mapping + Sentry capture
│   │   ├── pagination/
│   │   │   ├── paginate.ts
│   │   │   └── pagination.dto.ts
│   │   └── prisma/
│   │       ├── prisma.module.ts       # @Global, exports PrismaService
│   │       └── prisma.service.ts      # extends PrismaClient
│   │
│   ├── config/
│   │   ├── env.validation.ts          # zod env schema + fail-fast validation
│   │   └── throttling.ts              # global/auth throttler limits + skip rules
│   │
│   ├── events/                        # Business Events (write path)
│   │   ├── events.controller.ts       # HTTP + @RequireRole only
│   │   ├── events.service.ts          # auth/archive checks, member validation,
│   │   │                              # metadata/financial split, event queries
│   │   ├── events.repository.ts       # atomic BusinessEvent + Posting transaction
│   │   ├── event-payload.ts           # shared event include + refundedTotal helper
│   │   ├── events.module.ts
│   │   └── dto/
│   │       └── events.dto.ts          # event payload DTOs incl. split validation
│   │
│   ├── health/
│   │   ├── health.controller.ts       # GET /health and GET /health/ready
│   │   └── health.module.ts
│   │
│   ├── ledger/                        # Read path
│   │   ├── ledger.controller.ts       # balances, member ledger, trip ledger
│   │   ├── ledger.module.ts
│   │   └── ledger.service.ts          # live SUM(Posting.amount) reads + pagination
│   │
│   ├── members/
│   │   ├── members.controller.ts
│   │   ├── members.dto.ts
│   │   ├── members.module.ts
│   │   └── members.service.ts         # add member (ADMIN+), list, leave-zero rules
│   │
│   ├── posting-engine/                # Pure accounting core — NO Nest, NO Prisma
│   │   ├── posting-engine.ts
│   │   ├── posting-engine.types.ts
│   │   ├── compute-shared-expense.ts
│   │   ├── compute-loan.ts
│   │   ├── compute-cash-movement.ts
│   │   ├── compute-refund.ts
│   │   ├── compute-adjustment.ts
│   │   ├── resolve-shares.ts
│   │   ├── validate-zero-sum.ts
│   │   └── errors.ts                  # PostingEngineError, ZeroSumError, InvalidInputError
│   │
│   ├── settlements/                   # Debt simplification (read-model only)
│   │   ├── settlements.controller.ts
│   │   ├── settlement-suggestion.service.ts
│   │   └── settlements.module.ts
│   │
│   └── trips/
│       ├── trips.controller.ts        # create/list/get/summary, owner-only archive
│       ├── trips.dto.ts
│       ├── trips.module.ts
│       ├── trips.service.ts           # create/list/get/summary, owner-only archive
│       ├── trip-summary.ts            # pure spending-summary aggregation
│       └── trip-writable.ts           # shared archived-trip 409 guard
│
├── prisma/
│   ├── schema.prisma                  # canonical authoritative schema
│   ├── migrations/
│   │   ├── migration_lock.toml
│   │   ├── 20260730100000_init/
│   │   ├── 20260730110000_enforce_invariants/
│   │   ├── 20260802100000_add_auth_and_roles/
│   │   ├── 20260802172804_add_refresh_tokens/
│   │   ├── 20260804000000_add_security_questions_and_password_reset/
│   │   ├── 20260804120000_add_event_metadata/
│   │   ├── 20261216120000_enforce_member_leave_zero_balance/
│   │   ├── 20261216130000_remove_settled_trip_status/
│   │   ├── 20261216140000_enforce_refund_and_posting_integrity/
│   │   ├── 20261216150000_add_refresh_token_family_id/
│   │   ├── 20261216160000_conditional_revoke_append_only_privileges/
│   │   ├── 20261216170000_drop_balance_snapshot/
│   │   ├── 20261217090000_add_read_path_indexes/
│   │   └── 20261218000000_refund_trigger_advisory_lock/
│   └── ...                            # each migration dir contains migration.sql
│
├── tests/                             # actual test suites (see §8)
│   ├── posting-engine.spec.ts
│   ├── ledger-settlements.spec.ts
│   ├── env-validation.spec.ts
│   ├── all-exceptions.filter.spec.ts
│   ├── events.service.spec.ts
│   ├── trip-summary.spec.ts
│   ├── ops-config.spec.ts
│   ├── events.repository.integration-spec.ts
│   ├── refund-integrity.integration-spec.ts
│   ├── conditional-revoke-migration.integration-spec.ts
│   ├── trips-members.integration-spec.ts
│   ├── events.e2e-spec.ts
│   ├── read-path-and-journey.e2e-spec.ts
│   ├── health.e2e-spec.ts
│   └── throttling.e2e-spec.ts
│
├── test/                              # jest configs + e2e setup
│   ├── jest-posting-engine.json
│   ├── jest-integration.json
│   ├── jest-e2e.json
│   ├── setup-e2e.ts                   # sets NODE_ENV=test for e2e runs
│   └── app.e2e-spec.ts                # scaffold root-route e2e
│
├── Dockerfile                         # node:24-alpine builder + runner
└── package.json
```

**Why `posting-engine/` sits outside every Nest module boundary conceptually** (even though it's imported by `events.service.ts`): it should be extractable into its own npm package with zero code changes if Tally ever needs the same accounting core in a CLI tool, a batch reconciliation job, or a different backend framework entirely.

---

## 7. Permissions Model

Role hierarchy is ascending privilege: **VIEWER < MEMBER < ADMIN < OWNER**. Trip-scoped reads require any active membership (VIEWER is the read floor) and use `TripReadGuard` (plus the equivalent trips-service check for trip detail), which returns the uniform `404` `"Trip not found"` with no trip data for unknown trips, cross-team users, non-members, and departed members; unauthenticated callers still get `401`. Writes declare a minimum trip role with `@RequireRole(...)`; `RolesGuard` resolves the caller's active (`leftAt IS NULL`) `Member` row for the trip via `PrismaService` and rejects active members with insufficient roles (and non-members reaching a write route) with **403 Forbidden**; archived writes stay **409**. Services still re-check trip context and domain rules.

| Role | Read trip / events / members / ledger / suggestions | Event writes (shared expense, loan, cash-movement, refund) | Adjustment | Add member | Leave trip (self) | Archive trip |
|---|---|---|---|---|---|---|
| **Owner** | ✅ | ✅ | ✅ | ✅ | ❌ (owner cannot leave) | ✅ |
| **Admin** | ✅ | ✅ | ✅ | ✅ | ✅ only at zero balance | ❌ (403) |
| **Member** | ✅ | ✅ | ❌ (403) | ❌ (403) | ✅ only at zero balance | ❌ (403) |
| **Viewer** | ✅ | ❌ (403) | ❌ (403) | ❌ (403) | ✅ only at zero balance | ❌ (403) |

- **Any authenticated user** can create a trip (`POST /trips`) and becomes its `OWNER`; listing trips returns only trips where the user has an active membership. Every trip-scoped read — trip detail, summary, events list/single event, balances, trip ledger, member ledger, settlement suggestions, and members list — uses the same denied-read contract: `401` unauthenticated, and a uniform `404` `"Trip not found"` with no trip data for unknown trips, cross-team users, non-members, and departed members. Active-member writes below the required role keep `403` (§7 table).
- **Event writes:** shared expense, loan, cash-movement (`REPAYMENT`/`SETTLEMENT`), and refund require **MEMBER or above**. `POST /events/adjustment` requires **ADMIN or above** (a normal MEMBER gets 403).
- **Member management:** `POST /trips/:tripId/members` (add member) requires **ADMIN or above**. There is no member-removal endpoint; a member leaves themselves via `POST /trips/:tripId/members/leave`, which allows any role except OWNER, requires a zero balance (service check plus DB trigger; 400 otherwise), and does not delete the `Member` row — it sets `leftAt` so history remains intact.
- **Archive, not delete:** `POST /trips/:tripId/archive` is **OWNER-only** (guard plus service re-check). It sets `Trip.status = ARCHIVED`, never deletes rows, and is idempotent. Archived trips are read-only: event writes and member add/leave reject with 409 `"Trip is archived and read-only"` via `assertTripWritable`, while reads remain available (D4).
- **Service-layer domain re-checks:** archive ownership, trip writability, active-member/zero-balance leave, same-trip member validation for postings, and refund source/cap rules are enforced in services (and backed by database triggers where noted in §5), not left to guards alone.
- **Frontend role and archived gating:** `frontend/src/lib/permissions.ts` mirrors the backend hierarchy (`VIEWER < MEMBER < ADMIN < OWNER`) and treats a missing member, departed member, or archived trip as no write permission. Trip pages render the shared `ArchivedTripBanner` read-only notice from the trip query and hide/disable write controls and modals by role and status (`Add member` ADMIN+; expenses, loans, payments, refunds MEMBER+; adjustments ADMIN+; archive OWNER; leave non-OWNER). The archive flow uses an OWNER-only `ArchiveTripModal` confirmation (read-only, cannot be unarchived) via `useArchiveTrip`; leave uses a non-OWNER `LeaveTripModal` via `useLeaveTrip` with zero-balance guidance and server `400` surfacing. Refund creation uses `RefundModal` on eligible active-trip originals with the remaining cap from `refundedTotal`; adjustment creation uses `AdjustBalancesModal` with signed per-member allocations, live zero-sum validation, and no caller `amount`. Client checks are UX only; the backend guards remain authoritative.

---

## 8. Testing Strategy (maps directly to docs/accounting/ACCOUNTING.md §3.9)

| Layer | What's tested | How / location |
|---|---|---|
| Posting Engine + pure unit tests | Every posting rule in docs/accounting/ACCOUNTING.md §3.5 (shared-expense split methods, loan, cash movement including label-independence, refund, adjustment, zero-sum, data isolation), settlement suggestions, trip-summary aggregation/categories, env validation, error filter mappings, ops config | Jest unit config (`test/jest-posting-engine.json`) over `tests/*.spec.ts` — no DB and no mocking for the pure engine. Valid share-split cases come from `docs/testing/vectors/share-resolution.json` (consumed alongside `frontend/src/lib/shareResolution.vectors.test.ts`; backend validation errors stay in unit tests) |
| Service unit tests | Refund rules/types/cumulative caps and same-trip validation, adjustment amount derivation, ledger/settlement service logic | `tests/events.service.spec.ts`, `tests/ledger-settlements.spec.ts` with mocked Prisma collaborators |
| Repository / database integration | Atomic event + posting save; DB trigger/constraint rejection of non-zero-sum, zero-posting, append-only update/delete, non-zero-balance leave; raw SQL refund source/cumulative cap and cross-trip guards; conditional revoke migration with role absent/present; auth recovery, refresh rotation/reuse/grace, trips/members and archived read-only policy | `tests/*-spec.ts` against real test Postgres (`test/jest-integration.json`, `maxWorkers: 1`); these must not mock Prisma because the point is confirming database enforcement |
| E2E HTTP | Full event APIs, full journey/read-path/pagination, health liveness/readiness, production-vs-test throttling, auth/trip/member endpoints and rejection paths | Supertest against Nest app + test DB (`test/jest-e2e.json`; `setup-e2e.ts` sets `NODE_ENV=test`), including `tests/events.e2e-spec.ts`, `tests/read-path-and-journey.e2e-spec.ts`, `tests/health.e2e-spec.ts`, `tests/throttling.e2e-spec.ts` |
| Frontend unit/component/page | API client refresh/error behavior, hooks, stores, common components (incl. Modal focus trap/Escape/restore), pages, lib helpers, CSP parity across Vercel/nginx/theme-init | Vitest + jsdom (`frontend/vitest.config.ts`) over `frontend/src/**/*.test.{ts,tsx}`; coverage thresholds via `pnpm --filter frontend test:coverage` |
| Frontend accessibility | axe-core WCAG 2 A/AA scans (critical/serious only) on login, trips list (incl. empty/error), dashboard, expenses, balances, settle up, ledger, settings (incl. System theme), register, every forgot-password step, archived banners, action menus, mobile More sheet, and open add-expense/archive/leave/refund/adjustment/new-trip/loan/record-payment/add-member/event-details dialogs | `frontend/src/a11y/axe.test.tsx` |
| Frontend visual/a11y E2E | Tier 1 Playwright Chromium visual snapshots + real-browser `@axe-core/playwright` scans (WCAG 2 A/AA, no disabled rules, 0 critical/serious) on API-mocked production build in both themes; 64 view states | `frontend/e2e/` (`playwright.config.ts`, `visual.spec.ts`, `a11y.spec.ts`, `fixtures/`); per-platform baselines in `e2e/__screenshots__/{linux,darwin}`; run via `pnpm --filter frontend e2e`; manual-only `.github/workflows/visual.yml` (D8) |
| Build/CI guards | Production API refuses to boot without `JWT_SECRET`; frontend production build with dummy `VITE_SENTRY_DSN`; JS bundle budgets | `.github/workflows/ci.yml`; `pnpm --filter frontend check:bundle` (`frontend/scripts/check-bundle-size.mjs`) |

Rule of thumb: **if a test needs to mock Prisma to test the Posting Engine, the Posting Engine has a dependency it shouldn't have.** This is the practical enforcement of the pure-function requirement in §3.3.

---

## 9. Frontend Architecture

**Design system:** the SPA uses a custom CSS system with two themes — **Paper & Copper** (light) and **Night Teal** (dark) — applied through `document.documentElement.dataset.theme` and `localStorage` key `tally-theme` (`light` / `dark` / `system`; missing or `system` follows the OS, including live OS changes), with the saved/OS preference applied before first paint by the external same-origin script `frontend/public/theme-init.js` (CSP forbids inline scripts) and the single `theme-color` meta kept in sync with the resolved app theme. Semantic tokens live in `frontend/src/index.css`; typography uses self-hosted `@fontsource/bricolage-grotesque` (UI) and `@fontsource/spline-sans-mono` (amounts); copper means owes, teal means is owed. Motion is CSS keyframe animation that respects `prefers-reduced-motion`, with no Tailwind and no Framer Motion. Shared primitives include `useDialog` (focus trap, topmost dialog Escape, scroll lock, drag-safe overlay close, background `inert`, focus restore) used by `Modal` and the mobile More sheet; `StateMessage` + inline SVG icons (`components/common/icons/`) for empty/error states; `Skeleton`/`LoadingState`; and `ActionMenu` for the accessible **More actions** menus. Accessibility also includes skip link with focusable target, route-change focus/heading management, visible focus rings, ARIA labels/live regions, expanded jsdom axe scans, and Playwright visual regression + real-browser axe (per-platform baselines, D8). See [`docs/archive/planning/FRONTEND_REDESIGN.md`](../archive/planning/FRONTEND_REDESIGN.md) for the design record and remaining backlog.

```
frontend/
├── index.html                         # loads /theme-init.js before main bundle; viewport-fit=cover
├── public/
│   ├── favicon.svg                    # BrandMark geometry
│   └── theme-init.js                  # prepaint theme script (CSP-safe, external)
├── e2e/
│   ├── tsconfig.json                  # separate from app tsconfig
│   ├── playwright.config.ts           # vite preview :4173; {theme}-{width} projects
│   ├── visual.spec.ts                 # Tier 1 toHaveScreenshot matrix (64 view states)
│   ├── a11y.spec.ts                   # real-browser axe (WCAG 2 A/AA)
│   ├── fixtures/                      # API mocks, deterministic data, session, views, test
│   └── __screenshots__/{linux,darwin}/ # per-platform baselines
├── nginx/
│   └── default.conf.template          # SPA + /api proxy + CSP headers (self-host)
├── vercel.json                        # /api rewrite + CSP headers
├── vite.config.ts
├── vitest.config.ts
├── scripts/
│   └── check-bundle-size.mjs
├── src/
│   ├── main.tsx                       # React root, QueryClient, Sentry (optional), fonts, initTheme
│   ├── App.tsx                        # routes: /login, /register, /forgot-password,
│   │                                  # /trips, /settings, /trips/:tripId, .../expenses,
│   │                                  # .../balances, .../ledger, .../settle
│   ├── index.css                      # design tokens, primitives, keyframes, reduced motion
│   │
│   ├── a11y/
│   │   └── axe.test.tsx               # expanded jsdom axe-core scans (37 cases)
│   │
│   ├── api/                           # Axios instance + typed API functions
│   │   ├── client.ts                  # Bearer injection; single-flight 401 refresh;
│   │   │                              # auth-exempt public endpoints
│   │   ├── client.test.ts
│   │   ├── errors.ts                  # backend message extraction
│   │   ├── auth.ts
│   │   ├── events.ts
│   │   ├── events.test.ts
│   │   ├── ledger.ts
│   │   ├── members.ts
│   │   ├── settlements.ts
│   │   ├── trips.ts
│   │   └── types.ts
│   │
│   ├── components/
│   │   ├── common/                    # ActionMenu, Avatar, BrandMark, Button, ErrorBoundary,
│   │   │                              # GlassCard, Modal, MonoAmount, PasswordInput,
│   │   │                              # QueryErrorState, Skeleton, StateMessage, icons/
│   │   │                              # (+ CSS/tests)
│   │   ├── events/
│   │   │   ├── EventDetailsModal.tsx
│   │   │   ├── EventDetailsModal.css
│   │   │   └── EventDetailsModal.test.tsx
│   │   ├── layout/                    # AppShell, Sidebar, ToastContainer (+ CSS/tests)
│   │   ├── ledger/                    # BalanceChart (+ CSS/test)
│   │   └── trips/                     # ArchivedTripBanner (+ CSS/test)
│   │
│   ├── hooks/                         # shared dialog hook + TanStack Query hooks
│   │   ├── useDialog.ts               # focus trap/Escape/scroll lock/inert/overlay
│   │   ├── useDocumentTitle.ts
│   │   ├── useEvents.ts
│   │   ├── useEvents.test.ts
│   │   ├── useLedger.ts
│   │   ├── useMembers.ts
│   │   ├── useSettlements.ts
│   │   └── useTrips.ts
│   │
│   ├── lib/
│   │   ├── backgroundInert.ts
│   │   ├── balanceChart.ts
│   │   ├── categories.ts
│   │   ├── csp.test.ts                # verifies vercel/nginx CSP parity + theme-init
│   │   ├── eventBreakdown.ts
│   │   ├── password.ts
│   │   ├── permissions.ts
│   │   ├── permissions.test.ts
│   │   ├── shareResolution.vectors.test.ts  # consumes docs/testing/vectors/
│   │   ├── categories.test.ts
│   │   ├── utils.ts
│   │   └── utils.test.ts
│   │
│   ├── pages/
│   │   ├── auth/                      # AuthLayout, LoginPage, RegisterPage,
│   │   │                              # ForgotPasswordPage, securityQuestions,
│   │   │                              # AuthPages.css (+ tests)
│   │   ├── settings/                  # SettingsPage (+ CSS/test)
│   │   └── trips/                     # TripsListPage, TripDashboardPage,
│   │       │                          # ExpensesPage, BalancesPage, SettleUpPage,
│   │       │                          # LedgerPage (+ CSS/tests)
│   │       └── modals/                # AddExpenseModal, AddLoanModal,
│   │                                  # AddCashMovementModal, AddMemberModal,
│   │                                  # ArchiveTripModal, LeaveTripModal,
│   │                                  # RefundModal, AdjustBalancesModal,
│   │                                  # Modals.css (+ tests)
│   │
│   ├── store/                         # Zustand client state
│   │   ├── auth.store.ts              # user + access/refresh tokens (persisted)
│   │   ├── auth.store.test.ts
│   │   ├── theme.store.ts             # light/dark/system preference, OS follow, meta sync
│   │   ├── theme.store.test.ts
│   │   └── ui.store.ts                # modal flags, activeTripId, toasts
│   │
│   └── test/
│       ├── fixtures.ts
│       ├── setup.ts
│       └── testUtils.tsx
└── package.json
```

**Critical rule carried from docs/accounting/ACCOUNTING.md §3.8:** no component, store, or API function on the frontend ever references "debit," "credit," "posting," or "journal entry." The UI vocabulary is strictly: paid, owes, is owed, lent, borrowed, refunded, settled. If a design mock or component name introduces accounting jargon, that's a sign the abstraction is leaking.

**State split**: Zustand owns client state — auth session/tokens (`auth.store`), theme (`theme.store`), and UI state such as modal flags/active trip id/toasts (`ui.store`). TanStack Query (`hooks/`) owns everything that comes from the API (trips, events, balances, ledger, settlement suggestions) and handles caching/invalidation/refetch — these are not interchangeable, and mixing them (e.g., storing fetched balances in Zustand) reintroduces manual cache-sync bugs of exactly the kind docs/accounting/ACCOUNTING.md's single-ledger model was designed to avoid at the data layer. `TripDashboardPage` reads spending categories and recent events from `useTripSummary` (query key `['trips', tripId, 'summary']`) instead of fetching every event page; event mutations (including refund and adjustment) invalidate the summary key, and archive/leave/member hooks invalidate `['trips']` prefixes so cached trip views stay fresh.

---

## 10. Deployment Topology

**Primary topology (Neon + Render + Vercel):**

```
┌────────────────────┐      ┌──────────────────────┐      ┌────────────────────┐
│      Vercel        │      │       Render          │      │        Neon        │
│  (static SPA)      │─────▶│  (NestJS web service) │─────▶│  (PostgreSQL)      │
│  Vite build        │ HTTPS│  free tier: sleeps    │ TCP  │  runtime app_runtime│
│  /api/* rewrite to │      │  after 15 min idle,   │      │  pooled + owner    │
│  Render API        │      │  ~30–60s cold start   │      │  triggers + PITR   │
└────────────────────┘      └──────────────────────┘      └────────────────────┘
```

- **Vercel** serves the static Vite SPA from `frontend/`, with `frontend/vercel.json` applying the strict CSP header and rewriting `/api/:path*` to the Render API (`https://tally-api-f95d.onrender.com/:path*` in this deployment). `VITE_SENTRY_DSN` is a build-time variable (unset = Sentry omitted from the bundle).
- **Render** runs the NestJS API from `render.yaml` (`tally-api`, free plan, `node dist/main`, health check `/health`, `NODE_ENV=production`). Secrets `DATABASE_URL`, `JWT_SECRET`, and `SENTRY_DSN` are set in the Render dashboard, never committed. Migrations are **not** run by Render.
- **Neon** provides PostgreSQL: the runtime `DATABASE_URL` is the pooled connection using the restricted `app_runtime` role; migrations use the direct owner connection (`DATABASE_URL_OWNER`). Append-only triggers are the guaranteed guard for every connection, with the conditional `app_runtime` privilege revoke as defense in depth (D1); `/health/ready` reports DB readiness. Neon PITR/snapshots cover database backups.
- **Environment validation:** `ConfigModule` validates env with zod (`backend/src/config/env.validation.ts`) and fails fast. Production requires `JWT_SECRET` ≥ 32 characters; `NODE_ENV=production` enables the auth-specific throttler; `REFRESH_REPLAY_GRACE_MS` defaults to `10000`. Node 24 is used by Docker images, CI, deploy workflow, and root `engines.node`.
- **Migrations in deploy order:** `.github/workflows/deploy.yml` runs on pushes to `main` and `workflow_dispatch`. When required secrets are configured, it applies migrations first with the owner connection (`prisma migrate deploy` using `DATABASE_URL_OWNER`), then triggers a Render deploy via API and waits for it to become live and `/health` to respond, then deploys the SPA to Vercel (`vercel --prod`), then runs a live smoke journey (register → login → create trip → shared expense → balances). If deploy secrets are absent, the workflow cleanly skips deploy steps.
- **CI:** `.github/workflows/ci.yml` runs on pushes to `main` and `workflow_dispatch` with a PostgreSQL 16 service container (`prisma generate`, `prisma migrate deploy`, lint, backend build, frontend build with dummy `VITE_SENTRY_DSN`, bundle-budget check, frontend tests + coverage gates, production missing-`JWT_SECRET` boot rejection, and the backend test suites). A separate manual-only `.github/workflows/visual.yml` (`workflow_dispatch` with optional `update_snapshots`) runs the API-mocked Playwright visual + real-browser axe suite and uploads artifacts; it never commits snapshots and is non-blocking (D8).
- **Self-hosted alternative:** `docker-compose.yml` runs the full stack in containers: `db` (`postgres:16-alpine`, host port 5433), a one-shot `migrate` service running `prisma migrate deploy` from the backend image before the API starts, `backend` (`node:24-alpine` production image built from `backend/Dockerfile`, health check `/health`), and `frontend` (`nginx:1.27-alpine` serving the SPA on port 8080 and proxying `/api/*` to the API on the same origin with matching CSP headers). This mirrors the same migrate-before-API ordering as CI/CD.
- **Cold starts are a known, accepted limitation** on Render's free tier — documented explicitly rather than hidden, including in the FYP write-up's Limitations section.

See [`docs/operations/DEPLOYMENT.md`](../operations/DEPLOYMENT.md) for provisioning steps, environment variables, and rollback.

---

## 11. Error Handling Strategy

Errors are categorized by where they originate, and each layer only handles errors from the layer directly below it. A single global `AllExceptionsFilter` (`backend/src/common/filters/all-exceptions.filter.ts`, registered as `APP_FILTER` in `AppModule`) catches everything and maps it to HTTP. Controllers never write `try/catch` blocks for this themselves.

Before the filter runs, `main.ts` installs the global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`), request-id middleware (honors or generates `x-request-id` and echoes it on the response), `helmet`, CORS allowlist, a `100kb` JSON body limit, and a 30-second request timeout. Optional Sentry initialization happens there when `SENTRY_DSN` is set.

| Error origin / type | Example | Surfaced as |
|---|---|---|
| DTO validation (`ValidationPipe`) | Missing/invalid `amount`, unknown field, percentage shares not summing to 100 | **400 Bad Request**, field-level/message payload + error context |
| Authentication (`JwtAuthGuard`) | Missing/expired/invalid token | **401 Unauthorized** |
| Write authorization (`@RequireRole` / `RolesGuard`, service `ForbiddenException`) | VIEWER creates an event; normal MEMBER creates an adjustment; non-OWNER archives | **403 Forbidden** |
| Denied trip read (`TripReadGuard` / trips service) | Unknown trip, cross-team user, non-member, departed member on any trip-scoped read | **404 Not Found** — uniform `"Trip not found"` with no trip data (unauthenticated stays `401`) |
| Service request/domain checks (`BadRequestException`, `ConflictException`, `NotFoundException`) | Event participants not active members of the trip (write validation); archived trip write (409); refund of disallowed source/cumulative cap (400); unknown trip/event (404); duplicate email registration (409) | **400 / 409 / 404** as thrown |
| `PostingEngineError` (incl. `ZeroSumError`, `InvalidInputError`) | Payer amounts do not sum to total; postings do not balance; empty postings | **422 Unprocessable Entity**, message + error `name` + context |
| Prisma known request errors | `P2002` unique violation → **409** ("A record with these details already exists"); `P2025` not found → **404** ("Record not found"); `P2003` FK violation → **400** ("Operation violates a database constraint"); `P2014` relation violation → **400** ("Operation violates a database relationship") | mapped status + friendly message + context |
| Unknown Prisma error code | Unexpected database/Prisma failure | **500** masked message, logged with requestId and captured to Sentry if initialized |
| Database constraint trigger backstop | A bad write somehow reaches Postgres | **500 Internal Server Error**, logged + reported — treated as a bug in the service/engine layer, since triggers are a backstop, not the expected first line of defense |
| Any other `HttpException` | Nest-generated 4xx/5xx | Original status and payload preserved + context; 5xx captured to Sentry |
| Unknown/unexpected error | Unhandled exception | **500**; production message is `"Internal server error"`, non-production includes the real message; logged with stack + requestId and captured to Sentry if initialized |

Error responses include a consistent context object (`path`, `timestamp`, `requestId`) alongside `statusCode`, `error`, and `message` (domain/Prisma/unknown branches also include `name`); `requestId` comes from the request id/`x-request-id`. Sentry capture is a no-op when the SDK was never initialized (no `SENTRY_DSN`), so error reporting never crashes the request path. Logging is pino (`nestjs-pino`) with authorization/cookie/password redaction.

---

## 12. What This Architecture Deliberately Does Not Do (yet)

Consistent with docs/accounting/ACCOUNTING.md §4's non-goals:

- No event bus / message queue — everything is a synchronous request/response cycle. There's exactly one writer (the app itself) and no need for async processing at this scale.
- No microservices — this is a single deployable backend. Splitting the Posting Engine into its own service would add network calls to the one part of the system that most benefits from being a simple, fast, in-process pure function.
- No real-time sync (WebSockets/SSE) in v1 — balance updates happen via query invalidation on the client after a successful write, not push updates. Worth revisiting only if multiple people editing the same trip simultaneously becomes a real, observed problem.

---

## Guiding Principle

> Every layer in this architecture exists to protect one thing: the moment a Posting is written to the database, it is correct, complete, and permanent.
> Everything above the Posting Engine is replaceable. The Posting Engine and the invariants it enforces are not.

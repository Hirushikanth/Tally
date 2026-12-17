# Tally — Accounting Specification

> This document is the constitution of Tally's accounting engine.
> No schema, API, or UI decision may contradict this document.
> If code and this document disagree, the code is wrong.

Version: 1.0
Scope: Single-currency, "positions only" model (no expense/category accounts, no multi-currency).

---

## 1. What Is a Business Event?

A **Business Event** is the *only* way money-related facts enter Tally. It represents something that happened in the real world, described in human/business terms — never in accounting terms.

### 1.1 Definition

> A Business Event is an immutable record of a real-world financial occurrence, submitted by a user, which the Posting Engine translates into one or more balanced Postings.

### 1.2 Properties of every Business Event

- **Immutable.** Once created, a Business Event is never edited or deleted.
- **Attributable.** Every event has exactly one `createdBy` and one `createdAt`.
- **Self-contained.** An event must carry enough information for the Posting Engine to compute postings *deterministically* — no external state, no "ask the UI later."
- **Non-accounting vocabulary.** An event never mentions debit, credit, or account names. It describes what happened: who paid, who owes, who received, how much, and — for refunds — what original event it relates to.
- **Category/notes/attachments are metadata only.** They exist for human reporting and search. They must never influence how postings are computed.

### 1.3 The six Business Event types

| Type | Real-world meaning |
|---|---|
| `SHARED_EXPENSE` | One or more people paid for something on behalf of a group, split some way |
| `LOAN` | One person gives another money outside of any shared expense |
| `REPAYMENT` | Cash moves to reduce a previously created debt |
| `SETTLEMENT` | Cash moves between members to true up balances (functionally identical to repayment) |
| `REFUND` | Money comes back from a third party (hotel, vendor) related to a prior event |
| `ADJUSTMENT` | An admin-entered correction, used only when no other event type fits |

No other event types exist in v1. A new financial scenario must be modeled as one of these six, or this document must be amended first.

### 1.4 What a Business Event is *not*

- It is **not** a ledger entry. A ledger entry (Posting) is derived from it, not equal to it.
- It is **not** editable. Reality doesn't change — record a correction as a new event (see §3.6).
- It is **not** allowed to store or imply a balance. Balances are always computed (see §3.2).

---

## 2. Chart of Accounts

### 2.1 The "positions only" decision

Tally v1 does **not** model trip-level expense categories, cash accounts, or bank accounts as ledger accounts. The only accounts in the system are **Member Accounts** — one per person, per trip.

This is a deliberate simplification: Tally tracks *relative financial position between people*, not *where the trip's money physically went*. Category (e.g. "Food," "Fuel") is stored as metadata on the Business Event for reporting, but it is never a posting target.

### 2.2 The full Chart of Accounts (v1)

```
Member Account (one per Member per Trip)
```

That's the entire chart. There is no Expense, Asset, Liability, Equity, or Revenue account. Every account is structurally identical: a running signed balance for one person in one trip.

### 2.3 Sign convention

> **Positive balance = this member should RECEIVE money.**
> **Negative balance = this member OWES money.**

This is the single most important convention in the system. Every posting rule (§3.4) and every UI element that shows a balance must respect it without exception. A member who "is owed $40" shows `+4000` (minor units). A member who "owes $40" shows `−4000`.

### 2.4 Why this isn't "real" double-entry, and why that's fine

Classical double-entry requires debit-column-total = credit-column-total across at least two named accounts of different types (Asset, Liability, etc.). Tally v1 has only one account *type* (Member Account), so the rule generalizes to:

> **For every Business Event, the signed amounts across all Postings it produces must sum to exactly zero.**

This is mathematically equivalent in spirit — money is conserved, nothing is created or destroyed — but expressed as an N-party zero-sum invariant instead of a two-column balance. This is the correct simplification for a "who owes whom" system, and it's easy to extend back to a full chart of accounts later (§5) if Tally ever needs to answer "where did the trip's money actually go," not just "who owes whom."

---

## 3. Ledger Rules

### 3.1 The Ledger is a single, unified, append-only journal

There is exactly one journal per Trip. It is not split by member. A "member's ledger" is a **filtered view**: all Postings where `memberId = X`, ordered by time. There is no separate storage per member and no synchronization step, because there is nothing to synchronize — it's one table, filtered.

### 3.2 Balances are always derived, never stored as truth

```
Balance(member) = SUM(Posting.amount) WHERE memberId = member
```

Balances are computed live from Posting rows on every read. No stored or cached balance table exists; the Postings journal is the single source of truth.

### 3.3 History is immutable

- Postings are **never** updated or deleted once written.
- Business Events are **never** updated or deleted once written.
- Corrections happen by creating a **new** Business Event (`ADJUSTMENT`, or a proper `REFUND` when applicable) that produces new Postings offsetting the error. The erroneous event stays visible in history forever.

Append-only is enforced at the database level: the `BEFORE UPDATE OR DELETE` triggers installed by `20260730110000_enforce_invariants` on `"BusinessEvent"` and `"Posting"` reject every mutation attempt for every connection, including the table owner and superuser roles. Migration `20261216160000_conditional_revoke_append_only_privileges` additionally revokes `UPDATE` and `DELETE` on both tables from the `app_runtime` role when that role exists (and is a clean no-op when it does not), providing defense in depth for deployments whose runtime connection uses `app_runtime`.

### 3.4 The zero-sum invariant is enforced, not assumed

> For every Business Event, `SUM(Posting.amount WHERE businessEventId = X) == 0`. The application checks this before persistence, and a deferred database constraint trigger re-checks it at commit.

If a proposed set of postings does not sum to zero, the entire Business Event is rejected — no partial writes. The check exists in both layers: `validateZeroSum` rejects bad postings before persistence, and migration `20260730110000_enforce_invariants` installs:

- `trigger_check_posting_zero_sum` on `"Posting"` — a `DEFERRABLE INITIALLY DEFERRED` constraint trigger that rejects a commit whose postings for an event do not sum to zero.
- `trigger_check_businessevent_has_postings` on `"BusinessEvent"` — a `DEFERRABLE INITIALLY DEFERRED` constraint trigger that rejects a commit for an event with fewer than one Posting.
- `check_refund_has_refundof` — a `CHECK` constraint requiring a non-null `refundOfId` whenever `type = 'REFUND'`.
- The append-only `BEFORE UPDATE OR DELETE` triggers described in §3.3.

**3.4.1 Zero-sum validation is centralized.** The zero-sum check is implemented by one shared helper, `validateZeroSum`, invoked by the posting computation functions and again by `EventsRepository.saveEvent` before persistence. Every code path that creates a Business Event funnels through `saveEvent`; individual services never persist a Business Event or Postings directly. This prevents a new event type from being added later without the guard.

**3.4.2 Business Event creation and its Postings are one atomic transaction.** A Business Event row must never exist in the database without its corresponding Postings, even transiently. `EventsRepository.saveEvent` writes both inside a single Prisma transaction, and the deferred triggers above reject a commit that would leave an event with no postings or with a non-zero posting sum. If the Posting computation or the zero-sum check fails for any reason, the Business Event write rolls back along with it — both writes succeed together or neither is committed.

**3.4.3 Database guards for posting, member, and refund integrity.** Later migrations install database-level backstops so direct writes cannot bypass application rules:

- `20261216140000_enforce_refund_and_posting_integrity` installs `trigger_posting_member_same_trip` on `"Posting"` and `trigger_member_trip_matches_postings` on `"Member"`: every Posting's Member must belong to the same Trip as its BusinessEvent, and a Member whose Postings exist cannot be moved to another Trip.
- The same migration installs `trigger_enforce_refund_integrity` on `"BusinessEvent"`: a refund source must exist, belong to the same Trip, and have type `SHARED_EXPENSE` or `LOAN`; cumulative refunds for that source must not exceed its amount. Migration `20261218000000_refund_trigger_advisory_lock` replaces the original row-level `FOR UPDATE` lock with a transaction-scoped advisory lock keyed on the source event id (`pg_advisory_xact_lock(hashtext('refund_cap'), hashtext("refundOfId"))`), then re-reads the source row and re-checks the invariants so concurrent refunds still serialize without requiring UPDATE privilege on `"BusinessEvent"`.
- `20261216120000_enforce_member_leave_zero_balance` installs `trigger_member_leave_zero_balance` on `"Member"`: a member cannot be inserted or updated with `leftAt` set while their `SUM(Posting.amount)` is non-zero. The service layer also rejects leaving with a non-zero balance as HTTP 400.

These integrity migrations include prechecks that abort with the offending rows if existing data already violates an invariant, rather than silently reconciling it.

### 3.5 Posting rules per event type

Given the sign convention in §2.3:

| Event | Rule | Notes |
|---|---|---|
| **Shared Expense** | For each payer: `posting = amountPaid − shareOwed`. For each non-paying participant: `posting = −shareOwed`. | Supports multiple payers; each payer's own share is netted against what they paid. |
| **Loan** | Lender: `+amount`. Borrower: `−amount`. | |
| **Repayment** | Cash payer: `+amount`. Cash receiver: `−amount`. | Mechanically identical to a Loan in reverse — no special-cased logic. |
| **Settlement** | Cash payer: `+amount`. Cash receiver: `−amount`. | Mechanically identical to Repayment. Distinguished from Repayment only by intent/metadata (settling up vs. explicitly reducing a named debt), never by posting logic. |
| **Refund** | Reverses postings of the original event (`refundOf`), scaled by `refundAmount / originalAmount`, sign-flipped. Never computed independently of the source event. | Must carry `refundOfId` referencing a prior event in the same trip whose type is `SHARED_EXPENSE` or `LOAN`. Per-refund and cumulative caps apply; see §3.5.2. |
| **Adjustment** | Free-form postings, entered directly. Must still satisfy §3.4. | Reserved for cases no other event type covers. Should be rare; frequent use of Adjustment signals a missing event type, not a normal workflow. The stored `BusinessEvent.amount` is derived from the sum of positive postings; a caller-supplied `amount` is rejected by request validation (it is not a whitelisted field). |

**3.5.1 Repayment and Settlement share one implementation.** Because their posting rule is identical (cash payer `+amount`, cash receiver `−amount`), they must be implemented as a single generic "cash movement" function that takes the event type only as a label to store on the `BusinessEvent` row. If a posting-calculation function ever contains a branch like `if (type === 'REPAYMENT')`, that is a specification violation — the backend posting logic must be blind to the distinction. Only the UI (icons, labels, wording) may treat them differently.

**3.5.2 Refund validation, caps, and rejection behavior (D5).** A `REFUND` is valid only against a prior event in the same trip whose type is `SHARED_EXPENSE` or `LOAN`.

- **Archived-trip check runs first.** `createRefund` calls `assertTripWritable` before any source lookup or type validation, so a refund write on an archived trip fails with HTTP 409 and message `Trip is archived and read-only`.
- **Source checks.** A missing source, or a source in another trip, is rejected with HTTP 404 (`Original business event <refundOfId> not found in this trip`). A source whose type is not `SHARED_EXPENSE` or `LOAN` — including `REFUND`, `REPAYMENT`, `SETTLEMENT`, and `ADJUSTMENT` — is rejected with HTTP 400 and message `Refunds are only allowed for SHARED_EXPENSE or LOAN events`.
- **Per-refund cap.** `computeRefundPostings` rejects `refundAmount > originalAmount` with `InvalidInputError`, mapped to HTTP 422 with message `Refund amount cannot exceed original amount`.
- **Cumulative cap.** The service sums existing `REFUND` amounts for the source (`getRefundedTotal`) and rejects when `existingRefunds + refundAmount > originalEvent.amount` with HTTP 400 and message `Cumulative refunds cannot exceed the original event amount (<originalAmount>)`. A cumulative total exactly equal to the source amount is allowed.
- **Database backstop.** `trigger_enforce_refund_integrity` (installed in `20261216140000_enforce_refund_and_posting_integrity`, locking mechanism updated in `20261218000000_refund_trigger_advisory_lock`) re-checks source existence, same-trip ownership, allowed source type, and the cumulative cap for direct writes after acquiring a transaction-scoped advisory lock keyed on the source event id, so concurrent refunds cannot race past the cap without requiring UPDATE privilege on `"BusinessEvent"`. Raw-SQL bypass attempts are rejected at the database layer.

### 3.6 Corrections never mutate; they append

If a Shared Expense was entered wrong (wrong amount, wrong participants), the fix is:
1. Leave the original Business Event and its Postings untouched.
2. Create a new event (`ADJUSTMENT`, or a full reversal followed by a corrected re-entry) whose postings net out the error.

The audit trail must always show both the mistake and the fix as separate, timestamped events. Silent correction is a violation of this document.

### 3.7 Debt simplification never touches the ledger

Any "A owes B, B owes C → suggest A pays C" simplification is a **read-model / reporting feature only**. It:
- Never creates, modifies, or deletes a Posting or Business Event.
- Is recomputed on demand from current balances.
- Is presented to users as a *suggestion* ("Suggested settlement: A → C, $50"), never recorded as if it already happened. It only becomes real once the user actually records a `SETTLEMENT` event for the suggested payment.

### 3.8 What the UI is never allowed to do

- The UI never constructs a Posting directly. It only ever submits a Business Event.
- The UI never displays or asks the user for ledger-account terminology ("debit" / "credit" / "account"); ordinary user-login "account" wording is fine. Users think in terms of "I paid," "I lent," "I got refunded" — the six event types in §1.3 — never in ledger terms.
- The Posting Engine is the only code path permitted to create a Posting.

**3.8.1 Data isolation at the function boundary.** The Posting Engine's input type must not include `category`, `notes`, or `attachments` — not even as optional fields. The API/controller layer is responsible for splitting an incoming request into (a) financial facts (amounts, payer/participant/member IDs) passed to the Posting Engine, and (b) metadata (category, notes, attachments) attached directly to the `BusinessEvent` row. If the Posting Engine's type signature makes `category` accessible at all, this rule is already being violated, regardless of whether the field is actually used.

### 3.9 Validation checklist (must hold at all times)

- [ ] Every Business Event has ≥1 Posting, and postings sum to exactly 0. Enforced by `validateZeroSum` in `EventsRepository.saveEvent` and by the deferred constraint triggers `trigger_check_posting_zero_sum` and `trigger_check_businessevent_has_postings` from `20260730110000_enforce_invariants`.
- [ ] Every Posting references exactly one valid Member and one valid Business Event, and both belong to the same Trip. Enforced in the service layer and by `trigger_posting_member_same_trip` and `trigger_member_trip_matches_postings` from `20261216140000_enforce_refund_and_posting_integrity`.
- [ ] No Posting or Business Event row is ever updated or deleted after creation. Append-only `BEFORE UPDATE OR DELETE` triggers from `20260730110000_enforce_invariants` reject mutations for every connection, including the table owner and superuser roles; `20261216160000_conditional_revoke_append_only_privileges` additionally revokes `UPDATE`/`DELETE` on both tables from `app_runtime` when that role exists (no-op when absent) as defense in depth.
- [ ] Every `REFUND` event has a valid `refundOfId` pointing to a real prior event in the same Trip whose type is `SHARED_EXPENSE` or `LOAN`. Per-refund (`refundAmount <= original.amount`) and cumulative (`SUM(refunds) <= original.amount`) caps hold. Enforced by the service, by `check_refund_has_refundof` from `20260730110000_enforce_invariants`, and by `trigger_enforce_refund_integrity` from `20261216140000_enforce_refund_and_posting_integrity`.
- [ ] A member can leave a Trip only when their balance is zero (`SUM(Posting.amount) = 0`). The service rejects non-zero departures with HTTP 400, and `trigger_member_leave_zero_balance` from `20261216120000_enforce_member_leave_zero_balance` rejects direct `leftAt` writes.
- [ ] Archived trips are read-only: event creation (including refunds), member add, and member leave reject with HTTP 409 `Trip is archived and read-only` before other validation. Archive is owner-only and idempotent, reads remain available, and the obsolete `TripStatus.SETTLED` status has been removed (`20261216130000_remove_settled_trip_status`); the `SETTLEMENT` Business Event type remains.
- [ ] A member's displayed balance is always equal to `SUM(Posting.amount)` for that member, computed live by querying `Posting` rows on every read. There is no stored balance cache table.

**3.9.1 This checklist maps to real, passing tests.** Each bullet above has backend test coverage against the real Postgres test database and actual function signatures, not illustrative pseudocode: posting rules and zero-sum/refund calculations in `backend/tests/posting-engine.spec.ts`; zero-sum, ≥1-posting, append-only trigger, refund-reference, and leave-zero trigger enforcement in `backend/tests/events.repository.integration-spec.ts`; refund source/type/cumulative rules and cross-trip posting/member guards in `backend/tests/refund-integrity.integration-spec.ts`, `backend/tests/events.service.spec.ts`, and `backend/tests/events.e2e-spec.ts`; archived-trip read-only behavior in `backend/tests/trips-members.integration-spec.ts`; and the conditional `app_runtime` privilege revoke plus role-absent no-op in `backend/tests/conditional-revoke-migration.integration-spec.ts`. The "no update after creation" bullet is enforced by installed database triggers (with conditional privilege revoke as defense in depth), not by a comment or developer memory. The accounting engine is not considered done unless every bullet has a corresponding green test.

---

## 4. Explicit Non-Goals (v1)

To keep this specification honest about its own limits:

- **No multi-currency.** All amounts are in one currency, one unit of account, stored as integers in minor units (cents).
- **No wallet/cash/bank account modeling.** Tally doesn't know where money physically sits — only who owes whom.
- **No expense/category ledger accounts.** Category is metadata, not an account.
- **No partial-write states.** A Business Event's postings are created atomically or not at all.

---

## 5. Future Extension Path (non-binding)

If Tally later needs "where did the money actually go" (true trip-level accounting, not just positions), the Chart of Accounts would need to grow to include Expense, Asset, and possibly Equity accounts, and §2.4's simplified zero-sum rule would be replaced with a full debit-column = credit-column model. This document does not commit to that path — it exists only so that a future rewrite isn't surprised by the possibility.

---

## Guiding Principle

> A Business Event describes what happened.
> A Posting describes how it's recorded.
> A Balance describes where things stand.
> Only the first is ever entered by a human. The other two are always computed, never assumed.

---

## Decisions that diverged from the original plan

This document is normative for ledger guarantees; the code is authoritative for what is installed. The full architecture decision records live in [`../DECISIONS.md`](../DECISIONS.md):

- **D1 — Append-only mechanism:** database triggers reject updates/deletes for all connections; conditional `app_runtime` revoke is defense in depth when the role exists.
- **D2 — Stored balances removed:** balances are derived live from `Posting` rows; the legacy balance-cache table and rebuild endpoint were removed.
- **D3 — Node 24 runtime:** toolchain/runtime standard only; no ledger-rule change.
- **D4 — Archived trips read-only, `SETTLED` removed:** archived trips reject all writes (HTTP 409), and `TripStatus.SETTLED` was removed.
- **D5 — Refund integrity:** `REFUND` sources are restricted to `SHARED_EXPENSE` or `LOAN` in the same trip, with per-refund and cumulative caps and database guards.
- **D6 — Recovery flow and enumeration posture:** authentication/recovery decision only; no ledger-rule change.
- **D7 — Product scope and design direction:** prioritization/visual direction decision only; no ledger-rule change.

Other Phase 1 divergences recorded in `DECISIONS.md` include leave-zero enforcement (service plus database trigger), derived `ADJUSTMENT` amounts, and the conditional append-only privilege revoke; see the divergence log in [`../DECISIONS.md`](../DECISIONS.md) for the complete list.

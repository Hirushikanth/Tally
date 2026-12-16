# Phase 1 Manual Test — Fix Plan

**Source report:** `docs/testing/manual/phase-1/MANUAL_TEST_REPORT.md` (untracked)
**Build tested:** `feat/v1.1-phase1-remediation`, commit `9a474be`
**Branch:** `feat/v1.1-phase1-remediation`
**Constraint:** No commits without explicit confirmation. Keep the manual test plan and report untracked; this fix plan is also untracked.

**Status:** Implemented (uncommitted) — replay grace fix + strengthened tests, backend `dev` alias, T10 manual-plan correction, and report updated to PASS after re-verification (see report).

---

## Findings and priorities

| Priority | Finding | Type | Action |
|---|---|---|---|
| P0 | **T24** — concurrent/duplicate refresh can revoke the winning family, so the winner's new refresh token returns 401 | Product defect (auth, P1.2E) | Fix `AuthService.refresh` + add deterministic regression tests + update auth security docs |
| P1 | **Setup** — `pnpm dev` starts only Vite; backend never starts | Developer tooling/doc mismatch | Add backend `dev` script alias so root `pnpm dev` runs both packages |
| P2 | **T10** — fixture actually gives `mt-member-b` balance `-150`, not `-100` | Manual test plan/doc error | Correct the fixture notes and expected error in the manual test plan |

T24 blocks Phase 1 sign-off. P1 and P2 are follow-ups; T10 needs no product code change.

---

## P0 — Fix T24 (refresh-token concurrency vs. reuse detection)

### Root cause

`backend/src/auth/auth.service.ts` (`refresh`, lines 233–294):

1. It reads the token with `findUnique`.
2. If `stored.revokedAt` is already set, it immediately calls `revokeFamily(stored.userId, stored.familyId)` and returns 401 (the reuse-detection path).
3. Otherwise it enters a transaction that conditionally revokes the presented token; a loser of the atomic claim returns 401 without revoking the family.

When two refresh requests present the same token:

- If both reach step 3 together, the atomic `updateMany` lets one win and the loser just returns 401 — winner survives.
- If the loser reads the row **after** the winner commits (as observed in T24, including the 50 ms-delayed reproduction), it enters step 2 and revokes the whole family, **including the winner's newly issued child token**. The winning token then fails on its next refresh.

### Spec conflict that must be decided first

T23 and T24 are contradictory for a duplicate request that arrives after the first request has completed:

| Observable sequence | T23 expects | T24 expects |
|---|---|---|
| `A1 → A2` (200), then `A1` again (401), then `A2` | `A2` returns **401** (family revoked) | `A2` returns **200** (winner usable) |

If the duplicate `A1` request reaches the server after the first response is sent, the server sees the same sequence in both tests. There is no server-side signal that distinguishes "concurrent loser" from "sequential replay" in that case.

**Recommended policy (needs product/security sign-off):** add a short **refresh-reuse grace window** for rotated tokens.

- On replay of a token that was **rotated** (`revokedAt` set and `replacedByTokenId` set) within `REFRESH_REPLAY_GRACE_MS`, return **401** without revoking the family. The old token is still unusable; the active child remains valid.
- Outside the grace window (or after the child has been rotated), treat it as a replay: revoke the family and return 401.
- Tokens revoked by logout, password change, password reset, or family revocation (`replacedByTokenId` is null) are **not** granted grace; they remain 401 immediately.
- Default suggestion: `REFRESH_REPLAY_GRACE_MS=10000` (10 s); configurable, documented, and covered by tests. This covers real multi-tab/duplicate refresh races and makes T24 deterministic.

Consequence: **T23's immediate-replay expectation changes** to "replay within grace leaves the child valid; replay after grace (or after the child rotates) revokes the family." Update the manual plan and automated tests accordingly. If strict immediate-replay revocation is non-negotiable, do not implement grace; instead T24 must be narrowed to genuinely in-flight overlap and its manual/automated expectations revised, because the post-commit sequence cannot satisfy both tests.

### Implementation steps (for the recommended grace-window policy)

1. **Config**
   - Add `REFRESH_REPLAY_GRACE_MS` to `backend/src/config/env.validation.ts` as a non-negative integer with a documented default (`10000`).
   - Add the variable to `backend/.env.example` with a comment explaining the concurrency/replay trade-off.
   - Read it via `ConfigService` in `AuthService`, or a small helper used by `refresh()`.

2. **Refresh logic (`backend/src/auth/auth.service.ts`)**
   - Keep the atomic conditional rotation transaction; ensure a loser that hit `claimed.count === 0` still returns 401 without revoking the family.
   - For a stored token with `revokedAt !== null`:
     - If `stored.replacedByTokenId !== null` and `now - stored.revokedAt <= graceMs`, throw `UnauthorizedException('Invalid refresh token')` **without** calling `revokeFamily`.
     - Otherwise call `revokeFamily(...)` and throw the same 401 (preserve T23 reuse detection outside grace and existing logout/change-password behavior).
   - Consider making the grace check a small pure helper (e.g. `isWithinReplayGrace(stored, now, graceMs)`) so both integration and unit tests are easy to write.
   - Keep all error messages unchanged (`Invalid refresh token`) to avoid client/API contract changes.

3. **Automated tests (`backend/tests/trips-members.integration-spec.ts`)**
   - Strengthen the existing concurrent test (`allows at most one of two concurrent refreshes(...)`):
     - expect statuses `[200, 401]`;
     - expect exactly **one** active child row (change `toBeLessThanOrEqual(1)` to `toBe(1)`);
     - refresh using the winning response's `refreshToken` and expect **200**.
   - Add a deterministic post-commit duplicate test:
     - `A1 → A2` awaited; immediately replay `A1` → expect 401;
     - refresh with `A2` → expect **200** (grace protects the winner);
     - verify `A2` remains active in Prisma.
   - Update the existing reuse test (`rejects a rotated (reused) refresh token and revokes its family`) to simulate being outside the grace window — e.g. backdate the rotated row's `revokedAt` through Prisma to `now - grace - 1s`, then replay `A1` → 401 → all family rows revoked → `A2` returns 401.
   - Keep/add coverage for `change-password` and `logout` old tokens returning 401 without grace (existing tests).
   - Add a loop/stress check (or unit-level deterministic delayed replay) mirroring the manual T24 command so the old failure mode cannot silently return.

4. **Documentation**
   - Update `SECURITY.md` (auth/session hardening or Phase 1 section) with the replay grace rationale, the configurable value, and that logout/password-change revocations are immediate.
   - If appropriate, add a short ADR/note under `docs/DECISIONS.md` (or the existing P1.2E notes) explaining why strict immediate revocation is relaxed for rotated-token duplicates within the grace window.
   - Update `docs/testing/manual/phase-1/MANUAL_TEST_PLAN.md` T23/T24 expectations to match the agreed policy (if adopting grace).

5. **Verification**
   - Run backend lint/typecheck and targeted integration tests:
     - `pnpm --filter backend exec prisma generate`
     - `pnpm --filter backend test:integration -- trips-members.integration-spec.ts` (or the repository's equivalent Jest invocation)
     - `pnpm --filter backend test:e2e` for auth/regression coverage as appropriate.
   - Re-run manual T24 exactly as written, multiple times (at least 10–20 iterations), plus the 50 ms-delayed reproduction; all must return `200`/`401` with the winning token refreshing to `200`.
   - Re-test auth regressions: T4 (password reset revokes old session), T22 (silent SPA refresh), T23 (replay after grace revokes family), T25 (change-password revokes other sessions).
   - Reset local dev DB before a clean manual pass (section B1); keep test plan/report untracked.

---

## P1 — Make `pnpm dev` start both backend and frontend

**Root cause:** root `package.json` has `"dev": "pnpm --parallel dev"`, which runs a `dev` script in each workspace package. `frontend` has one; `backend` only has `start:dev`/`start`. So `pnpm dev` silently starts only Vite, contradicting `README.md` and manual test plan B1.

**Recommended fix:**
- In `backend/package.json`, add an alias:
  ```json
  "dev": "nest start --watch"
  ```
  Keep `start:dev` unchanged for existing scripts/CI.
- Verify `pnpm dev` from a clean terminal starts:
  - backend on `http://localhost:3000` with `/health` returning 200;
  - Vite on `http://localhost:5173`.
- Check `README.md` and `docs/testing/manual/phase-1/MANUAL_TEST_PLAN.md` still match; no doc change needed if the script works.
- Optionally add a small check in `backend/tests/ops-config.spec.ts` or a package-script sanity assertion if the repo already asserts tooling config there.

**Alternative:** change the root script to explicitly run both:
```json
"dev": "pnpm --parallel --filter backend --filter frontend dev"
```
and still add `backend`'s `dev` script. The alias is the smaller, less brittle change.

---

## P2 — Correct T10 fixture expectation in the manual test plan

**Root cause:** the B2 fixture inserts `mt-event` (`SHARED_EXPENSE` 100, `mt-member-b` posting `-100`) **and** `mt-adjust` (`ADJUSTMENT` 50, `mt-member-b` posting `-50`). The member's actual ledger balance is `-150`. The trigger correctly emitted `balance: -150`, while B2 notes and T10 expected text said `-100` / `balance: -100`.

**Fix (manual test plan only, untracked):**
- In `docs/testing/manual/phase-1/MANUAL_TEST_PLAN.md` section B2, update the note after the SQL fixture:
  - "`mt-member-b` has a non-zero balance (`-150`: `-100` from `mt-event` plus `-50` from `mt-adjust`)".
- In T10 expected error text, update `(balance: -100)` to `(balance: -150)`.
- No database migration, trigger, or application code change is required; the trigger and `leftAt` unchanged behavior are correct.

---

## Re-test and closure criteria

1. **T24** passes deterministically (including repeated concurrent runs and the 50 ms delayed case); no regression in T4, T22, T23, T25.
2. `pnpm dev` starts both servers; B1 setup verified.
3. T10 manual plan text matches actual trigger output; no product change.
4. Update `docs/testing/manual/phase-1/MANUAL_TEST_REPORT.md` with new run results/evidence and final verdict.
5. Confirm `git status --short` still shows manual test plan, report, and fix plan as untracked; **no commit** unless the user explicitly confirms.

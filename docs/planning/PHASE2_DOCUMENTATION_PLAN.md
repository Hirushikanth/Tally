# Tally v1.1 — Phase 2 Documentation Reconciliation Plan

> **Source:** Phase 2 of [`FEATURE_READINESS_PLAN.md`](FEATURE_READINESS_PLAN.md)
> **Baseline:** `main` at `45bfe53` (merge of PR #31, `feat/v1.1-phase1-remediation`), 2026-12-16
> **Status:** Complete — executed 2026-12-16 on `docs/phase2-documentation-reconciliation` (pending merge)
> **Estimated effort:** ~2 days (four half-day work packages)
> **Constraint:** Documentation-only sweep. **No commits without explicit
> confirmation.** Keep historical planning records as history; fix current-behavior
> docs against the code. Do not make product-code changes in this phase — if a
> doc cannot be made accurate without a code change, record it as a follow-up
> finding instead.

---

## 0. Goal and exit criteria

Reconcile every current-behavior document with the shipped v1.1 Phase 1
implementation and the recorded decisions (D1–D7), so a reader can trust the
accounting spec, architecture docs, README, deployment runbook, release
checklist, and documentation indexes. Exit when:

- [x] `docs/DECISIONS.md` records **all** D1–D7 decisions and the deliberate
      divergences from the original plan.
- [x] Rename `TripLedger` → `Tally` is complete in current-behavior docs
      (historical "formerly TripLedger" note may stay).
- [x] Append-only enforcement is described consistently as **triggers
      (guaranteed, all roles/connections) + conditional `app_runtime` revoke
      (defense in depth when the role exists)**.
- [x] Frontend design docs/README match the shipped **Paper & Copper (light) /
      Night Teal (dark)** custom-CSS system (no Tailwind, no Framer Motion,
      self-hosted fonts).
- [x] Architecture claims match the code: Prisma access boundary, backend and
      frontend folder trees, permission/error/deployment behavior.
- [x] All remaining `BalanceSnapshot` / stored-balance-cache claims are removed
      from current-behavior docs; backup "snapshot" terminology remains.
- [x] Node 24 is consistent across current setup/runtime docs; historical
      planning records left as written.
- [x] `docs/README.md` and root `README.md` indexes/status are current
      (H1–H11, v1.1 status, repository layout, testing docs link once tracked).
- [x] `DEPLOYMENT.md` numbered steps are fixed and new env vars are documented.
- [x] `RELEASE_CHECKLIST.md` is re-baselined to `v1.1.0` with migrations,
      security tests, and honest unchecked manual/backup/restore items.
- [x] Manual QA artifacts are organized under `docs/testing/manual/phase-1/`
      (done in this planning pass; tracking decision noted below).
- [x] Verification greps, relative-link check, and review checklist pass with
      evidence recorded in the completion note.

---

## 1. Ground rules

1. **Code is authoritative for what exists**; `ACCOUNTING.md` remains normative
   for ledger guarantees and records deliberate pivots.
2. **Historical planning records are not rewritten.** `DEVELOPMENT_TIMELINE.md`
   and `PRODUCTION_HARDENING.md` are explicitly kept as implementation history
   in `docs/README.md`; stale phrases there (Node 22, Framer Motion/Tailwind
   plans, BalanceSnapshot schedule, initial revoke plan) are historical context.
   Where useful, add a one-line "historical record" note or link to current
   docs instead of editing the record.
3. **Every divergence gets a DECISIONS entry.** Complete D4, D5, D7 and add a
   compact divergence log for the remaining Phase 1 pivots (section W1).
4. **No false verification claims.** Do not check items for live Neon role
   checks, production deploys, backup restore drills, or live manual QA unless
   actually performed.
5. **No commits** unless the user explicitly confirms; leave the working tree
   dirty and report `git status --short`.

---

## 2. Baseline drift audit

| Area | File(s) | Current drift at `45bfe53` | Correction |
|---|---|---|---|
| ADR completion | `docs/DECISIONS.md` (lines 7–9, 13–185) | Only D1, D2, D3, D6 recorded; note says D4/D5/D7 to be recorded during Phase 2 | Add D4, D5, D7; remove pending note; add divergence appendix/table |
| Naming | `ACCOUNTING.md` (1, 3, 14, 53, 55, 74, 78, 167, 175), `ARCHITECTURE.md` (1, 3, 233) | Still titled/referred to as `TripLedger` | Rename to `Tally`; keep historical mention in `PROJECT_CONTEXT §16` |
| Normative accounting | `ACCOUNTING.md` §3.4 (106), §3.5 (122), §3.9 (154–158) | "should eventually also exist as a trigger"; refund row lacks D5 source-type/cumulative-cap rules; checklist still mentions cached values and old mechanism wording | Describe installed deferred triggers, D5 rules/caps, live-only balances; add "Decisions that diverged from the original plan" section linking `DECISIONS.md` |
| Frontend design drift | `PROJECT_CONTEXT.md` §11 (439, 441), §13 (457–459); `README.md` (22, 195); `ARCHITECTURE.md` (29) | Tailwind + Framer Motion + "deep space / dark glassmorphism" described | Document Paper & Copper (light) / Night Teal (dark), custom CSS tokens, self-hosted Bricolage Grotesque / Spline Sans Mono fonts, CSS keyframe motion, reduced-motion, accessibility/test coverage |
| Architecture claims | `ARCHITECTURE.md` §3.4 (94), §6 (160–231), §8 (254–263), §9 (267–303), §10–11 (307–339); `PROJECT_CONTEXT.md` §10.1 (329), §10.5–10.8 (364–428), §9.1–9.3 (178–303) | "Only place `PrismaClient` is imported" is false; folder trees stale; deploy/migration flow and error mapping stale; embedded Prisma schema does not match `schema.prisma` (includes `SETTLED`, lacks auth/recovery/roles/metadata models) | State true boundary: `EventsRepository` owns event/posting writes atomically; read/lookup services use `PrismaService` directly. Replace inline schema with link to canonical `backend/prisma/schema.prisma` (or copy exact and test). Update trees, migration/deploy flow, error filter table, permissions notes against code |
| `BalanceSnapshot` removal | `ACCOUNTING.md` (156), `PROJECT_CONTEXT.md` (156, 172) | "Any cached value..." / "any cached value must be reconcilable" remain | Remove stored-balance/cache language; balances always `SUM(Posting.amount)`. Keep backup snapshot terms |
| Node runtime | Current setup docs vs historical planning | Current docs already declare Node 24; historical `PRODUCTION_HARDENING.md` / `DEVELOPMENT_TIMELINE.md` mention Node 22 as history | Verify current docs only; do not rewrite historical planning docs |
| Index/status drift | `docs/README.md` (25), `README.md` (180–203, 76–84) | Hardening index says H1–H10 (H11 exists); roadmap omits Phase 1 v1.1 remediation and H11; docs tree omits testing docs | Update to H1–H11, add current remediation status, add testing docs entry once tracked, update repository layout |
| Ops env table | `DEPLOYMENT.md` (24–47) | Missing `REFRESH_REPLAY_GRACE_MS` (present in `backend/.env.example`, default 10000) | Add row/explanation + cross-link `SECURITY.md` replay grace section |
| Ops step numbering | `DEPLOYMENT.md` (107–124) | Render provisioning list has two `2.` items | Renumber sequentially; audit other lists |
| Release checklist | `RELEASE_CHECKLIST.md` (1–133) | Entirely v1.0.0 record; no v1.1 migrations/security tests; manual QA/backup items unclear for next release | Keep concise v1.0.0 history; re-baseline main checklist to `v1.1.0` with new migrations/security coverage and honest unchecked live/backup/manual items |
| Reverse- engineering/ANALYSIS | repo root/docs | No `docs/reverse-engineering/` and no `ANALYSIS.md` at baseline | Mark N/A; if such files are imported before execution, apply the specific fixes named in `FEATURE_READINESS_PLAN.md` Phase 2 |

---

## 3. Work packages

### W1 — Complete ADRs (`docs/DECISIONS.md`) — 0.25 day

- [x] **D4 — Archived trips read-only and `SETTLED` removed**
  - Context: archived trips must reject all writes; `SETTLED` status unused.
  - Decision: archived trips read-only across events/member add/leave (409
    `Trip is archived and read-only`), archive idempotent, reads available;
    `SETTLED` removed via enum-recreation migration
    `20261216130000_remove_settled_trip_status`.
  - Consequences: no `SETTLED` state/UI; archive remains owner-only (403 for
    non-owner); reads unchanged.
- [x] **D5 — Refund integrity: restricted sources and caps**
  - Context: refunds can only reverse `SHARED_EXPENSE` or `LOAN`; prior rules
    lacked cumulative/source-type guarantees.
  - Decision: service + DB layer enforce allowed source types, per-refund cap
    (`refundAmount <= original.amount`), cumulative cap
    (`SUM(refunds) <= original.amount`) with locking/triggers in
    `20261216140000_enforce_refund_and_posting_integrity`; raw-SQL tests prove
    the database rejects bypasses; cross-trip posting/source guards included.
  - Consequences: `REFUND` of a `REFUND`/`SETTLEMENT`/`ADJUSTMENT` rejected
    (400 exact message); over-cap cases rejected (400 cumulative / 422 single);
    archived trip check runs before refund source validation.
- [x] **D7 — Product scope and design direction**
  - Context: portfolio/CV showcase with public real users, no fixed deadline,
    < 5 h/week, keep current visual identity.
  - Decision: prioritize correctness/security/ops before feature breadth; keep
    Paper & Copper / Night Teal; schedule relaunch/UI expansion after Phase 1
    and Phase 2 docs.
  - Consequences: Phase 3/5 take priority over broad UI expansion; Phase 4
    polish after launch essentials.
- [x] **Remove the "remaining Phase 0 decisions" note** (lines 7–9).
- [x] **Divergence appendix/table** (one line each, with evidence/links):
  - P1.1 complete stored-answer set + atomic reset token + public recovery
    endpoints exempt from refresh/redirect interceptor (D6).
  - P1.2A leave blocked unless balance is zero (service + DB trigger).
  - P1.2B archived read-only + `SETTLED` dropped (D4).
  - P1.2C refund source types + caps + DB triggers/tests (D5).
  - P1.2D adjustment amount derived from positive postings; caller `amount`
    rejected as non-whitelisted.
  - P1.2E refresh-token family reuse detection, atomic rotation, plus
    `REFRESH_REPLAY_GRACE_MS` grace window for rotated-token duplicates
    (cross-link `SECURITY.md`).
  - P1.3A strict CSP at Vercel/nginx; external `theme-init.js`; documented
    `localStorage` token trade-off.
  - P1.3B production-only auth throttling; global throttler disabled only in
    test; in-memory per-instance storage limitation.
- [x] Update `docs/DECISIONS.md` header/index; ensure D4/D5/D7 follow the
      existing D-number format and cross-link affected docs.

### W2 — Naming, normative accounting, and `BalanceSnapshot` cleanup — 0.5 day

- [x] `docs/accounting/ACCOUNTING.md`:
  - [x] Title/header/body `TripLedger` → `Tally` (lines listed in audit).
  - [x] §3.4/§3.9: describe installed database enforcement (zero-sum,
        ≥1-posting, refund reference, refund type/cumulative caps, cross-trip
        posting/member checks, append-only triggers + conditional revoke) and
        remove "should eventually exist" / stale mechanism wording.
  - [x] §3.5 refund row: state allowed sources and caps per D5.
  - [x] §3.9 checklist: replace cached-value bullet with live-balance statement;
        reflect D1/D4/D5/leave-zero enforcement accurately.
  - [x] Add a short **"Decisions that diverged from the original plan"**
        section linking `docs/DECISIONS.md` D1–D7.
- [x] `docs/planning/` untouched (historical).
- [x] Rename remaining `TripLedger` in `docs/architecture/ARCHITECTURE.md`
      (title, intro, line 233); scan all docs for other current-behavior hits.
- [x] `docs/architecture/PROJECT_CONTEXT.md`: remove cache claims at §8.1
      (lines 156, 172); fix §8 rule 3 (line 157) to triggers + conditional
      revoke wording.
- [x] Confirm backup/snapshot terms in `DEPLOYMENT.md` / `RELEASE_CHECKLIST.md`
      are about Neon backups and **do not** remove them as BalanceSnapshot
      references.

### W3 — Architecture accuracy (`ARCHITECTURE.md`, `PROJECT_CONTEXT.md`) — 0.5 day

- [x] **Prisma boundary (both docs):**
  - `EventsRepository` is the only place for event/posting **writes** (atomic
    transaction). Read/lookup/other services (`LedgerService`, `TripsService`,
    `MembersService`, `AuthService`, `RolesGuard`, health checks) use
    `PrismaService` directly; `PrismaService` is in `common/prisma/`.
  - Remove "only place `PrismaClient` is imported" claims (ARCHITECTURE line
    94; PROJECT_CONTEXT line 329) and align §3.4/§10.1/README lines 45–47 if
    needed.
- [x] **Folder trees:**
  - Replace ARCHITECTURE §6 tree with actual `backend/src/` layout at baseline
    (`auth/`, `common/` incl. `filters/`, `pagination/`, `prisma/`, `config/`,
    `events/` + `dto/`, `health/`, `ledger/`, `members/`, `posting-engine/`,
    `settlements/`, `trips/`, `prisma/migrations/` with actual migration names
    or a representative note, and actual `tests/` list).
  - Replace ARCHITECTURE §9 and PROJECT_CONTEXT §10.6 frontend trees with
    actual `frontend/src/` layout (`api/`, `a11y/`, `components/{common,events,layout,ledger}/`,
    `hooks/`, `lib/`, `pages/{auth,settings,trips}/`, `store/`, `test/`).
  - Update PROJECT_CONTEXT §10.5 backend tree to match §6.
- [x] **Data model/schema:**
  - PROJECT_CONTEXT §9.1–§9.3 is labeled authoritative but is stale (includes
    `TripStatus.SETTLED`; missing `User` auth fields, `RefreshToken`,
    security questions/reset tokens, `Member.role`, event metadata, etc.).
    **Preferred fix:** point §9.3 to `backend/prisma/schema.prisma` as the
    single authoritative schema and keep only a high-level model summary;
    if an inline copy is kept, copy the current schema verbatim and add a
    guard/check. Update §9.1/§9.2 summaries and §9.4 enforcement bullets
    (append-only trigger + conditional revoke, D5 refund guards, leave-zero
    trigger, cross-trip guards).
- [x] **Request/deploy/error accuracy:**
  - ARCHITECTURE §10: replace "migrations run as part of Render build/render
    step" with actual flow (`deploy.yml`: owner `prisma migrate deploy` first →
    Render deploy → Vercel deploy; compose has `migrate` service; CI runs only
    on `main`/dispatch; test Postgres service in CI). Update deployment topology
    to include the self-hosted compose path and current Vercel/Render/Neon
    setup.
  - ARCHITECTURE §11 and PROJECT_CONTEXT §10.7 error tables: describe global
    `AllExceptionsFilter` mappings (validation 400, auth 403, posting-domain
    422, Prisma P2002 → 409, P2025 → 404, P2003 → 400/409, masked 500 in
    production with requestId/Sentry reporting), not only `DomainErrorFilter`.
  - Verify §7 / §10.4 permissions matrices against controllers (`@RequireRole`):
    archive owner-only, member add/remove ADMIN+, event writes MEMBER+ except
    adjustment ADMIN+. Update descriptions if needed (e.g., archive is not a
    delete).
  - Update §8 / PROJECT_CONTEXT §10.8 test descriptions to include current
    unit/integration/e2e suites and frontend Vitest/a11y coverage.

### W4 — Frontend design drift — 0.25 day

- [x] `docs/architecture/PROJECT_CONTEXT.md`:
  - §11 tech-stack row (line 439): replace Tailwind with React 19 + Vite +
    TypeScript + custom CSS design system (semantic tokens in `index.css`,
    self-hosted `@fontsource/bricolage-grotesque` +
    `@fontsource/spline-sans-mono`), no Tailwind.
  - §11 auth row (line 441): update to actual JWT access + rotating hashed
    refresh tokens + security-question recovery (link `SECURITY.md`).
  - §13: replace deep-space/Framer Motion paragraph with final design direction:
    **Paper & Copper** (light) + **Night Teal** (dark) themes selected by
    `data-theme`/`localStorage` `tally-theme` with external `theme-init.js`
    prepaint; copper = owes, teal = is owed; glass cards, CSS keyframe
    motion, `prefers-reduced-motion`, accessibility (focus trap/Escape/restore,
    skip link, aria labels, axe tests). Link `docs/planning/FRONTEND_REDESIGN.md`.
- [x] `docs/architecture/ARCHITECTURE.md`: update line 29 diagram stack text.
- [x] Root `README.md`: update line 22 UI bullet and line 195 roadmap visual
      design bullet to Paper & Copper / Night Teal; ensure no Tailwind/Framer
      Motion claims.
- [x] Confirm `docs/planning/FRONTEND_REDESIGN.md` stays accurate; add link
      from PROJECT_CONTEXT/README rather than duplicating.

### W5 — Operations docs — 0.5 day

- [x] **`docs/operations/DEPLOYMENT.md`:**
  - [x] Renumber Render provisioning steps (lines 110–124) sequentially; check
        other ordered lists.
  - [x] Add `REFRESH_REPLAY_GRACE_MS` to the backend env table (default `10000`,
        ms; duplicate/replay inside grace returns 401 without revoking family;
        cross-link `SECURITY.md`).
  - [x] Verify env table matches `backend/.env.example` / `frontend/.env.example`
        and `SENTRY_DSN`, `VITE_SENTRY_DSN` build-time notes; keep existing D1
        role check, CSP smoke checks, backups/rollback, rate-limit scope.
  - [x] Confirm deploy flow text matches `.github/workflows/deploy.yml` (owner
        migrations before API release, SPA, live smoke).
- [x] **`docs/operations/RELEASE_CHECKLIST.md`:**
  - [x] Add a short **Previous release (v1.0.0)** block preserving the deployed/
        verified status/date and known omissions (Sentry omitted; manual QA and
        backup restore drill unchecked).
  - [x] Re-baseline the main checklist to **v1.1.0** and mark nothing as
        verified unless it was:
    - [x] Config/secrets: Node 24 images/CI, `REFRESH_REPLAY_GRACE_MS`, CSP
          headers at Vercel/nginx, `NODE_ENV=production` config checks.
    - [x] Database: all 12 migrations including
          `20261216120000_enforce_member_leave_zero_balance`,
          `20261216130000_remove_settled_trip_status`,
          `20261216140000_enforce_refund_and_posting_integrity`,
          `20261216150000_add_refresh_token_family_id`,
          `20261216160000_conditional_revoke_append_only_privileges`,
          `20261216170000_drop_balance_snapshot`; D1 role/grant catalog-query
          check (`pg_roles`, `information_schema.role_table_grants`; `\du`/`\dp`
          meta-commands unavailable in the Neon SQL editor) as manual step
          (unchecked until performed on production Neon).
    - [x] Security tests: recovery complete-answer/atomic reset/inline error;
          refresh reuse detection/atomic rotation/replay grace; leave zero
          balance; archived read-only; refund caps/types; adjustment derived
          amount; CSP/header smoke; production vs dev throttling; D1 automated
          migration test; D2/D3 static/manual checks (no dedicated automated
          tests currently).
    - [x] Backups/restore drill: Neon PITR + manual weekly snapshot + quarterly
          restore drill — keep **unchecked** if not performed; note v1.0.0
          reality honestly.
    - [x] Manual QA: link Phase 1 local manual PASS report
          (`docs/testing/manual/phase-1/MANUAL_TEST_REPORT.md`) with date/build/
          scope, and list live/manual v1.1 journey items still required
          (manual browser QA, responsive/a11y, reduced motion, live smoke) as
          unchecked until run.
    - [x] Release: tag/deploy steps for v1.1.0 unchecked until release; quick
          commands updated (`pnpm lint`, `pnpm test`, frontend tests/build,
          bundle check, `prisma migrate status`).
- [x] **`SECURITY.md`:** cross-check only; Phase 1 already documents D1, D6,
      replay grace, throttling, CSP. Ensure Phase 2 edits link to it and do not
      contradict it. Add Node 24? only if missing in runtime docs.
- [x] **`README.md` auth/roadmap:** add one line on replay grace/config and
      update roadmap "Implemented" summary (H1–H11, v1.1 Phase 1 remediation)
      and "Remaining" (Phase 2 docs, Phase 3 product surface, launch items).

### W6 — Indexes, README, and manual testing artifacts — 0.25 day

- [x] **`docs/testing/` reorganization (done in this planning pass, keep as-is):**
  - `docs/testing/README.md` — testing docs index and phase convention.
  - `docs/testing/manual/phase-1/README.md` — phase summary, outcome, links.
  - `docs/testing/manual/phase-1/MANUAL_TEST_PLAN.md`
  - `docs/testing/manual/phase-1/MANUAL_TEST_REPORT.md`
  - `docs/testing/manual/phase-1/FIX_PLAN.md`
  - Internal references in the three files point to the new paths.
  - **Tracking decision:** the user confirmed committing on this branch, so the
    testing artifacts are tracked in the same commit and `docs/testing/` is
    linked from `docs/README.md` and the root README repository layout.
- [x] **`docs/README.md`:**
  - [x] Planning table: `Production Hardening` description H1–H10 → **H1–H11**.
  - [x] Add this Phase 2 plan (and status/result once complete) to planning
        records.
  - [x] Add a **Testing & QA** section linking `testing/README.md` and Phase 1
        artifacts (tracking approved).
  - [x] Note historical planning records intentionally retain earlier plans.
- [x] **Root `README.md`:**
  - [x] Fix H1–H10 → H1–H11 in roadmap status (line 183) and refresh
        implemented/remaining bullet summary.
  - [x] Update repository layout `docs/` block (planning/operations/testing/
        decision links) to match actual tree.
  - [x] Update tech-stack/UI/visual design wording (W4); keep auth model
        current with replay grace.
  - [x] Add link to `testing/README.md` in the repository layout (tracking approved).
- [x] **`docs/planning/FEATURE_READINESS_PLAN.md`:** optionally add a Phase 2
      status line ("Executed in ...; see docs/planning/PHASE2...") or leave as
      historical plan per convention. Update this plan's status/evidence file
      instead.

### W7 — Conditional legacy imports (N/A at baseline)

- [x] Check for `docs/reverse-engineering/` and `ANALYSIS.md` before execution.
      At `45bfe53` neither exists, so mark N/A.
- [x] If imported before execution: fix doc 02 unit-test config attribution and
      doc 07 nginx/healthcheck wording; in `ANALYSIS.md` correct false claims
      (refund restrictions are enforced in app/DB code; add-member failure is
      uniform but successful add still confirms existence) and add the
      partial-answer finding. Do not invent content if absent.

---

## 4. Execution order and effort

| Slot | Work | Estimate |
|---|---|---|
| Day 1 AM | Baseline grep audit + W1 ADRs (`DECISIONS.md` D4/D5/D7 + divergences) | 0.5 day |
| Day 1 PM | W2 naming/accounting/BalanceSnapshot + W4 frontend design drift | 0.5 day |
| Day 2 AM | W3 architecture/schema/error/deploy accuracy (biggest edit) | 0.5 day |
| Day 2 PM | W5 ops docs + W6 indexes/README + verification + status note | 0.5 day |

Work package dependencies: W1 first (decisions referenced by other docs); W2/W4
independent of W3; W5/W6 after content edits so links/status are final.

---

## 5. Verification

Run from the repository root after edits:

```bash
# A. Current-behavior stale terms (historical planning + testing records and
# the ADR context may legitimately mention old terms; review any hits)
grep -RIn --exclude-dir=planning --exclude-dir=testing --exclude=DECISIONS.md \
  -E 'TripLedger|Tailwind|Framer Motion|framer-motion|node:22|Node 22|BalanceSnapshot|rebuild-snapshots' \
  README.md SECURITY.md CONTRIBUTING.md docs/accounting docs/architecture docs/operations

# B. Node 24 consistency in current setup/runtime files
grep -RIn -E 'Node(\.js)? 24|node-version: 24|node:24-alpine|>=24' \
  README.md CONTRIBUTING.md backend/Dockerfile frontend/Dockerfile \
  .nvmrc package.json .github/workflows

# C. No stale claims about Prisma boundary, generic recovery, or unconditional revoke
grep -RIn --exclude-dir=planning --exclude-dir=testing \
  -E 'only place (Prisma|`PrismaClient`?)|deliberately generic|unconditionally revoke|generic (response|error)' \
  README.md SECURITY.md docs/accounting docs/architecture docs/operations docs/DECISIONS.md

# D. Required D4/D5/D7 present and pending note gone
grep -nE '^## D[1-7] |Phase 0 decisions' docs/DECISIONS.md

# E. Relative Markdown links resolve (ad-hoc script; no repo tool required)
python3 - <<'PY'
from pathlib import Path
import re
bad=[]
for p in [Path('README.md'), Path('SECURITY.md'), Path('CONTRIBUTING.md'), *Path('docs').rglob('*.md')]:
    for m in re.finditer(r'\]\(([^)#]+)(?:#[^)]*)?\)', p.read_text()):
        t=m.group(1).strip()
        if t.startswith(('http://','https://','mailto:','#')): continue
        q=(p.parent/t).resolve()
        if not q.exists(): bad.append(f'{p}: {t}')
print('BROKEN LINKS:', bad if bad else 'none')
PY

# F. Whitespace/diff hygiene and no commits
git diff --check
git status --short
```

If any code/test/config files were touched despite the docs-only scope (should
not happen), run the full gate: `pnpm lint`, `pnpm test`,
`pnpm --filter frontend test`, `pnpm --filter frontend build`,
`pnpm --filter frontend check:bundle`.

Optional docs test improvement (only if user approves code/test additions):
add a small `backend/tests/docs-consistency.spec.ts` or CI docs check asserting
the Phase 2 invariants (no `TripLedger` in current docs, no `SETTLED` in
PROJECT_CONTEXT schema, all `docs/` relative links resolve). Keep out of scope
for the docs-only Phase 2 unless requested.

---

## 6. Acceptance mapping (FEATURE_READINESS_PLAN Phase 2)

| Plan bullet | Work package | Evidence |
|---|---|---|
| Rename `TripLedger` → `Tally` | W2 | grep A clean |
| Append-only mechanism accurate everywhere | W1/W2/W3 | DECISIONS D1 + docs review |
| Frontend design drift fixed | W4 | PROJECT_CONTEXT §11/§13, README, ARCHITECTURE |
| Architecture claims/folder tree/Prisma claim fixed | W3 | ARCHITECTURE/PROJECT_CONTEXT diff |
| `BalanceSnapshot` removal docs | W2 | grep A no current-doc hits |
| Node runtime docs | W3/W4/W6 | grep B + current docs review |
| Index drift H1–H11 | W6 | docs/README + README diff |
| DEPLOYMENT duplicate numbering | W5 | DEPLOYMENT diff |
| RELEASE_CHECKLIST re-baselined to v1.1.0 | W5 | checklist diff + honest unchecked items |
| `docs/DECISIONS.md` D1–D7 + divergences | W1 | grep D + review |
| Reverse-engineering docs/ANALYSIS fixes | W7 | N/A note or conditional fixes |
| Manual test artifacts separated/organized | W6 | `docs/testing/manual/phase-1/` tree + READMEs |

---

## 6.1 Completion note (2026-12-16)

Executed on `docs/phase2-documentation-reconciliation` as a docs-only change
against baseline `45bfe53`; all §0 exit criteria are met. Verification: §5
greps reviewed (remaining hits are intentional negative or historical
references), relative Markdown links resolve, and `git diff --check` is clean.
No product code, schema, migrations, or CI config changed. Live deployment,
production Neon role/grant verification, backup restore drill, and live manual
QA remain unchecked in `RELEASE_CHECKLIST.md`.

---

## 7. Risks and notes

- **Schema duplication risk:** copying the full Prisma schema into
  `PROJECT_CONTEXT.md` will drift again. Prefer linking to
  `backend/prisma/schema.prisma` as canonical; if keeping an inline copy, state
  its sync expectation in the doc.
- **Historical docs contain intentional stale terms:** verification grep
  A/C excludes `docs/planning/` and `docs/testing/` and allows `DECISIONS.md`
  context quotes; do not "fix" history.
- **Testing artifacts tracking:** user confirmed committing on this branch, so
  the manual QA artifacts are tracked and linked from the docs indexes; verify
  relative links after staging.
- **No live verification claims:** Phase 2 is local documentation work; do not
  mark live deployment, Neon role/grant verification, restore drill, or live
  manual QA complete.
- **Commit confirmation:** the user explicitly confirmed committing on
  `docs/phase2-documentation-reconciliation`; keep the commit scoped to Phase 2
  docs and report final `git status --short` and verification output.

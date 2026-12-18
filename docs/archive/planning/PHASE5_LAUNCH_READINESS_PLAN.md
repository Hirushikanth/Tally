# Tally — Phase 5 Plan: Launch Readiness

> **Repo path:** `docs/planning/PHASE5_LAUNCH_READINESS_PLAN.md`
> **Status:** **COMPLETED — 2026-12-18.** WP0–WP6 executed; v1.1.0 tagged at `749e58a` (PR #47) and released ([GitHub release](https://github.com/Hirushikanth/Tally/releases/tag/v1.1.0)), signed off with the documented exceptions. Release bookkeeping lives on `Dev`; `main` @ `749e58a` remains the tagged release commit. See the completion record at the bottom.
> **Parent plan:** [`FEATURE_READINESS_PLAN.md`](FEATURE_READINESS_PLAN.md) → "Phase 5 — Launch readiness (about 3–4 days)"
> **Baseline:** `Dev` @ `1507279` (PR #34, Phase 1–4 merged); `main` @ `74f96f4` (v1.0.0-era, behind `Dev`). Live stack: SPA on Vercel, API on Render, Postgres on Neon (v1.0.0 deploy).
> **Decisions in force:** D1–D8; plus the Phase 5 launch decisions L-1–L-5 (§1.4, recorded in [`DECISIONS.md`](../../DECISIONS.md)).
> **Audience:** the maintainer and any AI agent picking up a work package. Each WP is written to be executable on its own.

---

## 0. TL;DR for an agent

1. **This phase is the release itself.** Phase 5 merges `Dev` → `main`, deploys v1.1.0 through the pipeline, executes the live verification and ops drills that `RELEASE_CHECKLIST.md` has been honestly leaving unchecked, seeds a read-only demo account, and ships launch documentation (README, badges, screenshots, release notes). Then it tags `v1.1.0`.
2. **The merge to `main` IS the deploy.** `deploy.yml` runs on push to `main`: owner migrations → Render API → Vercel SPA → live smoke. Do not merge until every pre-deploy gate in WP3 is green — there is no "merge now, deploy later".
3. **Merging, pushing, deploying, and shared-database migrations all require explicit maintainer confirmation first.** Never perform them on agent initiative. Commits stay SSH-signed with no tool attribution.
4. **Two small code changes land first** (WP1 cold-start notice, WP2 demo seed script) so the release carries them; everything else is verification, operations, and documentation.
5. **Honest evidence only.** Every `RELEASE_CHECKLIST.md` item is ticked only when actually verified against the live stack, with a date and evidence note. Local runs are recorded as local. Never pre-check.
6. **The append-only journal constrains even the demo.** `UPDATE`/`DELETE` on `Posting`/`BusinessEvent` are blocked by triggers for every connection, including owner. Demo reset must therefore be *additive* (seed a new dated trip), never delete-based. Do not fight this — it is the product's core guarantee.

Suggested reading order: `docs/operations/RELEASE_CHECKLIST.md` → `docs/operations/DEPLOYMENT.md` → `docs/DECISIONS.md` (D1–D8) → `SECURITY.md` → this plan.

---

## 1. Goal, scope, and decisions

### 1.1 Goal

Take the v1.1.0 build (Phases 1–4, all merged into `Dev`) from *locally verified* to *publicly launched and operationally covered*: live deployment verified end to end, backups proven by an actual restore drill, a read-only public demo, cold-start behaviour that matches the free-tier reality, and a README that presents the project honestly (ledger-first architecture, trade-offs included) for public real users and portfolio readers.

### 1.2 Scope tiers

| Tier | Meaning | Work packages |
|---|---|---|
| **Must** | Required for a credible public v1.1.0 launch. | WP0–WP6 core |
| **Should** | Completes the launch story. | Short GIF in README, incident quick-reference card in DEPLOYMENT.md, `CHANGELOG.md` polish |
| **Could** | Valuable, defer if time is tight. | Second demo trip variant, extra screenshots beyond Appendix C, GitHub-release artwork, automating the coverage badge later |

### 1.3 Out of scope

- New product features, backend API/behaviour changes, schema changes (the seed script is additive tooling only; no migration is added by Phase 5).
- Email-based recovery, redesigning the accepted D6 enumeration posture.
- Shared rate-limit storage (Redis) — single API instance by design; documented limitation.
- Warm-up ping automation — decided against (§1.4).
- Playwright Tier 2 expansion (stays a Phase 4 Could item).
- Phase 4 maintainer checks as a separate track — they are folded into this phase's sign-off (§1.4).

### 1.4 Decisions recorded 2026-12-17 (encode at close-out in `DECISIONS.md` as Phase 5 notes)

| ID | Decision | Choice | Consequence |
|---|---|---|---|
| **L-1** | Sentry for v1.1.0 | **Enable** | Create API + SPA projects at sentry.io; set `SENTRY_DSN` on Render and `VITE_SENTRY_DSN` on Vercel **before the release build** (build-time; unset tree-shakes it out); CSP `connect-src` already allows the ingest hosts. Verify the boot/startup event and a test error after deploy. |
| **L-2** | Render cold start | **Message + document; no warm-up ping** | Frontend gets a slow-request notice ("free server may be waking up") with retry; the free-tier limitation is documented honestly in DEPLOYMENT.md and README. No standing automation. |
| **L-3** | Demo access | **Archived read-only demo trip** | Seeded demo account with a richly populated, archived (D4 read-only) trip; credentials published in README as clearly non-production. Reset is additive (new dated trip), never delete-based, because the journal is append-only for everyone. |
| **L-4** | Coverage badge | **Static self-reported** | A shields.io badge carrying the recorded local coverage numbers with an as-of date in the README. No new service, no workflow change. |
| **L-5** | Phase 4 maintainer checks | **Folded into Phase 5 sign-off** | The live QA journey is when the real screen-reader (SR-01–05), real-phone (VC-07/09), real notched-landscape (VC-08), and N-07 confirmation checks happen, against the deployed app. v1.1.0 sign-off includes them. |

---

## 2. Non-negotiables (carry into every WP)

| Rule | Detail | Source |
|---|---|---|
| **The merge is the deploy** | `deploy.yml` triggers on push to `main`. Merging `Dev` → `main` runs owner migrations against production Neon, then redeploys Render and Vercel, then the live smoke. Complete every WP3 pre-deploy gate first. | DEPLOYMENT.md |
| **Confirmation gates** | Merging to `main`, pushing, deploying, tagging, and running migrations against production all require explicit maintainer confirmation immediately before the act. Commits SSH-signed, no tool attribution. | git preferences / repo conventions |
| **Deploy via pipeline only** | Production releases go through `deploy.yml` (push to `main` or `workflow_dispatch`), never manual dashboard deploys. Manual Render "Deploy" is only for rollback. | RELEASE_CHECKLIST §8 |
| **Honest evidence** | Tick checklist items only after performing them against the live stack; record date + evidence. Local evidence is labelled local. Never claim live verification that did not happen. | Phase 1–4 convention |
| **Append-only journal** | No script or procedure may `UPDATE`/`DELETE` `Posting`/`BusinessEvent` — triggers reject it for every role, including owner. Demo reset is additive; data corrections are appended events. | D1 |
| **Strict CSP unchanged** | `frontend/vercel.json` and `frontend/nginx/default.conf.template` carry the identical policy (asserted by `csp.test.ts`). Sentry ingest hosts are already allowed; do not weaken anything for Phase 5. | P1.3A |
| **Vocabulary** | UI copy never shows "debit/credit/posting/journal entry". The cold-start notice must respect this. | ACCOUNTING §3.8 |
| **State split** | Zustand = client/UI state; TanStack Query = server data. The slow-request notice is UI state. | ARCHITECTURE §9 |
| **Bundle budget** | `check:bundle`: warn >550 kB raw / >130 kB gzip; fail >700 kB / >160 kB. Last recorded: **549 kB raw / 103.4 kB gzip** — the raw warn headroom is ~1 kB. WP1 must stay tiny and re-check. | `frontend/scripts/check-bundle-size.mjs` |
| **Node 24** | All gates under Node 24 (`nvm use`; `.nvmrc`). | verified Phase 4 |
| **Tests with every change** | WP1 and WP2 ship with Vitest/Jest coverage and keep `pnpm lint`, `pnpm test`, both builds, and `check:bundle` green. | repo convention |
| **No new runtime dependencies** | Cold-start notice uses existing axios/store/CSS. The seed script may add only dev tooling (e.g. `tsx`) with a documented reason; it reuses the posting engine and existing deps. | D7 budget discipline |

---

## 3. Baseline

### 3.1 Branch and release state (verified 2026-12-17)

- `Dev` @ `1507279` — Phase 1 remediation (PR #31), Phase 2 docs, Phase 3 product surface (PR #33 @ `5db76a2`), Phase 4 frontend finish (PR #34) all merged. Working tree clean.
- `main` @ `74f96f4` — still at the v1.0.0-era code. **The v1.1.0 release is the `Dev` → `main` merge.** (Note: `RELEASE_CHECKLIST.md` line "Re-baselined … from `main` at `45bfe53`" misstates the branch — `45bfe53` is the Phase 1 merge into `Dev`, not `main`. Correct the wording during the WP5 docs sweep.)
- Live stack (v1.0.0, deployed 2026-08-03): SPA https://tally-spa.vercel.app, API https://tally-api-f95d.onrender.com, Neon DB with restricted `app_runtime` role. Deploy secrets exist; `deploy.yml` is fully configured.
- `RELEASE_CHECKLIST.md` v1.1.0: every live item unchecked (deployment, D1 Neon role/grant check, restore drill, live manual QA, Sentry outcome, dispatch of `visual.yml`). These unchecked items **are** the Phase 5 work list.
- `.github/workflows/visual.yml` exists in `Dev` and becomes dispatchable once the merge lands it on `main`.

### 3.2 Local verification state (from Phase 4 close-out, 2026-12-17)

- Frontend: 53 files / 397 tests pass; coverage 94.19/89.82/97.16/96.6 (thresholds 40/40/40/30); build + `check:bundle` green (549 kB raw / 103.4 kB gzip); Playwright `e2e` 128 passed / 16 skipped on macOS and in the Linux container.
- Backend (Phase 3 record): posting-engine 104, integration 85, e2e 59 tests pass; 13 migrations, `migrate status` clean.
- Known pending: maintainer screen-reader/real-device cases (folded into this phase, L-5); `ExpensesPage` retains an older aria-label pattern (Tier 2 Could item, not a blocker).

### 3.3 What already exists (don't rebuild)

- **Ops tooling:** health endpoints, pino logs with `x-request-id`, Sentry integration (no-op without DSN), Neon PITR (Free-plan 6-hour window) + manual weekly snapshot + quarterly restore drill documented in DEPLOYMENT.md, rollback table, deploy pipeline with live smoke.
- **Demo building blocks:** the API can create every event type; `archived` trips are read-only (D4); the posting engine functions are pure and reusable for deterministic seeding; the deploy smoke journey already exercises register → trip → expense → balances over HTTP.
- **README assets:** CI badge, live URLs, setup/scripts/testing sections, architecture layering summary — all current; Phase 5 restructures the top of the file and adds launch content, it does not rewrite the technical core.
- **CSP:** Sentry ingest wildcards present in both deployment configs; `csp.test.ts` asserts parity.

### 3.4 Production-data risk to retire before merging

The 2026-12-16 migrations **fail closed** on pre-existing rows that violate the new invariants (leave-with-balance, `SETTLED` status, refund source/caps, cross-trip postings). Production has real data since 2026-08. **Audit first (WP3, read-only), reconcile if needed, then merge.** A migration abort mid-`migrate deploy` leaves the API un-released (old v1.0.0 API keeps running) but the schema partially advanced — recoverable, but avoidable entirely by the audit.

---

## 4. Work packages

Effort is focused hours; total ≈ **28 h** (~3–4 days). Under D7's <5 h/week cadence this is a multi-week calendar tail — the tiers in §1.2 define safe stop points, and WP boundaries are pausable. Code work lands on branch `feat/phase5-launch-readiness` (from `Dev`), merges back to `Dev`; the release merge `Dev` → `main` happens once, in WP3.

### WP0 — Baseline and hygiene (≈ 2 h) · Must

**Tasks**

1. Confirm `Dev` @ `1507279` is clean and current (`git status`, `git log`).
2. Run and record the full local gate suite under **Node 24**: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm test` (backend unit/integration/e2e — requires local Postgres — plus frontend suite), `pnpm --filter frontend test:coverage`, `pnpm --filter frontend build`, `pnpm --filter frontend check:bundle`, `pnpm --filter frontend e2e`, `pnpm --filter backend exec prisma migrate status`. Record counts, coverage, bundle numbers — they feed the README badges (L-4) and release notes.
3. Create `docs/testing/manual/phase-5/` with the standard four files (`README.md`, `MANUAL_TEST_PLAN.md`, `MANUAL_TEST_REPORT.md`, `FIX_PLAN.md`) per `docs/testing/README.md` conventions; the plan content is Appendix A of this document.
4. Run the local Docker Compose smoke once (`docker compose up --build -d` + the CSP/header curl block from DEPLOYMENT.md) to confirm the self-hosted topology still builds end to end on Node 24.
5. List every unchecked live item in `RELEASE_CHECKLIST.md` as the tracking backlog for this phase.

**Acceptance:** baseline numbers recorded in the phase-5 README; all gates green before any change; branch `feat/phase5-launch-readiness` exists.

---

### WP1 — Cold-start notice and retry (≈ 4 h) · Must (code)

**Problem.** Render free tier spins the API down after idle; the first request can take 30–60 s. Today users see a skeleton (Phase 4 skeletons) and then possibly a slow failure with no explanation.

**Implementation (L-2: message + document; no warm-up automation)**

1. Add a slow-request indicator to the frontend: when an in-flight `/api` request exceeds a threshold (~8 s), show a small, dismissible notice — copy to the effect of: *"Tally's free server may be waking up — this can take up to a minute. Hang tight or try again shortly."* No accounting vocabulary; respects reduced motion; token-driven styling.
2. Implementation shape: an axios request/response interceptor pair in `frontend/src/api/client.ts` plus a tiny piece of UI state (Zustand ui store or a focused store slice) rendered near the app shell (not a modal — it must not trap focus or block interaction). Auto-clear on response/error; coexists with the existing error `Retry` in `QueryErrorState`.
3. Threshold as a constant; only count requests still pending (no timers left running after completion); pause-aware under `prefers-reduced-motion` (text-only change is fine).
4. Document the limitation honestly: `docs/operations/DEPLOYMENT.md` gets a short "Cold starts (free tier)" subsection; README's trade-offs section (WP5) mentions it.
5. Tests: interceptor fires/hides with fake timers; render + accessible name; reduced-motion not broken; existing suites untouched. `csp.test.ts` unaffected.

**Acceptance:** notice appears only after the threshold, clears on completion, never blocks input; `pnpm --filter frontend test`/`build`/`check:bundle` green — **bundle stays under the 550 kB raw warn line** (last headroom ~1 kB; keep the addition under it, and record the new numbers); lint + `tsc -b` clean.

---

### WP2 — Demo seed script and demo runbook (≈ 5 h) · Must (code + docs)

**Design (L-3).** A seeded, publicly documented, **read-only** demo: one demo user, one richly populated trip covering all six event types with interesting balances, then archived (D4) so nobody — including the demo user — can write to it. Credentials are public by design and labelled non-production; the account holds nothing sensitive.

**Implementation**

1. New script `backend/scripts/seed-demo.ts` (add a dev-only runner dependency such as `tsx` only if needed; document it):
   - Reads `DEMO_EMAIL`, `DEMO_PASSWORD` (documented defaults for the public demo: e.g. `demo@tally.app`); creates the user with a bcrypt-hashed password via the same auth-service code path.
   - Creates a trip + 4–6 members (additional members may be stand-in users with random passwords — the demo user is the only published credential and is the trip OWNER).
   - Creates events by **computing postings with the pure posting-engine functions and persisting through Prisma in the same atomic shape as `EventsRepository`** — never hand-rolled amounts; the DB triggers validate everything the same way they validate the app.
   - Trip composition per Appendix B: shared expense (multi-payer), loan, repayment, settlement, refund (within D5 caps), adjustment; ends with non-trivially non-zero balances so balances/settle-up/ledger all show real content.
   - Archives the trip via the same rule the service uses (status `ARCHIVED`).
   - **Idempotent:** if the demo user + an active archived demo trip already exist, the script no-ops with a report (never duplicates, never mutates — triggers forbid it anyway).
   - **Reset is additive:** `--recreate` seeds a *new* dated demo trip (e.g. "Kandy Weekend — demo, Dec 2026") and leaves the old one as history on the demo account. Deleting is not possible and must not be attempted.
2. A Jest integration test (real Postgres, like the existing integration suites): seeding on an empty DB produces the expected balances; re-run is a clean no-op; `--recreate` adds a second archived trip without touching the first; refund/settlement numbers reconcile (zero-sum holds per trip).
3. New runbook `docs/operations/DEMO.md`: what the demo is, how to seed (`DATABASE_URL` owner or `app_runtime` connection — INSERT-only is fine for both), the reset procedure, and the accepted trade-offs (public credentials, read-only, additive reset). Cross-link from DEPLOYMENT.md, README, and SECURITY.md ("public demo account" note under accepted trade-offs).
4. **No credentials are committed.** Defaults for the public demo password are documented in README/DEMO.md as *the* demo credential — that is the product decision (public, non-production, read-only), not a leaked secret.

**Acceptance:** integration test green; script no-ops on re-run; `pnpm lint` + backend suite green; DEMO.md exists; production seeding is **not** run yet (that happens post-deploy in WP3).

---

### WP3 — Merge, deploy, and live verification (≈ 6 h) · Must (maintainer + agent)

> **This is the release.** Everything before it is preparation; everything after it is proof. The merge to `main` requires explicit maintainer confirmation at the moment of merging.

**Stage A — Pre-deploy configuration (before any merge)**

1. **Production-data audit (read-only, owner connection):** run the four audit SELECTs against production Neon — members with `leftAt != null` and non-zero balance; trips with status `SETTLED`; refunds violating D5 sources/caps; cross-trip postings. Reconcile any hits **before** merging (append corrective events, or resolve with the demo/no-data case in mind); record the audit result in the phase-5 report.
2. **Sentry (L-1):** create the two sentry.io projects (API, SPA); set `SENTRY_DSN` in Render env (restart not needed — it happens at deploy) and `VITE_SENTRY_DSN` in Vercel project env for Production **before the release build** (build-time only; a dummy value builds identically, so a wrong-DSN build is still safe). Confirm CSP `connect-src` needs no change (it doesn't — already asserted).
3. Confirm `CORS_ORIGINS`/`FRONTEND_URL` in `render.yaml` match the SPA origin; confirm deploy secrets all still present; confirm `DATABASE_URL` (pooled `app_runtime`) and `DATABASE_URL_OWNER` are the right roles.
4. Merge WP1/WP2 branch into `Dev`; re-run the full local gates on the merge commit; get maintainer confirmation for everything that follows.

**Stage B — The release merge**

5. Open the `Dev` → `main` PR (SSH-signed, no attribution). **Explicit maintainer confirmation immediately before merging.** Merging + pushing triggers `deploy.yml`: owner `prisma migrate deploy` (13 migrations) → Render deploy (waits for `live` + `/health`) → Vercel `--prod` deploy → live smoke (register → trip → expense → balances).
6. Watch the run: all 13 migrations apply cleanly (the Stage-A audit is what guarantees the fail-closed prechecks don't trip), Render reaches `live`, `/health` + `/health/ready` return 200, smoke passes. If a migration aborts: STOP — do not retry blind; reconcile per DEPLOYMENT.md (`migrate resolve --rolled-back`, fix data, re-run). Do not manually deploy around the pipeline.

**Stage C — Post-deploy live verification (fresh browser profile; agent automates what it can, maintainer performs human-only cases)**

7. **Seed the demo** (WP2 script) against production Neon; log in with the public demo credentials; confirm the archived banner, read-only enforcement (no write controls; direct API write → `409`), and that balances/ledger/settle-up render the seeded content.
8. **API/security spot checks on the live origin:** Helmet headers present, `X-Powered-By` absent, CORS allowlist, error mapping (dup email 409, bad trip 404, validation 400), recovery inline errors without redirect, production throttling observable (respect the 5/min auth limit — space the checks), masked 5xx shape with `requestId`.
9. **CSP/header smoke on both live targets:** the DEPLOYMENT.md curl block against the Vercel origin (`/`, `/theme-init.js`, a hashed `/assets/*.js`) and the equivalent against local nginx (same config template) — strict policy present everywhere, no inline scripts.
10. **Live QA journey (Appendix A / checklist §6):** register → logout → login (case-insensitive) → recovery flow → trip → second member → all six event types → balances/ledger reflect everything → settle suggestion appears; archived read-only; leave-at-non-zero blocked, leave-at-zero succeeds; silent refresh past expiry; logout revokes; backend-stopped error states (do this on the *local* stack, not by killing production — record it as local evidence); responsive + keyboard walkthrough on the live origin; axe on live login/trips/dashboard — 0 critical/serious; reduced-motion on.
11. **Sentry verification:** confirm the `sentry_sdk.init` boot event in the API project; trigger one deliberate frontend render error on the live origin (e.g. a temporary test route is *not* needed — use the ErrorBoundary path via a forced error in a dev session against the live API, or stage the check in a preview deploy if a clean production trigger isn't available — record honestly what was actually verified) and confirm the event lands with the `production` tag.
12. **Dispatch `visual.yml`** (now that it exists on `main`): one normal run (report/diff artifacts) and, if needed, one `update_snapshots` run whose Linux baselines a human commits. Confirm artifacts upload.
13. **Maintainer human checks (L-5):** real screen-reader pass (SR-01–05), real phone (VC-07, VC-09), real notched landscape (VC-08, N-07 confirmation). Log results in the phase-5 report; blockers found here are fixed before the tag (WP6 waits on this); minors go to FIX_PLAN.md as post-release follow-ups.

**Acceptance:** `deploy.yml` green end to end; every item above has a dated result in the phase-5 report; `RELEASE_CHECKLIST.md` §1–§6 live items ticked with evidence; any blocker is fixed, re-verified, and re-deployed through the pipeline (a second pipeline run is normal and cheap).

---

### WP4 — Public operations drill (≈ 4 h) · Must (maintainer-driven)

> Runs against the v1.1.0 production database (after WP3 Stage B). These are the checklist §7 items plus the operational posture a public app owes its users.

**Tasks**

1. **D1 role/grant check on production Neon (owner connection):** in the Neon SQL editor (SQL only; `\du`/`\dp` meta-commands are unavailable), query `pg_roles` and `information_schema.role_table_grants`; confirm the runtime `DATABASE_URL` uses `app_runtime`, not the owner, and that `UPDATE`/`DELETE` are revoked from it on the append-only tables. Paste the output into the checklist evidence.
2. **PITR verification:** confirm PITR is enabled on the Neon project, record the retention window (set by plan tier; 6 hours on the Free plan), and note it in the checklist.
3. **Weekly snapshot baseline:** create the first manual snapshot from `production` via **Backup & Restore → Create snapshot** and name it `weekly-YYYY-MM-DD`; the Free plan allows one manual snapshot and no schedules, so note the rotation policy (replace old with new each week).
4. **Restore drill (the headline item):** create a **throwaway branch** via **Branches → Create branch → Branch data and schema from a past point in time** (the dashboard's Restore dialog restores in place); run `prisma migrate deploy` against it (expect no pending migrations); run a read smoke against it (production is never touched); confirm `migrate status` clean; **delete the branch**. Record the whole procedure with timestamps in the checklist §7 — this is the drill the v1.0.0 record honestly left undone.
5. **Incident quick-reference (Should):** add a short "If something is broken" card to DEPLOYMENT.md: check `/health` → Render logs (`x-request-id` correlation) → Neon status/console → Sentry issues → rollback table (API first, SPA second, DB last, never DB first). One screen of text; it is the difference between a runbook and panic.
6. Confirm the in-memory-rate-limit / single-instance limitation is stated in DEPLOYMENT.md and README trade-offs (already true — verify, don't rewrite).

**Acceptance:** checklist §7 fully ticked with real evidence (PITR, snapshot, **restore drill performed**, D1 check pasted); throwaway branch deleted; incident card merged (or explicitly deferred with a note).

---

### WP5 — README and launch documentation (≈ 5 h) · Must

> The parent plan's README requirements, executed honestly. Screenshots come **from the live v1.1.0 app** (post-WP3), not mocks.

**Tasks**

1. **Restructure the top of `README.md`:**
   - One-paragraph pitch (ledger-based collaborative expense tracking; "a ledger never lies") with the live link and the **demo credentials** (clearly non-production, read-only).
   - Badges row: existing CI badge + **static coverage badge (L-4)** with the WP0 numbers and an as-of date; note the honest "self-reported, as-of" caption.
   - **Screenshots (Appendix C):** light + dark dashboard, balances/settle-up, mobile width — captured from the live app at the documented viewport/theme settings; store under `docs/assets/screenshots/`; a short **GIF (Should)** of the add-expense → balances flow if time allows.
   - **Architecture diagram:** a small Mermaid flowchart of `Controllers → Services → Posting Engine → Repository → PostgreSQL` with the read path (balances/ledger/settlement derived, never stored). GitHub renders Mermaid natively.
   - **"Why a ledger" section:** the three-paragraph version of what README already says — immutability, DB-enforced invariants, corrections-as-new-events — aimed at a reader who has only used splitting apps.
   - **Design decisions & trade-offs section (honest, per the parent plan):** posting engine purity; append-only journal + triggers (D1); tokens in `localStorage` + strict CSP (link SECURITY.md); security-question recovery with the accepted D6 enumeration trade-off; free-tier cold starts (L-2); in-memory per-instance rate limits; localStorage-not-httpOnly rationale.
   - Verify (don't blindly trust) the existing Setup/Scripts/Testing sections against the v1.1.0 repo state; fix the Roadmap status section to reflect v1.1.0 shipped.
2. **Release notes:** add `CHANGELOG.md` (root, Keep-a-Changelog-lite) with a **v1.1.0** entry summarizing Phases 1–5 (recovery hardening, ledger/refund/refresh-token invariants, archived read-only + `SETTLED` removed, Node 24, CSP, product surface completion, a11y + visual regression suite, demo access, cold-start notice, Sentry enabled). Draft the GitHub release body from it in WP6.
3. **Correct `RELEASE_CHECKLIST.md` wording** from §3.1 (the "from `main` at `45bfe53`" line) and tick the §8 release items as they complete in WP6 (not before).
4. **Docs index sweep:** update `docs/README.md` (status line + planning index), `docs/testing/README.md` (phase-5 row), link DEMO.md from the operations table, and record the L-1…L-5 decisions as Phase 5 notes in `DECISIONS.md` (no D-renumbering needed unless the maintainer prefers a D9 for the demo-access trade-off).
5. Cross-check README claims one final time against the live stack (every URL, badge, screenshot, and statement must be true the day it merges).

**Acceptance:** README presents pitch → demo → screenshots → architecture → trade-offs in the first screen and a half; no stale claims; docs index consistent; CHANGELOG exists; screenshots are of the deployed v1.1.0.

---

### WP6 — Release close-out (≈ 2 h) · Must

**Tasks**

1. Final full gate run on the `main` release commit (CI on `main` should already be green — verify the actual run, don't assume): lint, all tests, coverage, builds, bundle, `migrate status`.
2. Confirm WP3/4 human checks have no unresolved blockers (minors are logged, not blocking).
3. **Tag the release (explicit maintainer confirmation):** `git tag v1.1.0 && git push origin v1.1.0`; create the GitHub release with the CHANGELOG body and the screenshot assets.
4. Tick the final `RELEASE_CHECKLIST.md` §8 items with dates and evidence links; add the phase-5 completion record to this document (what shipped, evidence, anything deferred — same format as the Phase 4 record); update `docs/README.md` and `docs/testing/README.md` status lines to "v1.1.0 released".
5. Note the post-release backlog explicitly (minors from FIX_PLAN.md, Phase 4 Tier 2 Could items, WP1 threshold tuning feedback from real users).

**Acceptance:** `v1.1.0` tagged and pushed with a GitHub release; checklist shows zero unchecked v1.1.0 blockers (any deliberately-unchecked non-blockers are named with owners); completion record written; the repo's story — code, tests, docs, live stack — is consistent end to end.

---

## 5. Definition of done

- [x] WP0 baseline recorded; all gates green on `Dev` @ the Phase 5 base before changes.
- [x] Cold-start notice shipped with tests; bundle within budget; limitation documented (L-2). (Live notice trigger not observed naturally — LQ-13 pending, see completion record.)
- [x] Demo seed script + integration test + `DEMO.md` shipped; production demo seeded, verified read-only, credentials published as non-production (L-3).
- [x] Pre-deploy audit of production data clean (maintainer-reported execution; raw query outputs not captured); Sentry DSNs configured **before** the release build (L-1).
- [x] `Dev` → `main` merged with explicit confirmation; `deploy.yml` ran the full pipeline (13 migrations, Render live, Vercel prod, live smoke) — all green.
- [x] Live verification (Appendix A / checklist §1–§6) performed against the deployed stack with dated evidence; no pre-checked items. (LQ-07, LQ-13, LQ-17 and maintainer human checks are recorded as deferred exceptions, not passes.)
- [x] D1 production role/grant check pasted into the checklist; PITR verified; first manual weekly snapshot created; **restore drill performed end to end and recorded**; throwaway branch deleted.
- [x] Sentry outcome recorded (enabled, not omitted); live data flow verified (`tally-api` receiving live data with both releases tracked, 100% crash-free; boot/startup event does not exist in the API code, wording corrected; `tally-spa` DSN configured, no events received).
- [x] `visual.yml` dispatched on `main`; update-snapshot artifact `visual-snapshots-linux` downloaded and verified; confirming Linux run green.
- [ ] Maintainer SR-01–05 / VC-07 / VC-08 / VC-09 / N-07 checks — **DEFERRED** at sign-off (owner: maintainer; to complete before v1.1.1 planning begins; L-5). Not ticked as pass.
- [x] README pitch/screenshots/architecture/trade-offs/badges + CHANGELOG merged; docs index consistent; the checklist's branch-wording error corrected.
- [x] `v1.1.0` tagged and pushed; GitHub release published; completion record + honest post-release backlog written.

---

## 6. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Fail-closed migration aborts mid-`migrate deploy` | Release stalls; schema partially advanced | Stage-A read-only audit **before** merging; reconcile data first; if it still aborts: stop, `migrate resolve --rolled-back`, reconcile, re-run pipeline — never deploy manually around it |
| Merge to `main` happens before pre-deploy config is ready | Vercel builds without `VITE_SENTRY_DSN` (Sentry silently tree-shaken out) | WP3 Stage A is an ordered gate list; the confirmation step sits *after* it; a wrong-but-set DSN is safe (dummy builds identically) |
| Bundle budget breach from WP1 | `check:bundle` warn (550 kB raw) — headroom is ~1 kB | Tiny implementation, measure immediately, move nothing else into the initial chunk |
| Demo account abused (it is public by design) | Nuisance data, cost | Read-only archived trip (D4) removes all write surface; auth throttling in production; nothing sensitive in the account; trade-off recorded in SECURITY.md |
| Demo "reset" temptation to delete rows | Impossible (triggers) and a bad story | Additive `--recreate` design from day one; DEMO.md explains why reset respects immutability |
| Maintainer SR/device checks find a blocker late in the phase | Tag slips | They are scheduled *inside* WP3 (before WP6's tag); budgeted fix slot exists; only minors may slip to the post-release backlog |
| Restore drill hits free-tier limits or surprises | Checklist §7 stays dishonest if skipped | Drill restores to a **new branch** (production never at risk); delete immediately after; if Neon blocks it, record exactly what happened and the follow-up — never silently untick |
| Real-user cold-start complaints despite the notice | Perception of slowness | The notice sets expectations; trade-off documented; revisiting warm-up automation is a named post-release option (L-2 kept reversible) |
| Screenshot/badge staleness after future UI changes | README slowly lies | As-of dates on both; Playwright baselines (D8) guard UI drift; recapture is listed in the post-release backlog |
| Scope creep into Phase 4 Tier 2 / new features | 3–4 days becomes weeks | §1.3 out-of-scope list; every extra idea gets logged to the post-release backlog, not absorbed |

---

## 7. Commands cheat-sheet

```bash
# Baseline / per-slice gates (Node 24: nvm use)
pnpm install --frozen-lockfile
pnpm lint
pnpm test                                  # backend (needs local Postgres) + frontend
pnpm --filter frontend test:coverage
pnpm --filter frontend build && pnpm --filter frontend check:bundle
pnpm --filter frontend e2e                 # Playwright visual + real-browser axe (API-mocked)
pnpm --filter backend exec prisma migrate status

# Local full-stack smoke (nginx topology)
docker compose up --build -d
curl -s localhost:8080/api/health && curl -s localhost:8080/api/health/ready
curl -sI localhost:8080/ | grep -i '^content-security-policy:'

# Demo seed (local first; production after deploy — owner or app_runtime URL)
DEMO_EMAIL=demo@tally.app DEMO_PASSWORD='<demo-password>' \
  pnpm --filter backend exec tsx scripts/seed-demo.ts          # add --recreate for an additive reset

# Live checks (run from the deploy machine; never commit real values)
curl -s https://tally-api-f95d.onrender.com/health
curl -sI https://tally-spa.vercel.app/ | grep -i '^content-security-policy:'

# Release (explicit maintainer confirmation each step)
# 1. merge Dev -> main  (triggers deploy.yml: migrations -> Render -> Vercel -> smoke)
# 2. git tag v1.1.0 && git push origin v1.1.0
# 3. dispatch .github/workflows/visual.yml on main
```

---

## 8. Sequencing note

WP order is deliberate and mostly serial: **WP0 → WP1 & WP2 (code) → merge code to `Dev` → WP3 Stage A (pre-deploy config + audit) → WP3 Stage B (release merge) → WP3 Stage C (live verification) → WP4 (ops drills) → WP5 (docs from the live app) → WP6 (tag + close-out).** WP4's restore drill needs the v1.1.0 schema live, and WP5's screenshots need the deployed app — hence both sit after WP3. The only parallelism worth exploiting is WP1 and WP2 (independent code slices), and the maintainer human checks can overlap WP4/WP5.

Everything before WP3 Stage B is safely pausable (D7 cadence). **After the merge, the phase is "live": the public stack is on v1.1.0 the moment the pipeline goes green, so Stage C, WP4, WP5, and WP6 should run as one continuous push to the tag.**

---

## 9. Agent working agreements

- Run every gate under **Node 24**. Commits: one slice per commit, SSH-signed, no tool attribution; `feat(frontend): …`, `feat(backend): …`, `test(backend): …`, `docs: …`.
- **Never merge to `main`, push, deploy, tag, or run anything against production without explicit maintainer confirmation in that moment.** Present the gate state, then wait.
- Read-only against production until WP3 Stage B: audit SELECTs only, no `UPDATE`/`DELETE`/`INSERT`. After Stage B, the only production writes are the demo seed (WP3 Stage C) and pipeline-driven ones.
- Production migrations run **only** through `deploy.yml` (owner `DATABASE_URL_OWNER` secret), never ad hoc from a shell.
- Verify before trusting: re-confirm every checklist claim against the live origin; record what was *actually* run, when, and from where. Local evidence is labelled local; emulated evidence is labelled emulated.
- If a live check fails: reproduce, log it in the phase-5 `FIX_PLAN.md` with severity, fix through the normal branch → `Dev` → pipeline path (a second pipeline run is normal), and re-verify. Never "come back to it" silently.
- Don't change aria-labels or visible strings casually — tests query them; grep before editing.
- Frontend work respects the Phase 4 non-negotiables (tokens, no inline `<style>`/`<script>`, 44 px targets, reduced motion, colocated tests).
- The append-only journal is not an obstacle to route around; any procedure that "needs" to edit or delete ledger rows is wrong by definition.

---

## Appendix A — Live QA and maintainer case catalogue (for `MANUAL_TEST_PLAN.md`)

Run against the **deployed v1.1.0 stack**, fresh browser profile, unless marked *local*. Record browser/OS/date per case.

### A.1 Live API & security spot checks

| ID | Case | Expected |
|---|---|---|
| LQ-01 | `GET /health`, `GET /health/ready` | Both 200 on the live API |
| LQ-02 | Helmet/headers (`curl -sI`) | Security headers present; no `X-Powered-By` |
| LQ-03 | CSP smoke: live Vercel `/`, `/theme-init.js`, hashed asset; local nginx equivalents | Strict identical policy on every response, no inline scripts |
| LQ-04 | Duplicate-email register; unknown trip; invalid body | 409 / 404 / 400 per documented mapping |
| LQ-05 | Recovery: unknown email, wrong answers, complete answers → reset | Inline errors, no `/login` redirect (D6 enumeration accepted) |
| LQ-06 | Production throttling | Auth 5/min observable; global 100/min; space the checks to avoid self-lockout |
| LQ-07 | Masked 5xx shape | `requestId` present, no internals (use a genuinely failing case; do not fabricate one) |

### A.2 Live browser journey

| ID | Case | Expected |
|---|---|---|
| LQ-08 | Register → logout → login (case-insensitive email) → reload | Session persists; refresh rotation silent |
| LQ-09 | Trip → add member → all six event types → balances/ledger | Every entry reflected; sums reconcile; settle suggestion appears |
| LQ-10 | Archived demo trip with public credentials | Banner shown, zero write controls, direct API write → 409 |
| LQ-11 | Leave at non-zero balance; settle; leave at zero | Blocked with guidance; then succeeds |
| LQ-12 | Silent refresh past access-token expiry; logout | New pair issued; logout revokes; replay → 401 |
| LQ-13 | Cold start (after idle) | Slow-request notice appears ~8 s in; app recovers; copy is non-technical (WP1) |
| LQ-14 | Responsive + keyboard on live origin | 390/820/1440 clean; modal trap/Escape/restore |
| LQ-15 | axe on live login/trips/dashboard | 0 critical/serious |
| LQ-16 | Reduced-motion on the live origin | No animation |
| LQ-17 | Error states + Retry (local stack, backend stopped) | Error cards with working Retry; recorded as *local* evidence |

### A.3 Maintainer human checks (folded in per L-5)

| ID | Case | Expected |
|---|---|---|
| SR-01–05 | Real screen reader (VoiceOver or NVDA) on the live origin: dashboard/chart, dialogs, expenses rows, archived banner, settle cards | Per Phase 4 Appendix A expectations |
| VC-07/VC-09 | Real phone (ideally iOS Safari): touch targets, safe areas, keyboard overlay in modals | ≥44 px targets; insets respected |
| VC-08 | Real notched device, landscape | Modals scroll internally; nav/toast respect insets; confirm or fix N-07 |

---

## Appendix B — Demo trip seed spec (target state after seeding)

| Element | Value |
|---|---|
| Trip name | `Kandy Weekend — demo` (dated on `--recreate`) |
| Owner | Demo user (public credential, OWNER role) |
| Other members | 4 stand-in users (unpublished random passwords): mixed roles (ADMIN/MEMBER/VIEWER) |
| Currency | LKR |
| Events | Shared expense (multi-payer, EQUAL); shared expense (PERCENTAGE, ≥4 categories for the category chart); loan; repayment; refund (partial, within D5 cap); settlement; adjustment (admin) |
| End state | 2–3 members non-zero (owes/is owed both present, copper/teal both visible); a settle-up suggestion exists; trip `ARCHIVED` |
| Guarantees | Per-trip `SUM(Posting.amount) = 0`; every event ≥1 posting; refund ≤ source amount; all postings same-trip |
| Published | Email + password in README + DEMO.md, labelled non-production read-only |

---

## Appendix C — README screenshot shot list

Capture from the **live deployed app** (v1.1.0), logged-in as the demo user unless noted. Browser: Chromium, deviceToolbar at the listed widths, OS light/dark to force each theme, default zoom, reduced-motion off for capture only. Store as `docs/assets/screenshots/<name>.png` (WebP if size becomes an issue).

| Shot | View | Width | Theme |
|---|---|---|---|
| 1 | Login | 1440 | light |
| 2 | Trips list (demo + any real trips) | 1440 | dark |
| 3 | Dashboard with summary + chart | 1440 | light |
| 4 | Balances (owes/is owed visible) | 1440 | dark |
| 5 | Settle up with suggestion | 1440 | light |
| 6 | Ledger (event rows) | 1440 | dark |
| 7 | Dashboard mobile | 390 | light |
| 8 | Balances mobile | 390 | dark |
| 9 (Should) | GIF: add expense → balances update | 1440 | light |

Crop to the app viewport, no browser chrome; keep each ≤ ~300 kB. Prefer PNG for text sharpness.

---

## Appendix D — Effort summary

| WP | Hours | Tier |
|---|---|---|
| WP0 Baseline & hygiene | 2 | Must |
| WP1 Cold-start notice | 4 | Must |
| WP2 Demo seed + runbook | 5 | Must |
| WP3 Merge, deploy, live verification | 6 | Must |
| WP4 Public operations drill | 4 | Must |
| WP5 README & launch docs | 5 | Must |
| WP6 Release close-out | 2 | Must |
| GIF, incident card, extras | +2–3 | Should |
| **Total** | **≈ 28–31 h** | (~3–4 focused days) |

## Completion record (2026-12-18)

**Status: COMPLETED 2026-12-18.** WP0–WP6 executed. v1.1.0 was deployed through
the pipeline on 2026-12-17, tagged `v1.1.0` at `749e58a` (PR #47) and published
as a [GitHub release](https://github.com/Hirushikanth/Tally/releases/tag/v1.1.0);
sign-off is recorded in
[RELEASE_CHECKLIST.md](../../operations/RELEASE_CHECKLIST.md). Release bookkeeping
lives on `Dev`; `main` @ `749e58a` remains the tagged release commit. Deferred
items are listed below and in the checklist's "Exceptions / deferred at sign-off"
block — they are not recorded as passes.

### What shipped

- **WP0 — Baseline and hygiene:**
  [phase-5 manual-test artifacts](../testing/manual/phase-5/README.md) created;
  local gates green on Node v24.22.1 (`pnpm install --frozen-lockfile`,
  `pnpm lint`, backend 16 suites / 248 tests, frontend 54 files / 397 tests,
  coverage 94.2/89.89/97.16/96.61, build, bundle 549.54 KiB raw / 103.4 kB gzip,
  Playwright 128 passed / 16 skipped, migrate status 13 clean); local Docker
  Compose smoke green with identical strict CSP; WP0 release-checklist backlog
  recorded.
- **WP1 — Cold-start notice (L-2):** dismissible slow-request notice after 8 s
  in the frontend request interceptor + toast (`63b1bb9`), no warm-up
  automation, limitation documented in `DEPLOYMENT.md`; tests added and gates
  green, bundle stayed under the warn line.
- **WP2 — Demo seed (L-3):** idempotent seed script and integration tests
  (`71d07c8`), public [DEMO.md](../../operations/DEMO.md), additive `--recreate`
  reset; production seeded the archived read-only trip `Kandy Weekend — demo`
  (`cmxrunn0k0008czg8jkyxzxii`) with public non-production credentials.
- **WP3 — Merge, deploy, live verification:** release PR #37 (`ba149df`) deployed
  in run 50113489192; live LQ-01–06, LQ-08–12 and LQ-14–16 PASS with the scope
  notes in the [manual test report](../testing/manual/phase-5/MANUAL_TEST_REPORT.md).
  Sentry enabled (L-1): `tally-api` receiving live data with both releases
  tracked and 100% crash-free, `tally-spa` DSN configured (no events received);
  the boot-event wording was corrected because no boot event exists. Visual
  baselines were refreshed on the GitHub Linux runner (run 50124186318
  `update_snapshots: true` → human-signed `9a7165b`; confirming run 50125397398
  green). Screenshots captured from the live app; final deploy run 50134631637
  on `749e58a` (PR #47) and CI run 50134631660 green.
- **WP4 — Public operations drill:** production D1 role/grant check (Drill 1),
  PITR `production` Free-plan 6-hour history window (Drill 2), manual snapshot
  `weekly-2026-12-18` (Drill 3), restore drill branch
  `restore-drill-2026-12-18` (Drill 4: `migrate deploy` no-op, `migrate status`
  clean, read-only SQL smoke passed, grants matched D1; branch deleted) and
  cleanup (Drill 5); Neon backup docs corrected to Free-plan reality
  (`d52fad6`).
- **WP5 — README and launch documentation:** launch README rewrite (`693e80f`)
  with pitch, public demo credentials, static self-reported coverage badge
  (L-4: 94.2/89.89/97.16/96.61, sourced from WP0 evidence with as-of date),
  live screenshots, architecture diagram, trade-offs and lifecycle notes;
  `CHANGELOG.md` v1.1.0 entry (`eb71af8`); phase-5 docs index/status updates.
- **WP6 — Release close-out:** full `RELEASE_CHECKLIST.md` sign-off with
  per-item evidence and an explicit exceptions block; tag `v1.1.0` @ `749e58a`
  pushed and GitHub release published (2026-12-17); completion record and docs
  status sweep (2026-12-18).

### Launch defects found by our own verification and fixed

- **F-1 / Finding 1 — refund advisory-lock migration:** production demo seeding
  and live API refunds failed with `42501 permission denied for table
  BusinessEvent` under restricted `app_runtime` because the refund trigger's
  `SELECT ... FOR UPDATE` row lock required UPDATE privilege revoked by D1.
  Fixed in `e09b6fe` (migration `20261218000000_refund_trigger_advisory_lock`
  replaces the row lock with a transaction-scoped advisory lock) plus
  `backend/tests/restricted-role-refund.integration-spec.ts`; deployed via PR
  #39 (`ebffdc7`, deploy run 50121334056); live refund proof 201/201/400 with
  over-cap 400. The D5 amendment is already recorded in
  [`DECISIONS.md`](../../DECISIONS.md) (D5 decision item 3 and Consequences).
- **F-2 / Finding 2 — Vercel SPA fallback:** deep links/hard reloads on client
  routes returned Vercel `404 NOT_FOUND` because `frontend/vercel.json` lacked
  an SPA fallback rewrite. Fixed in `48d5405` (catch-all `/(.*)` → `/index.html`
  after `/api/:path*`); deployed via PR #47 (`749e58a`, deploy run 50134631637);
  curl routes return 200 SPA HTML and Edge deep-link reloads complete in place
  (screenshot `deeplink-reload-archived-demo-2026-12-17.png`); LQ-08 PASS.

See [FIX_PLAN.md](../testing/manual/phase-5/FIX_PLAN.md) for both findings.

### Evidence

- Phase 5 records: [README](../testing/manual/phase-5/README.md),
  [MANUAL_TEST_REPORT.md](../testing/manual/phase-5/MANUAL_TEST_REPORT.md),
  [FIX_PLAN.md](../testing/manual/phase-5/FIX_PLAN.md).
- Release: [RELEASE_CHECKLIST.md](../../operations/RELEASE_CHECKLIST.md), tag
  `v1.1.0` @ `749e58a`, GitHub release
  https://github.com/Hirushikanth/Tally/releases/tag/v1.1.0; deploy runs
  50113489192 (release), 50121334056 (refund hotfix), 50134631637 (final
  assembly); CI run 50134631660 green on `749e58a`.
- Live verification: LQ-01..06 / LQ-08..12 / LQ-14..16 PASS (LQ-08 re-verified
  after final deploy), Sentry dashboard live-data check (2026-12-17), WP4 ops
  drills (2026-12-18), WP0 baseline local gates and Docker Compose smoke.

### Deferred / not performed

- **Maintainer human checks (L-5) — DEFERRED:** owner **maintainer**; complete
  before v1.1.1 planning begins. SR-01–SR-05 real screen reader, VC-07/VC-09
  real phone/iOS Safari, VC-08/N-07 real notched landscape/844×390
  confirmation. Automated/emulated live checks passed (LQ-14/15/16), but these
  human/device checks are not ticked as passes; optional VC-12 Windows
  forced-colors was not run.
- **Live manual pendings:** LQ-07 masked 5xx shape (genuine 5xx case not
  triggered/fabricated), LQ-13 cold-start notice (not triggered naturally in
  live passes; chain completed ~6.4 s < 8 s threshold), LQ-17 local-only
  backend-stopped error states (not run).
- **Accepted advisory exceptions:** `zod` (GHSA-mrhx-c7xc-m3w5),
  `deepmerge-ts` (GHSA-ggr8-5vv4-36mx) and `effect` (GHSA-7589-6fvf-x4pw) —
  non-runtime-reachable, deferred follow-ups recorded in
  [FIX_PLAN.md](../testing/manual/phase-5/FIX_PLAN.md).
- **Post-release backlog (non-blocking):** Phase 4 Tier 2 visual/axe expansion
  (`ExpensesPage` aria-label check if added), README GIF (Should), cold-start
  threshold feedback from real users, and earlier phase minor observations.

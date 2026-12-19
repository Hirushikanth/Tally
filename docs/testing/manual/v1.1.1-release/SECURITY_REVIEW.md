# v1.1.1 Security Review — Evidence Register

> **Repo path:** `docs/testing/manual/v1.1.1-release/SECURITY_REVIEW.md`
> **Status:** WP1 audit complete and WP2 remediation applied — 2026-12-18.
> Raw audit inputs: [`wp1-lane-a-raw-audit.md`](wp1-lane-a-raw-audit.md)
> (SEC-01/03/08/10/11/14/17/18 + route/DTO/SQL inventories) and
> [`wp1-lane-b-raw-audit.md`](wp1-lane-b-raw-audit.md)
> (SEC-02/04/05/06/07/09/12/13/15/16 + browser/supply-chain inventories).
> Dispositions are decided in this register only.
> **Baseline:** v1.1.0, tag `v1.1.0` @ `749e58a`; work on branch `feat/v1.1.1`.
> **Live/provider evidence:** rows marked "WP6" require the post-deploy live
> checks or maintainer provider-console checks during release close-out; they
> are listed honestly, not ticked.

## Dispositions (allowed values)

| Disposition | Meaning |
|---|---|
| **Verified** | A control or non-applicability claim is supported by code/test evidence; external claims also need provider/live evidence where relevant. |
| **Issue** | A reproducible gap exists; link its remediation and regression test. |
| **Accepted** | The behavior is an existing documented trade-off or the maintainer explicitly accepts a residual risk. This is not a fix. |
| **N/A** | The attacked surface does not exist; cite the route/source inventory proving absence and list requirements if it is introduced later. |
| **Deferred** | A bounded check/fix remains undone with owner and reason. Deferred Critical/High issues block release; other deferrals require maintainer approval. |

Severity gates: **Critical/High** stop the release; **Medium** fix in WP2 or
explicit maintainer acceptance; **Low/Cosmetic** fix when bounded or record an
explicit deferral.

## Register

| ID | Concern | Disposition | Severity | Key evidence (code + automated) | Live/provider (WP6) | Remediation & follow-ups | Owner | Date |
|---|---|---|---|---|---|---|---|---|
| SEC-01 | SQL injection | **Verified** | — | Zero runtime raw SQL in v1.1.0 (all 37 `$queryRaw`/`$executeRaw` matches are test-only; migrations are static trusted SQL, no dynamic `EXECUTE`) — lane-a inventory. v1.1.1 introduces exactly ONE runtime raw query: the in-transaction `SELECT status FROM "Trip" WHERE id = ${tripId} FOR UPDATE` in `backend/src/events/events.repository.ts`, written as a parameterized `Prisma.sql` tagged template with no user-controlled SQL text; audited and regression-locked by `backend/tests/archive-race.integration-spec.ts`. | — | Follow-up (Low, deferred): a literal SQL-metacharacter storage round-trip test; not required for the disposition. | WP1 A / maintainer | 2026-12-18 |
| SEC-02 | XSS | **Verified** | — | Zero `dangerouslySetInnerHTML`/`innerHTML`/`insertAdjacentHTML` sinks in `frontend/src` (lane-b inventory, re-verified by grep); React text-escaping covers notes/category/names; strict CSP identical across `vercel.json` + nginx (all three SPA locations) with parity locked by `frontend/src/lib/csp.test.ts`; hostile-text rendering regression test added (inert literal text, no script/`onerror` elements). | Live CSP/header spot check on deployed SPA | — | WP1 B | 2026-12-18 |
| SEC-03 | CSRF | **N/A** (classic CSRF) | — | Bearer-only header auth (`frontend/src/api/client.ts`); no cookies are set or sent (`withCredentials` absent; auth is controller-level JWT); `enableCors` uses a strict origin allowlist without `credentials: true` — lane-a + lane-b halves agree. Classic CSRF requires an ambient cookie credential the design never creates. | — | If cookie auth is ever introduced, CSRF tokens become mandatory. | WP1 A+B | 2026-12-18 |
| SEC-04 | SSRF | **N/A** | — | No server-side outbound fetch of user-controlled URLs anywhere in `backend/src`; the only outbound path is the operator-configured Sentry DSN — lane-b inventory. | — | Any future webhook/integration must validate destinations against an allowlist. | WP1 B | 2026-12-18 |
| SEC-05 | CORS | **Verified** | — | `CORS_ORIGINS` parsed into an exact-match array allowlist, fail-closed, no origin reflection for disallowed origins, no credential reflection — now proven by `backend/tests/bootstrap-config.spec.ts` (allowed + disallowed + preflight) executing the real `configureApp` wiring from `main.ts`. | Live allowed/disallowed origin check on deployed API | — | WP1 B / WP2 F | 2026-12-18 |
| SEC-06 | RCE | **Issue → FIXED** | Medium (deploy supply chain) | No `eval`/`exec`/`child_process` in app code; `pnpm.onlyBuiltDependencies` limits install scripts. Confirmed gap: `deploy.yml` executed unpinned `npx vercel@latest` with `VERCEL_TOKEN`. Fixed: pinned to `vercel@69.4.0` (the exact CLI version of the last successful production deploy, recovered from run 50134631637) with a deliberate-bump comment. | Watch the WP6 deploy run use the pinned CLI | Follow-up (Low, deferred): Dockerfile base-image digest pinning — toolchain modernization is out of scope this release. | WP1 B / WP2 G | 2026-12-18 |
| SEC-07 | Prompt injection | **N/A** (runtime) | — | No runtime LLM/AI SDK or endpoint exists (verified by grep). Automation governance (untrusted issue/PR/doc text handling, confirmation gates) is now durably documented in `SECURITY.md` §"Agent and automation access" and `CONTRIBUTING.md` instead of only in archived plans. | — | Any future runtime AI feature requires its own threat review before shipping. | WP1 B / WP2 G | 2026-12-18 |
| SEC-08 | Session hijacking | **Accepted** (existing trade-off, hardening added) | — | Refresh rotation, family/reuse revocation, replay grace, logout revocation, password-change/reset session revocation all proven by existing auth suites (lane-a evidence table); HS256 now pinned on sign and verify, the `7d` access-token fallback aligned to the validated `15m`, and negative-token coverage added (`backend/tests/token-hardening.e2e-spec.ts`, 7 tests). Residual (accepted, documented in `SECURITY.md`): bearer tokens live in `localStorage`; an access token remains valid until expiry after logout/reset; strict CSP bounds the exfil blast radius. | Live refresh/logout replay check | pino redaction covers password fields only — refresh/reset token and security-answer redaction is a Low follow-up (owner: maintainer, next release). | WP1 A / maintainer | 2026-12-18 |
| SEC-09 | Exposed secrets | **Verified** | — | Tracked-file + full-git-history scan found only placeholders, documented-public values (demo account, Sentry DSN semantics, `VITE_*`) and local dev values; no `.env` was ever tracked; no source maps or build output in the repo; CI artifacts contain no secrets. | **Closed 2026-12-19** — secret scanning + push protection enabled, 0 open alerts; `secret_scanning_non_provider_patterns` and `secret_scanning_validity_checks` disabled (optional toggles; Low residual) — see [Provider-console checks](#provider-console-checks-executed-2026-12-19-read-only-via-gh). | Follow-up (Low, deferred): automated secret-scanning in CI/provider settings. | WP1 B | 2026-12-18 |
| SEC-10 | Unauthenticated endpoints | **Verified** | — | 32-route inventory: public surface is exactly `/`, `/health*`, and the public auth methods; every business controller is class-guarded by `JwtAuthGuard`; the real global `ValidationPipe`/Helmet/body-limit wiring is now executed by `backend/tests/bootstrap-config.spec.ts`. | Live unauthenticated `401` spot checks | Follow-up (Low, deferred): a global-auth-guard drift test for future controllers. | WP1 A / WP2 F | 2026-12-18 |
| SEC-11 | Mass assignment | **Verified** | — | No DTO-to-Prisma spreads anywhere; services map fields explicitly; `role` is enum-validated with OWNER assignment rejected (`Cannot assign OWNER role via member invitation`); `createdById` derives from the JWT, never the body; unknown nested properties are rejected (probed by `input-bounds.e2e-spec.ts`). | — | — | WP1 A / WP2 E | 2026-12-18 |
| SEC-12 | Unverified webhooks | **N/A** | — | No webhook handler, route, or signature code exists — route + source inventory. | — | If introduced: signature verification, replay protection, raw-body capture, and constant-time comparison are mandatory. | WP1 B | 2026-12-18 |
| SEC-13 | Public storage buckets | **N/A** (app-owned) | — | No object storage SDK, bucket, or upload path exists; `Attachment` model is dormant (0 rows, unreachable). | **Partial 2026-12-19** — no app-owned buckets or object-storage SDK; GitHub Actions artifacts (6, none expired) have publicly listable metadata but auth-gated download (unauthenticated zip → 401). Vercel/Neon/Sentry console visibility was not inspected in this pass — still a maintainer console check. | If uploads are introduced: private storage, signed URLs, type/size limits. | WP1 B / maintainer | 2026-12-18 |
| SEC-14 | Input validation | **Issue → FIXED** | Low | Confirmed gaps: unbounded money integers could surface as unmapped Prisma 500s; missing string/array/pagination caps; nested-split extras unprobed. Fixed across `auth.dto.ts`, `members.dto.ts`, `trips.dto.ts`, `events.dto.ts`, `pagination.dto.ts` (INT32 bounds on all money fields incl. the derived adjustment total, `@MaxLength` mirroring frontend limits, `@ArrayMaxSize(50)`, `page @Max(1000000)`), locked by 23 regression tests in `backend/tests/input-bounds.e2e-spec.ts` (400s for oversized values, boundary acceptance, never-500 for malformed IDs). Documented `pageSize` cap-at-200 behavior deliberately preserved and regression-locked. | — | — | WP1 A / WP2 E | 2026-12-18 |
| SEC-15 | File upload validation | **N/A** | — | No multipart/upload handler exists (route + source inventory; `Attachment` unreachable). | — | If introduced: type/size/auth limits and private storage. | WP1 B | 2026-12-18 |
| SEC-16 | Excessive AI-agent permissions | **Issue → FIXED** | Medium (deploy controls) | Confirmed gaps: Render `autoDeploy: true` could race ahead of migrate-first; the deploy secrets gate omitted the Vercel secrets; the Vercel CLI was unpinned; durable agent rules lived only in archived plans. Fixed: `render.yaml autoDeploy: false` (single migrate-first pipeline), fail-fast on all seven deploy secrets, `vercel@69.4.0` pinned, and durable rules consolidated into `SECURITY.md` + `CONTRIBUTING.md` (confirmation gates for commit/push/merge/tag/deploy/migrations, signed unattributed commits, merge-gated CI, no destructive production testing, append-only journal protection). | **Open gap 2026-12-19** — `main` is **not** branch-protected (API 404 "Branch not protected"); GitHub Environments `Preview` and `Production` exist with **no protection rules** and no deployment branch policy; `.github/workflows/deploy.yml` has **no `environment:` key**, so an Environment approval rule would not gate the deploy job until the workflow references it (its header comment "main is protected" is currently inaccurate). Secret-scanning results: see SEC-09. | A GitHub Environment approval rule for production deploys (plus branch protection and wiring `environment: production` into the deploy job) remains a maintainer-side action to enforce, never replace, explicit confirmation. | WP1 B / WP2 G / maintainer | 2026-12-18 |
| SEC-17 | Privilege escalation | **Issue → FIXED** | Medium | Confirmed: the archive-vs-write TOCTOU — `assertTripWritable` ran pre-transaction with no in-transaction re-check, so a concurrent write could commit on an archived trip (D4 violation). Fixed in `events.repository.ts`: every event-write transaction now takes `SELECT … FOR UPDATE` on the trip row and rejects ARCHIVED inside the transaction, so archive and write fully serialize. Locked by `backend/tests/archive-race.integration-spec.ts` (repository-level rejection with zero rows written + DB-level lock semantics). Role boundaries, OWNER rejection, rejoin role assignment, and the uniform denied-read matrix (V111-05, `backend/tests/denied-reads.e2e-spec.ts`) verified. | Live denied-read 404 / archived-write 409 / role 403 spot checks | Residual (Low, explicitly deferred, owner: maintainer): `members.service` add/leave carry the same theoretical pre-transaction race with non-financial impact and a far smaller window. | WP1 A / WP2 (this repo) | 2026-12-18 |
| SEC-18 | Authentication bypass | **Verified** | — | JWT verification, recovery complete-answer flow, atomic reset consumption, session revocation on password change/reset, refresh family/reuse handling, and direct-endpoint access are covered by existing suites (lane-a evidence table); HS256 algorithm pinning added (sign + verify) with negative-token proofs (malformed, wrong-secret, alg:none, tampered, expired — 7/7). | Live auth/recovery spot checks | — | WP1 A / WP2 F | 2026-12-18 |

**Register result: no Critical or High issue. Two Medium issues (SEC-06,
SEC-16) and one Medium finding under SEC-17 — all fixed in WP2 with regression
tests. One Low issue (SEC-14) fixed. Remaining follow-ups are explicit,
Low, owner-assigned, and non-blocking.**

## WP6 live-evidence closure (2026-12-18)

The register's "Live/provider" cells were discharged by the deployed-stack
verification after the production deploy (PR #52, deploy run 50277040084,
CI-on-main 50277039954, all green) — details in
[MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) C.3:

| Row | Live cell status |
|---|---|
| SEC-02 | **Closed** — live SPA CSP/nosniff/Referrer-Policy/HSTS verified on `tally-spa.vercel.app` |
| SEC-05 | **Closed** — allowed origin echoed from the allowlist; disallowed origin fail-closed (no ACAO), preflight included |
| SEC-06 | **Closed** — deploy run logs show the pinned CLI (`Vercel CLI 69.4.0`) |
| SEC-08 | **Closed** — live refresh rotation, old-token/logout/reset replay all `401`; access-token-valid-until-expiry remains the documented accepted residual |
| SEC-10 | **Closed** — live unauthenticated `401` spot checks incl. trip-scoped routes |
| SEC-17 | **Closed** — live uniform `404` across all 9 read routes (non-member + unknown), VIEWER `403`, archived-write `409` |
| SEC-18 | **Closed** — live wrong-answer `401`, complete-answer recovery, single-use reset token, post-reset session revocation |
| SEC-09 / SEC-13 / SEC-16 | **Executed read-only 2026-12-19** — SEC-09 closed (scanning + push protection enabled, 0 alerts; optional toggles disabled); SEC-13 app-owned surface verified (no buckets; GitHub artifact downloads auth-gated) with Vercel/Neon/Sentry consoles not inspected; **SEC-16 open gap** (no branch protection on `main`; `Production` Environment unprotected and not referenced by `deploy.yml`) — see [Provider-console checks](#provider-console-checks-executed-2026-12-19-read-only-via-gh) |

## Provider-console checks executed (2026-12-19, read-only via `gh`)

Read-only provider metadata checks against `Hirushikanth/Tally` (public
repository) during C.4. No settings were changed by this pass.

| Row | Check | Observed | Outcome |
|---|---|---|---|
| SEC-09 | GitHub secret scanning / push protection toggles and open alerts | `secret_scanning=enabled`; `secret_scanning_push_protection=enabled`; open secret-scanning alerts `0`; `secret_scanning_non_provider_patterns=disabled`; `secret_scanning_validity_checks=disabled` | **Verified / closed for the required baseline** — scanning and push protection are on with zero open alerts. The two optional advanced toggles remain disabled (Low residual; maintainer may enable them in repository settings). |
| SEC-13 | Provider artifact/bucket visibility (external stores) | No app-owned object storage, bucket SDK, or upload route (WP1 B). GitHub Actions artifacts: **6 total**, none expired (3× `playwright-report`, 2× `visual-snapshots-linux`, 1× `playwright-test-results`). Artifact **metadata list** is public for a public repo (unauthenticated list → 200); artifact **download requires authentication** (unauthenticated `/actions/artifacts/:id/zip` → `401`). | **App-owned storage surface verified N/A + GitHub artifacts auth-gated.** Vercel / Neon / Sentry console visibility and storage/billing settings were **not** inspected in this pass (no CLI/session available) and remain a maintainer console check — not claimed as verified. |
| SEC-16 | Branch protection on `main`, protected production Environment, deploy gating | `GET /repos/Hirushikanth/Tally/branches/main/protection` → `404` "Branch not protected". GitHub Environments `Preview` and `Production` exist but both have `protection_rules: []` and `deployment_branch_policy: null`. `.github/workflows/deploy.yml` contains no `environment:` key, so Environment approval rules would not gate the deploy job until it is added. | **Open provider-side gap (owner: maintainer).** Repo-side deploy hardening (Render `autoDeploy: false`, 7-secret fail-fast gate, pinned `vercel@69.4.0`) remains fixed and live-verified (SEC-06); branch protection and production Environment approval gating are **not in place**. Not a pass — the release-checklist provider row stays open. |

## Maintainer decisions recorded at WP0 (2026-12-18)

1. **SR-01–SR-05, VC-07/VC-09, VC-08/N-07 are DEFERRED by maintainer
   decision** (owner: maintainer): re-run against the deployed v1.1.1 stack
   after the UI changes land, before release close-out; never ticked as passes
   in between.
2. **LQ-07/LQ-13/LQ-17 closed via controlled local/emulated tests**
   (2026-12-18) — see MANUAL_TEST_REPORT C.1 for evidence and labels;
   LQ-13's auth-page gap was found and fixed in the process (FIX_PLAN OBS-02).
3. Local gates run on Node v24.22.1; the deliberate `ci.yml` dispatch provides
   the Node 24 CI evidence for the release commit.

## Advisory exceptions re-checked (not copied forward)

`pnpm audit --prod` re-run at WP0 and reconciled by GHSA ID and path —
exactly the same three advisories as the v1.1.0 sign-off, no new or newly
reachable advisory:

| Advisory | Package (prod path) | v1.1.1 re-check |
|---|---|---|
| GHSA-mrhx-c7xc-m3w5 | `zod` (`backend>zod`) | Still present; rationale unchanged (fix requires zod v4 major; backend zod validates trusted startup config; frontend zod is client-side form validation) |
| GHSA-ggr8-5vv4-36mx | `deepmerge-ts` (`backend>prisma>@prisma/config>deepmerge-ts`) | Still present; exact-pinned by Prisma; `@prisma/config` is CLI/config-time only, never loaded by the running server |
| GHSA-7589-6fvf-x4pw | `effect` (`backend>prisma>@prisma/config>effect`) | Still present; exact-pinned by Prisma; CLI/config-time only |

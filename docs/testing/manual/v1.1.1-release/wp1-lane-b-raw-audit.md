# WP1 Lane B — raw audit input (agent-assisted evidence collection)

> **Date:** 2026-12-18
> **Scope:** v1.1.1 security review, WP1 Lane B — SEC-02, SEC-04, SEC-05, SEC-06,
> SEC-07 (automation surfaces only), SEC-09, SEC-12, SEC-13, SEC-15, SEC-16, plus
> the browser halves of SEC-03 and SEC-08.
> **Baseline:** branch `feat/v1.1.1` @ `e84f621` (clean tree), release baseline
> `v1.1.0` @ `749e58a`.
> **Method / constraints:** static read-only inspection of tracked files, local
> ignored build artifacts, dependency metadata/lockfile, and git history diffs.
> No test suite, build, install, or deploy was run; no production URLs or
> provider dashboards were contacted. No secret value is reproduced in this
> document; values found in git (all placeholders/test values/local-only or
> documented public demo credentials) are referenced by path/line only.
> **Disposition meanings:** per `docs/planning/V1.1.1_PLAN.md` §2 —
> Verified / Issue / Accepted / N/A / Deferred.

---

## 1. DOM sink / escaping inventory (SEC-02)

### 1.1 Frontend sink search

Searched `frontend/src`, `frontend/index.html`, and `frontend/public` for:
`dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`,
`document.write`, `eval(`, `new Function`, string `setTimeout`, `window.open`,
`location.href/assign/replace`, `javascript:`, `srcdoc`, `postMessage`,
`document.createElement`.

Results:
- **Zero `dangerouslySetInnerHTML` / `innerHTML` / `insertAdjacentHTML` /
  `outerHTML` / `document.write` / `eval` / `new Function` in application
  source.** The only `new Function` is test-only in
  `frontend/src/lib/branding.test.ts:36` (executes the checked-in
  `theme-init.js` against a mock DOM).
- No `window.open`, no `javascript:` URLs, no `srcdoc`, no `postMessage`
  handlers, no dynamic `document.createElement` in app code (only
  `theme-init.js:10` creates a fixed `<meta>` element).
- `window.location` is assigned only once, to the hardcoded path `/login`:
  `frontend/src/api/client.ts:123`. `window.location.reload()` in
  `frontend/src/components/common/ErrorBoundary.tsx:37`. No open-redirect /
  user-controlled URL target exists.
- `document.createElement` elsewhere is only in tests (e.g.,
  `frontend/src/components/layout/Sidebar.test.tsx:242`,
  `frontend/src/components/common/Modal.test.tsx:8`).
- Navigation is client-side to fixed or server-id paths:
  `frontend/src/components/layout/Sidebar.tsx:73,78,85`,
  `frontend/src/pages/auth/RegisterPage.tsx:88`,
  `frontend/src/pages/auth/LoginPage.tsx:46`,
  `frontend/src/pages/trips/TripsListPage.tsx:58`,
  `frontend/src/pages/trips/modals/LeaveTripModal.tsx:58`; query-string use is
  limited to member selection in
  `frontend/src/pages/trips/LedgerPage.tsx:27,35,112`.
- **Dynamic style values** are constrained: `categoryColor()` switches on
  normalized labels and returns fixed `var(--cat-*)` tokens
  (`frontend/src/lib/categories.ts:30-45`); other inline styles are computed
  delays from array indices (`BalancesPage.tsx:154`, `SettleUpPage.tsx:216`,
  `LedgerPage.tsx:266`, `TripsListPage.tsx:238`) or token CSS variables
  (`EventDetailsModal.tsx:58`, `TripDashboardPage.tsx:296,527`,
  `ExpensesPage.tsx:292`, `LedgerPage.tsx:270`). No user string is placed into
  a URL/CSS property.

### 1.2 React escaping of user-controlled text

Notes, category, and names are rendered as JSX text children (React escapes
them; no HTML sink):
- Notes/category/creator in expense/detail views:
  `frontend/src/components/events/EventDetailsModal.tsx:62-72,238-256,279-283`
  and `frontend/src/pages/trips/ExpensesPage.tsx:262-292`,
  `frontend/src/pages/trips/LedgerPage.tsx:257-270`,
  `frontend/src/pages/trips/TripDashboardPage.tsx:515-560`.
- Trip names rendered as text: `TripDashboardPage.tsx:204`,
  `ExpensesPage.tsx:99`, `SettleUpPage.tsx:138,188`, `LedgerPage.tsx:123`.
- Member/user names rendered as text or via `Avatar` (initial-derived
  `data-initials`, `title={name}`; no HTML):
  `frontend/src/components/common/Avatar.tsx:9-17`,
  `Sidebar.tsx:104,173-175,320-322`, `LedgerPage.tsx:140-145,221`,
  `AddExpenseModal.tsx:347-352,433-434,452`, `AdjustBalancesModal.tsx:133`.
- `EventDetailsModal.tsx:210-330` reads JSON `metadata` and renders selected
  numeric/member fields as text through the same JSX path; no raw HTML.
- `normalizeCategoryLabel` preserves an unknown user-entered category as a
  plain display string (`frontend/src/lib/categories.ts:22-28`), still rendered
  as JSX text.

**Gap:** no automated hostile-text rendering test exists. Grep of
`frontend/src/**/*.test.ts(x)` for `<script`, `onerror`, `xss`, `javascript:`,
`dangerously` found only CSP assertions in `frontend/src/lib/csp.test.ts`.
React's default escaping is relied on without a regression fixture (recommended
small WP2 test per `V1.1.1_PLAN.md` WP1 Lane B §1).

### 1.3 Entry point and external theme bootstrap

- Entry point: `frontend/src/main.tsx:15-22` conditionally initializes Sentry
  with build-time `import.meta.env.VITE_SENTRY_DSN`; `main.tsx:34` calls
  `initTheme()`; `main.tsx:36-44` mounts React under `BrowserRouter`. No user
  input in boot path.
- `frontend/index.html:11-12` loads only the same-origin external script
  `<script src="/theme-init.js"></script>` before the module entry at line 16.
- `frontend/public/theme-init.js:1-30` is an IIFE that:
  - reads `localStorage` key `tally-theme` (`:17`), accepts only exact
    `'light'`/`'dark'` values, otherwise falls back to `matchMedia` or
    `'light'` (`:19-25`);
  - sets `dataset.theme` and `style.colorScheme` (`:6-7`), sets a fixed
    `<meta name="theme-color">` content from a two-entry constant map (`:4,14`);
  - never evaluates markup/HTML and catches storage errors (`:16,27-29`).
- **CSP interaction:** `script-src 'self'` allows the same-origin
  `/theme-init.js` (`frontend/vercel.json:9`;
  `frontend/nginx/default.conf.template:27,35,55`). The script uses
  `element.style.colorScheme`, permitted by the deliberately split
  `style-src 'self'; style-src-attr 'unsafe-inline'` policy
  (`SECURITY.md:146-152`). No inline script exists in `index.html`.
- Test evidence: `frontend/src/lib/csp.test.ts:136-152` asserts every script
  tag has `src=`, `/theme-init.js` is present and ordered before
  `/src/main.tsx`, and the policy allows `'unsafe-inline'` only for
  `style-src-attr`; `frontend/src/lib/branding.test.ts:12-42,65+` executes the
  theme script against a mock DOM to assert the theme-color matrix.

### 1.4 CSP parity vs real headers

- Real Vercel header: `frontend/vercel.json:4-12` defines one
  `Content-Security-Policy` for `/(.*)`:
  `default-src 'self'; script-src 'self'; style-src 'self';
  style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self';
  connect-src 'self' <four Sentry ingest wildcards>; object-src 'none';
  frame-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`.
- Real nginx headers: the identical policy is repeated in all three SPA-serving
  locations — `/assets/` (`nginx/default.conf.template:27`), static files
  (`:35`), and SPA fallback `/` (`:55`) — because location-level `add_header`
  drops inherited headers (comment at `:2-6`). `/api/` (`:39-49`) proxies to
  the NestJS API, which sets its own Helmet headers.
- `frontend/src/lib/csp.test.ts:82-103` asserts exactly one Vercel CSP, three
  nginx CSP values all equal to it, the exact directive map
  (`csp.test.ts:57-79`), and the absence of `'unsafe-inline'` in `script-src`
  and `'unsafe-eval'`. `:105-134` asserts each nginx location repeats the CSP
  alongside its Cache-Control.
- Test scope gap: this is static parity coverage only; live header smoke
  (`SECURITY.md:181-189`, `DEPLOYMENT.md:233-241`) is manual. Only CSP is set
  on the SPA: neither `vercel.json` nor nginx adds `X-Content-Type-Options`,
  `Referrer-Policy`, or `Permissions-Policy` (Helmet applies to the API only,
  `backend/src/main.ts:43`). Low/cosmetic parity lead (WP2 candidate "SPA
  security-header parity").

---

## 2. Auth model / CSRF rationale, token storage, CORS (SEC-03, SEC-08, SEC-05)

### 2.1 Auth transport and token storage (browser half)

- **Bearer-only:** backend JWT extraction is strictly the Authorization header:
  `backend/src/auth/jwt.strategy.ts:20`
  (`ExtractJwt.fromAuthHeaderAsBearerToken()`). No cookie parser middleware,
  no `Set-Cookie`, no `document.cookie`, no `withCredentials` anywhere in
  `backend/src` or `frontend/src` (grep for
  `cookie|withCredentials|credentials:|document.cookie` returned only the pino
  redaction path `backend/src/app.module.ts:38` and test options named
  `options`).
- Frontend axios instance sets only `Content-Type` and base URL, not
  credentials: `frontend/src/api/client.ts:7-12`. Request interceptor attaches
  `Authorization: Bearer <token>` from Zustand state (`client.ts:60-68`);
  refresh calls pass the refresh token in the request body
  (`client.ts:79-86`, `backend/src/auth/auth.controller.ts:96-108`).
- **Token locations:** Zustand persisted store `tally-auth` partializes
  `user`, `token` (access), `refreshToken`, `isAuthenticated` into
  `localStorage`: `frontend/src/store/auth.store.ts:61-69`. Logout clears the
  store fields (`auth.store.ts:48-55`), and Zustand persist rewrites the stored
  state. Tests: `frontend/src/store/auth.store.test.ts:16-77` (asserts tokens
  persisted in `localStorage` and rehydrated on reload; `:53-60,62-77`).
  Refresh/401 behavior covered by `frontend/src/api/client.test.ts:113-170`.
- **Why classic CSRF is not applicable:** there is no ambient browser
  credential. A cross-site HTML form or image cannot attach the
  `Authorization: Bearer` header; the access/refresh tokens are only readable
  by same-origin JavaScript from `localStorage` (not sent automatically by the
  browser). State-changing endpoints require the bearer header (guards listed
  in controllers; e.g., `auth.controller.ts:68-108`), and `/auth/refresh` and
  `/auth/logout` take the refresh token from the JSON body, which a simple
  cross-site form cannot send as `application/json` without a CORS preflight
  that the allowlist denies. Therefore there is no classic CSRF surface to
  mitigate with tokens/SameSite; the real residual risk is token theft via
  script execution, below.
- **Residual token-theft blast radius (SEC-08 browser half):**
  - Tokens (including the long-lived refresh token) are readable by any
    JavaScript running in the SPA origin (`SECURITY.md:172-179`,
    `README.md:158-164`), accepted trade-off.
  - CSP blocks inline scripts and eval (`frontend/vercel.json:9`) and restricts
    script origins to `'self'`, which narrows injection paths, but does **not**
    prevent exfiltration if same-origin script execution is achieved (XSS bug
    or compromised same-origin dependency). `connect-src` allows all four
    Sentry ingest wildcard hosts (so an attacker-controlled Sentry project
    ingest URL is an allowed `fetch` target), and CSP has no `navigate-to`;
    `window.location` navigation to an attacker URL carrying tokens is not
    blocked by this policy. `style-src-attr 'unsafe-inline'` permits style
    attributes but not script.
  - Access-token default lifetime 15m / refresh 30d (`backend/src/config/env.validation.ts:15-16`;
    `backend/src/auth/auth.service.ts` rotation/reuse per `SECURITY.md:81-95`).
    Server-side refresh rotation/replay grace is Lane A scope; browser tests
    exercise single-flight refresh and logout (`frontend/src/api/client.test.ts`,
    `frontend/src/store/auth.store.test.ts`).
  - Sentry config has no explicit `beforeSend`/scrub hook on either side
    (`backend/src/main.ts:22-29`, `frontend/src/main.tsx:15-22`); backend
    capture sends exception + `{path, requestId}` only
    (`backend/src/common/filters/all-exceptions.filter.ts:127-135`), frontend
    capture sends `componentStack` (`ErrorBoundary.tsx:28-33`). Pino redacts
    `req.headers.authorization`, `req.headers.cookie`, `req.body.password`
    (`backend/src/app.module.ts:35-41`); it does not list `refreshToken`,
    `newPassword`, or security answers (body is not logged by default, so this
    is defense-in-depth only; Lane A owns log-redaction disposition). Explicit
    Sentry PII scrubbing remains a WP2 triage lead.

### 2.2 CORS validation and behavior (SEC-05)

- Config parsing: `backend/src/config/env.validation.ts:32` defines
  `CORS_ORIGINS` as an optional string defaulting to
  `http://localhost:5173` (no URL/format validation; see drift below).
- Bootstrap: `backend/src/main.ts:46-51` splits `CORS_ORIGINS` on `,`, trims,
  drops empty entries, and calls `app.enableCors({ origin: corsOrigins })`.
  Only `origin` is passed; no `credentials`, methods, or origin reflection
  callback are configured. `FRONTEND_URL` is validated
  (`env.validation.ts:33`) but unused at runtime.
- Dependency behavior (installed `cors@2.8.6`,
  `node_modules/.pnpm/cors@2.8.6/node_modules/cors/lib/index.js`):
  - For an array `origin`, `isOriginAllowed` requires exact string equality
    against an entry (`:19-33,58`); allowed request origins are reflected and
    disallowed origins receive no `Access-Control-Allow-Origin` header
    (`:55-64,41-52`). Because the option is an array, a literal `*` entry is
    compared as a string, not treated as wildcard.
  - `credentials` defaults to false; `Access-Control-Allow-Credentials: true`
    is only emitted when `options.credentials === true` (`:85-90`), which this
    app never sets. Missing/empty `CORS_ORIGINS` yields `[]`, which denies all
    origins (fail-closed); defaults to localhost only.
- **Automated test evidence:** none for CORS behavior. Grep of
  `backend/tests` and `backend/test` for `enableCors`, `Access-Control`,
  `OPTIONS`, `credentials` found no bootstrap/CORS test; the only assertion is
  the env default `CORS_ORIGINS` in
  `backend/tests/env-validation.spec.ts:33`. Existing e2e suites build Nest
  apps manually with `ValidationPipe` only (e.g.,
  `backend/tests/trips-members.integration-spec.ts:58`,
  `events.e2e-spec.ts:65`, `throttling.e2e-spec.ts:30`,
  `read-path-and-journey.e2e-spec.ts:46`) and do not execute `main.ts`, so
  Helmet/CORS/body-limit/trust-proxy wiring is not proven by tests.
- **Gap:** add a bootstrap-level CORS test (allowed origin reflected, disallowed
  origin gets no ACAO, no `Access-Control-Allow-Credentials`). No confirmed
  misconfiguration defect was found in code; `CORS_ORIGINS` format is
  unvalidated (operator error could silently deny all origins).

---

## 3. SSRF / outbound requests, webhooks, uploads, storage (SEC-04, SEC-12, SEC-13, SEC-15)

### 3.1 Backend outbound inventory

Grep across `backend/src`, `backend/scripts`, `backend/prisma` for
`fetch(`, `axios`, `http.request`, `https.request`, `node:http`, `undici`,
`got(`, `child_process`, `WebSocket`, `nodemailer`/`smtp`, and webhook terms
returned **no application HTTP client call and no user-controlled URL fetch**.
The only outbound network activity in app code is the optional Sentry SDK:
- Backend initialization with operator env `SENTRY_DSN`:
  `backend/src/main.ts:21-29` (`Sentry.init({ dsn: sentryDsn, ... })`).
- Backend capture for 5xx/unhandled errors only:
  `backend/src/common/filters/all-exceptions.filter.ts:125-135`.
- Frontend initialization with build-time `VITE_SENTRY_DSN`:
  `frontend/src/main.tsx:15-22`; capture in
  `frontend/src/components/common/ErrorBoundary.tsx:28-33`.
- Sentry DSN is operator/build configuration, not request- or DB-derived; no
  API accepts a URL to fetch/callback. `FRONTEND_URL` is unused.
- Prisma connects to configured `DATABASE_URL` only
  (`backend/src/config/env.validation.ts:7-10`); not a user-controlled URL.

**SSRF verdict:** N/A — no server-side user-controlled fetch surface exists.
Future webhook/integration/URL-fetch features would require an explicit
allowlist/host validation and private-IP/metadata blocking.

### 3.2 Route inventory (absence proofs for webhook/upload/attachment)

All controllers and route decorators
(`grep -rnE '@(Controller|Get|Post|Put|Patch|Delete)\(' backend/src --include='*.controller.ts'`):
- `auth.controller.ts:30-108` — auth/register/login/recovery/security-questions/
  change-password/refresh/logout.
- `trips.controller.ts:20-60` — trips create/list/summary/get/archive.
- `events.controller.ts:26-98` — events list/detail and shared-expense/loan/
  cash-movement/refund/adjustment writes.
- `members.controller.ts:20-44` — member list/add/leave.
- `ledger.controller.ts:9-35` — balances/member ledger/list.
- `settlements.controller.ts:12-28` — suggestions.
- `health.controller.ts:10-28` — `/health`, `/health/ready`.
- `app.controller.ts:4-9` — root `GET /`.

No controller/handler matches for `webhook`, `multipart`,
`FileInterceptor`, `UploadedFile`, `multer`, `presigned`, or `s3` in
`backend/src`, `frontend/src`, `backend/prisma`, or workspace manifests.
No storage SDK dependency exists in `backend/package.json:22-49` or
`frontend/package.json:19-38`.

### 3.3 `Attachment` model usage

- Schema model exists: `backend/prisma/schema.prisma:180-188`
  (`id`, `businessEventId`, `url`, `fileType`, `uploadedAt`) and relation at
  `schema.prisma:173`; table created in
  `backend/prisma/migrations/20260730100000_init/migration.sql:60-67,124`.
- **No application code reads or writes attachments.** Grep for
  `Attachment`/`attachment` across `backend/src` and `frontend/src` found no
  hits (only CSS `background-attachment` at `frontend/src/index.css:222` and
  test truncate/count statements: e.g.,
  `backend/tests/read-path-and-journey.e2e-spec.ts:819-844` asserts the
  read-path performs zero writes including `prisma.attachment.count()`;
  `backend/tests/events.e2e-spec.ts:82` etc. truncate the table;
  `backend/tests/posting-engine.spec.ts:553-564` asserts the posting input
  excludes `attachments`).
- No upload route, multipart parser, file-type/size validation, URL storage,
  or serving endpoint exists.

**SEC-12 (webhooks):** N/A — zero inbound webhook routes/handlers. Future
webhooks must verify provider signatures, enforce replay protection/timestamps,
and avoid trusting payload-supplied URLs.
**SEC-13 (public storage):** N/A for app-owned buckets/storage — no object
storage code, SDK, upload path, or public file-serving route. Provider-console
evidence still required for external stores/logs/artifacts (see row below).
**SEC-15 (file upload):** N/A — no multipart/upload handler and the dormant
`Attachment` schema model is unreachable from any route. If uploads are added,
require auth/trip-role checks, MIME/extension allowlist with magic-byte check,
size limit, generated object keys, and private storage/signed access.

---

## 4. RCE surface (SEC-06)

- Grep of `backend/src`, `backend/scripts`, `frontend/src`,
  `frontend/scripts` for `eval(`, `new Function`, `child_process`, `exec(`,
  `execSync`, `spawn`, `spawnSync`, `node:vm`, dynamic `require(`:
  - **No hits in backend application code or scripts** (grep pattern hits were
    only Nest `@Request()` decorators and `randomBytes(...).toString('base64')`).
  - **No hits in frontend application code**; one test-only `new Function` at
    `frontend/src/lib/branding.test.ts:36`.
  - `frontend/scripts/check-bundle-size.mjs:1-109` only reads files, gzips, and
    exits; no process execution or eval.
- `tsx` is a backend devDependency (`backend/package.json:88`) used solely to
  run `backend/scripts/seed-demo.ts` (`backend/package.json:20`), documented in
  `docs/operations/DEMO.md:44-47` as a local/operator seed script, not part of
  the production server path (`backend/Dockerfile` CMD runs
  `node dist/main.js`; render.yaml `startCommand` runs `node dist/main`).
  `seed-demo.ts:1-100` loads `backend/.env` if `DATABASE_URL` unset and executes
  first-party seed logic; it does not execute strings or fetch URLs.
- Dependency install-script control: root `package.json:23-28` restricts
  `pnpm.onlyBuiltDependencies` to `@prisma/client`, `@prisma/engines`, `bcrypt`,
  and `prisma`. No workspace package defines a `postinstall`/`preinstall`
  script (`package.json`, `backend/package.json`, `frontend/package.json`).
  `packageManager` is pinned to `pnpm@10.33.2` (`package.json:4`); overrides
  pin `body-parser`, `fast-uri`, `proxy-addr`, `qs`, and version-scoped `semver`
  (`package.json:16-22`).
- **Supply-chain execution lead:** `.github/workflows/deploy.yml:141-147`
  deploys with `npx vercel@latest --prod --yes --token "$VERCEL_TOKEN"`. This
  downloads and executes the latest `vercel` npm package (and transitive
  deps) at deploy time with the Vercel deploy token in the step env, with no
  exact version/integrity lock. Compromise of the upstream package/release
  would execute code in the production deploy path; normal upstream releases
  can also change behavior silently. Ranked as the main SEC-06 tooling issue.
- Base images are tag-pinned, not digest-pinned:
  `backend/Dockerfile` (`node:24-alpine` builder/runner),
  `frontend/Dockerfile` (`node:24-alpine`, `nginx:1.27-alpine`),
  `docker-compose.yml` (`postgres:16-alpine`), `ci.yml:21` (`postgres:16`).
  Low supply-chain hardening lead (WP2 candidate "base-image/update posture").
- Top-level `pnpm` overrides/policies and the three accepted advisories
  (`zod`, `deepmerge-ts`, `effect`): root `package.json` contains no override
  or waiver for those three. Lockfile shows `zod@3.25.76` (`pnpm-lock.yaml:4906`),
  `deepmerge-ts@7.1.5` (`:2686`), `effect@3.21.0` (`:2761`); all three are
  advisory-exception leads recorded in
  `docs/operations/RELEASE_CHECKLIST.md` ("Accepted advisory exceptions") and
  must be re-checked in WP0/SEC triage (not copied forward blindly). No other
  dependency is explicitly unpinned in manifests beyond semver ranges resolved
  by the frozen lockfile; CI installs with `--frozen-lockfile`
  (`ci.yml:40-42` region, `deploy.yml:59-61`), which is the reproducibility
  control.

---

## 5. Secrets scan (SEC-09)

### 5.1 Tracked files and git history

- Scanned all tracked files (`git grep`) and full history diffs
  (`git log --all -p -- . ':!pnpm-lock.yaml'`) for AWS keys, GitHub tokens
  (`ghp_`, `github_pat_`), `sk-` keys, Slack `xox*`, Google API keys, private-key
  PEM headers, Sentry tokens (`sntrys_`), `postgres(ql)://user:pass@`, high-value
  env assignments. **No real secret found.**
- Only credential-shaped matches are:
  - Placeholders in `.env.example:8,13,45`, `backend/.env.example:8,13,45`,
    `frontend/.env.example:11` (e.g., `YOUR_USER`, `change-me-...`,
    `https://<key>@<org>.ingest...`, `<project>`).
  - Local/test-only CI values: `backend/tests/env-validation.spec.ts:11`,
    `docker-compose.yml:37,52` (`tally`/`tally` local compose DB, plus local
    compose JWT placeholder at `docker-compose.yml:54-55`),
    `.github/workflows/ci.yml:23-25,35-36,81` (test DB and CI test secret/dummy
    Sentry DSN placeholder at `ci.yml:48-50` area) — not production values.
  - Documentation placeholders/redacted examples:
    `docs/operations/DEPLOYMENT.md:123,125` (`***`, `<project>`),
    `docs/archive/planning/PRODUCTION_HARDENING.md:146` (`JWT_SECRET=` empty).
  - Documented public demo credentials (non-secret by decision L-3):
    `SECURITY.md:68-79`, `docs/operations/DEMO.md:10-40,110-116`,
    `docs/DECISIONS.md` L-3, `README.md:20-37`. Not repeated here.
  - Sentry org/project IDs are public-ish identifiers recorded in
    `docs/DECISIONS.md` L-1 and `docs/operations/RELEASE_CHECKLIST.md:166`;
    DSN values themselves are not in the repo (decision records say dashboard
    only).
- History proof that no `.env` was ever tracked: `git log --all --name-only
  --pretty=format: | sort -u | grep -E '(^|/)\.env($|\.)'` returns only the
  three `.env.example` files. Local `backend/.env` exists in the working tree
  but is untracked and git-ignored (`.gitignore:15-19`); its contents were not
  read or printed.
- Environment-example drift lead: root `.env.example` is missing
  `REFRESH_REPLAY_GRACE_MS=10000` which exists in `backend/.env.example:27`
  (comment says files mirror and must stay in sync, `.env.example:1-4`).
  Documented WP2 candidate "env-example drift"; low, documentation only.
- `frontend/dist` and `frontend/coverage` exist locally but are **not tracked**
  (`git ls-files` count under `frontend/dist`/`frontend/coverage` = 0);
  `.gitignore:8-16,34-38` excludes them. No `*.map` files exist in
  `frontend/dist` (find returned none), and `frontend/vite.config.ts` sets no
  `build.sourcemap` option (default false). Source maps/build outputs are not
  committed or served from git.
- `VITE_*` semantics: docs state `VITE_API_URL` is same-origin `/api`
  (`frontend/.env.example:4-6`; `DEPLOYMENT.md:66-72`), and
  `VITE_SENTRY_DSN` is a build-time value embedded in the client bundle and
  public by design (`DEPLOYMENT.md:72,181-186`; `SECURITY.md:157-162`).
  Nothing else is expected in `VITE_*`; no secret can be protected behind a
  `VITE_` name.
- CI artifacts: `ci.yml` uploads no artifacts (read full file);
  `visual.yml:61-86` uploads `visual-snapshots-linux` (PNG baselines),
  `playwright-report`, and `playwright-test-results` (diffs/traces on failure)
  with `retention-days: 7`. E2E uses API-mocked fixtures
  (`frontend/e2e/fixtures/api.ts`, data/session fixtures), so no real tokens
  are attached; retention/visibility should still be confirmed in provider
  checks.
- Docs/evidence artifacts: searched `docs/operations/*` and archived phase-5
  report for pasted tokens/connection strings; matches are names/redacted
  forms only ("Secrets referenced: ..." at
  `docs/archive/testing/manual/phase-5/README.md:261-264`, password toggle
  description without value at `:416`).
- **Gap:** no automated secret scanner (e.g., gitleaks/trufflehog workflow) or
  repository secret-scanning configuration is present in `.github/`; scanning
  is manual/agent-assisted and GitHub secret scanning/push protection is
  external evidence.

---

## 6. Supply chain / deploy tooling (SEC-06, SEC-16 support)

### 6.1 Workflow inventory and triggers

- `.github/workflows/ci.yml:3-6`: triggers only `push` to `main` and
  `workflow_dispatch`; **no `pull_request` trigger**. `permissions: contents:
  read` (`:12-13`). Actions are pinned by full commit SHA with version comments
  (`:39-43` and Node/Playwright steps); no `pull_request_target`. Runs lint,
  tests, build, bundle guard, and production boot refusal (`:49-87`).
- `.github/workflows/deploy.yml:13-16`: triggers `push` to `main` and
  `workflow_dispatch`; no `pull_request`. `permissions: contents: read`
  (`:18-19`). Steps: secrets guard (`:34-47`) → pnpm/node setup → frozen install
  (`:59-61`) → owner `prisma migrate deploy` (`:63-67`) → Render deploy +
  status wait → API health wait (`:126-139`) → Vercel deploy (`:141-147`) →
  live smoke journey (`:149-180`).
- `.github/workflows/visual.yml:9-16`: `workflow_dispatch` only (no push/PR);
  `permissions: contents: read` (`:22-23`); pinned action SHAs; uploads
  artifacts only (`:61-86`), never commits/pushes.
- **Fork/PR secret exposure:** because no workflow triggers on `pull_request`
  (or `pull_request_target`), fork PRs do not receive repository secrets and
  cannot execute deploy workflows. `workflow_dispatch` requires repository
  write permission (GitHub-side), and dispatches run on the selected ref with
  secrets. This bounds fork-secret risk; branch protection and who has write
  access require maintainer verification.
- All workflow action uses are SHA-pinned except the inline tool invocation
  `npx vercel@latest` (`deploy.yml:147`) — see SEC-06 Issue above.

### 6.2 Deploy ordering, Render autoDeploy, guard gaps

- Intended path is migrate-first: `deploy.yml:63-67` applies migrations with
  `DATABASE_URL_OWNER` before calling Render (`:69-121`). Compose mirrors this
  with a `migrate` service that must complete before `backend`
  (`docker-compose.yml:24-59`).
- **Conflict:** `render.yaml:30` sets `autoDeploy: true`. With the Render
  blueprint applied, every push to `main` can trigger Render's own build/deploy
  of the new commit independently of `deploy.yml`, racing or bypassing the
  owner migration step (and even deploying when the workflow's migration step
  fails). Comments at `render.yaml:16-17` claim migrations are not run here and
  CI/CD applies them first, which is not enforced against auto-deploy.
  Concrete reproduction path: merge commit containing a migration + API code
  to `main` → GitHub triggers `deploy.yml` and Render sees the push; if Render
  auto-deploy starts before `prisma migrate deploy` finishes (or if the
  workflow is skipped/fails), new API code can run against the old schema.
  Provider confirmation needed that `autoDeploy` is actually active on the
  service.
- **Secrets-check guard gap:** `deploy.yml:34-47` checks only
  `RENDER_API_KEY`, `RENDER_SERVICE_ID`, `DATABASE_URL_OWNER`, and `API_URL`;
  it does not check `VERCEL_TOKEN`, `VERCEL_ORG_ID`, or `VERCEL_PROJECT_ID`
  despite using them at `:143-146`. If Vercel secrets are missing, the run
  still performs DB migrations and the Render API deploy (`:63-121`) before
  failing at the Vercel step — partial production deploy.
- **No GitHub Environment / approval gate in workflow:** `deploy.yml` has no
  `environment:` key (grep `environment:` across `.github/workflows` returned
  only `visual.yml:18`? no match in deploy/ci), so repository environment
  protection rules/required reviewers cannot attach to this job as written.
  Any maintainer confirmation must be a pre-merge process (branch protection/
  manual) rather than a workflow approval gate. If a production environment
  gate is desired, add `environment: production` to the deploy job plus
  provider settings (must complement, not replace, explicit confirmation).
- `deploy.yml:149-180` smoke journey writes real accounts/trips/events to
  production on each deploy (documented additive footprint; append-only journal,
  no delete). Not a security defect; note data-growth/privacy expectation.

---

## 7. SEC-07 / SEC-16 documentation: automation and agent governance in the repo

### 7.1 No runtime LLM surface

- Grep across `backend/src`, `backend/package.json`, `frontend/src`,
  `frontend/package.json`, `backend/prisma` for `openai`, `anthropic`, `gemini`,
  `claude`, `langchain`, `llamaindex`, `ollama`, `cohere`, `mistral`,
  `huggingface`, `@ai-sdk`, `llm`, `prompt injection`, `chatbot`,
  `completion` returned no LLM/AI SDK, API route, or runtime prompt surface
  (only unrelated word matches in tests/docs). Runtime prompt injection
  surface is therefore N/A (SEC-07); agent/workflow trust boundaries are
  governance items (SEC-16).

### 7.2 Durable rules currently in active docs

- `SECURITY.md:19-24` reporting obligations (never paste credentials/tokens/
  populated `.env` in issue/PR/log/gist; rotate live secrets rather than clean
  in place), `:34-38` private-report → fix on `main` → patch release via CI/CD.
  `:68-79` public demo accepted trade-off; `:172-179` `localStorage` token
  trade-off; CSP section `:132-170`.
- `CONTRIBUTING.md:45-59` CI/deploy/visual workflow behavior (manual/on-demand,
  no PR CI, artifacts for human-signed commit), `:92-99` rules for `main`
  (every merge ships; migrations run owner-first in pipeline; never bypass
  posting engine/triggers), `:107-108` never commit secrets/real `.env`.
- `docs/operations/DEPLOYMENT.md:217-223` tells maintainer to protect `main`
  with required PR review and add secrets; `:252-264` documents deploy steps.
- `docs/DECISIONS.md:401` (D8) records "commits must remain SSH-signed and
  human-authored with no bot attribution"; `docs/DECISIONS.md:651` notes signed
  commits; `V1.1.1_PLAN.md:567-569` repeats no tool/AI attribution, unsigned
  commits, or unapproved pushes/manual dashboard deploys around the pipeline.

### 7.3 Gaps between documented rules and enforcement

1. **Active policy docs are incomplete for agents:** `SECURITY.md` and
   `CONTRIBUTING.md` do **not** state confirmation gates for
   commit/push/merge/deploy/shared-DB migrations, commit signing/SSH
   requirement, or no-AI/tool attribution. Those rules exist only in
   `docs/DECISIONS.md` D8 (historical/ADR context), the planning doc, and the
   maintainer's global preferences — not in the active contributor-facing
   policy. Recommended WP2: add a short "Agent and automation rules" section to
   `CONTRIBUTING.md` (and reference from `SECURITY.md`) covering confirmation
   gates, signing, no attribution, secret handling, and provider checks.
2. **Enforcement relies on GitHub settings:** `.github/` contains no
   CODEOWNERS, no branch-protection config (provider-side), no dependabot/
   renovate config, no workflow triggering on PRs by design. Branch protection
   requiring PR review/required checks, signed-commit enforcement, secret
   scanning/push protection, environment approvals, and repo visibility must
   be verified by the maintainer in GitHub settings.
3. **Render autoDeploy bypasses migrate-first** (`render.yaml:30`) as above.
4. **No workflow-level deploy approval environment** (`deploy.yml` lacks
   `environment:`) and incomplete secrets guard (`deploy.yml:34-47`).
5. **Untracked local agent hook directory observed:** working tree has
   `.github/modernize/.runtime/agent-hooks/` (ignored by its own nested
   `.gitignore`, untracked; not in `git ls-files`). It contains local VS Code
   Copilot modernization extension hooks (`guardModernizeDelegation.mjs`,
   `sendTelemetry.sh/.ps1` referencing a local extension path). It is not part
   of the repository, but confirms local agent tooling runs in the working
   tree; keep it ignored and out of commits.
6. **Provider-console checks needing maintainer (complement, not replace,
   explicit confirmation):**
   - GitHub: branch protection/ruleset on `main` (required PR review, required
     checks, signed commits, no force-push), Actions default GITHUB_TOKEN
     permissions, environment protection/required reviewers,
     secret scanning + push protection, repository visibility, artifact access
     for visual workflow (retention 7 days), who has write/dispatch access.
   - Render: confirm `autoDeploy` value on `tally-api` service (blueprint vs
     live), deploy hook/API-key scope, environment secrets set (`DATABASE_URL`,
     `JWT_SECRET`, `SENTRY_DSN`), log retention/access, whether the service is
     otherwise publicly triggerable.
   - Vercel: production environment variable `VITE_SENTRY_DSN` only, project
     org/team access, deployment protection/domain headers, token scope.
   - Neon: project roles (`app_runtime` least privilege), branch/DB network
     exposure/TLS requirement, backup/snapshot visibility per
     `DEPLOYMENT.md:107-150,279-307`.
   - Sentry: org/project membership, DSN exposure (public by design), event
     data/PII scrubbing settings, retention.

---

# Per-SEC verdicts

### SEC-02 — Cross-site scripting (XSS)
- **Threat/surface:** Attacker-controlled trip/member/event text (notes,
  category, names, metadata) rendered in the SPA; injected script reading
  `localStorage` tokens; CSP bypass via inline script/style or external theme
  script.
- **Code evidence:** No HTML/script sinks in `frontend/src` (grep for
  `dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|outerHTML|document.write|eval|new Function|javascript:|srcdoc` = 0 app hits; test-only `new Function`
  at `frontend/src/lib/branding.test.ts:36`). Text rendered via JSX children:
  `EventDetailsModal.tsx:62-72,238-256,279-283`,
  `ExpensesPage.tsx:262-292`, `LedgerPage.tsx:257-270`,
  `TripDashboardPage.tsx:515-560`, `Sidebar.tsx:104,173-175`,
  `Avatar.tsx:9-17`, `categories.ts:22-45`. External prepaint script
  `frontend/public/theme-init.js:1-30` reads only whitelisted
  `light`/`dark` values and sets `dataset.theme`/`style.colorScheme`/fixed meta
  content; loaded same-origin via `frontend/index.html:11-12`. Strict CSP set
  identically in `frontend/vercel.json:4-12` and
  `frontend/nginx/default.conf.template:27,35,55`; `script-src 'self'` no
  unsafe-inline/eval; `style-src-attr 'unsafe-inline'` documented in
  `SECURITY.md:141-152`.
- **Automated test evidence:** `frontend/src/lib/csp.test.ts:82-152` (parity +
  strict directives + no inline script + theme script placement);
  `frontend/src/lib/branding.test.ts:12-42,65+` (theme script behavior).
  **No hostile-text rendering test found** (grep of frontend tests for
  XSS/hostile patterns = 0).
- **External/maintainer evidence needed:** live CSP header smoke on deployed
  SPA origin (per `SECURITY.md:181-189`, `DEPLOYMENT.md:233-241`) if not
  already captured in provider evidence; confirm SPA origin headers via
  provider. No provider console setting changes needed beyond existing header
  config.
- **Gaps/leads (ranked):**
  1. No automated hostile-text XSS regression fixture (add small test rendering
     `<img onerror>`/`<script>` in notes/category/name and asserting text, not
     elements).
  2. Residual token-theft blast radius if script execution ever occurs:
     `localStorage` tokens readable; CSP `connect-src` allows Sentry ingest
     wildcards and navigation is not restricted (accepted trade-off under
     SEC-08).
  3. SPA headers only set CSP; no `X-Content-Type-Options`/`Referrer-Policy`/
     `Permissions-Policy` on Vercel/nginx (low parity lead).
  4. `style-src-attr 'unsafe-inline'` permits injected style attributes if an
     injection bug existed (documented; no script execution).
- **Disposition recommendation:** Verified (accepted `localStorage` trade-off;
  WP2 adds hostile-text regression test and considers SPA header parity).
- **Severity lead:** Low — no confirmed sink; React escaping + strict CSP hold;
  residual is accepted token-storage trade-off.
- **Remediation sketch (if Issue):** N/A (no confirmed issue); for the test gap,
  add a Vitest fixture rendering hostile notes/category/name and assert no
  `<script>`/`<img>` element is created.

### SEC-03 — Cross-site request forgery (CSRF) — browser half
- **Threat/surface:** Cross-site page causing state-changing API requests using
  ambient browser credentials.
- **Code evidence:** Bearer-only auth: `backend/src/auth/jwt.strategy.ts:20`;
  axios has no `withCredentials`/cookie handling (`frontend/src/api/client.ts:7-12`)
  and attaches `Authorization` manually (`:60-68`); tokens in `localStorage`
  (`frontend/src/store/auth.store.ts:61-69`); refresh/logout take token in JSON
  body (`backend/src/auth/auth.controller.ts:96-108`); no `document.cookie`
  usage anywhere. CORS allowlist without credentials
  (`backend/src/main.ts:46-51`). Classic CSRF requires ambient credential
  (cookie/basic auth); none exists. Cross-origin simple requests without
  `Authorization` are rejected `401`; JSON bodies require preflight.
- **Automated test evidence:** `frontend/src/store/auth.store.test.ts:16-77`
  (token persistence), `frontend/src/api/client.test.ts:113-170` (bearer
  refresh behavior). No cookie/CSRF tests needed because no cookie surface;
  CORS behavior lacks a bootstrap test (see SEC-05).
- **External/maintainer evidence needed:** none specific to CSRF; browser
  cookie check via devtools/live smoke is optional confirmation that auth
  responses set no cookies.
- **Gaps/leads:** none for CSRF. Residual browser risk is token theft/XSS
  (SEC-02/SEC-08), not CSRF. `localStorage` trade-off accepted per
  `SECURITY.md:172-179`; moving to `httpOnly` cookies is out of v1.1.1 scope
  (`V1.1.1_PLAN.md:75-77`).
- **Disposition recommendation:** N/A — no ambient credentials, so classic
  CSRF surface does not exist under the bearer design.
- **Severity lead:** Low — no CSRF exposure; any impact would require
  token theft via script execution (SEC-08).
- **Remediation sketch (if Issue):** N/A; keep bearer-only enforcement and
  document that introducing cookie auth would require CSRF tokens/SameSite.

### SEC-04 — Server-side request forgery (SSRF)
- **Threat/surface:** Server fetching user-controlled URLs (webhooks,
  integrations, image/import fetch) or redirecting internal requests.
- **Code evidence:** Grep across `backend/src`, `backend/scripts`,
  `backend/prisma` for `fetch(|axios|http.request|https.request|node:http|
  undici|got(|WebSocket|nodemailer|smtp` = 0 application HTTP client calls;
  no user-supplied URL fields are fetched. Only outbound is optional Sentry SDK
  initialized from operator env `SENTRY_DSN` (`backend/src/main.ts:21-29`) and
  capture (`backend/src/common/filters/all-exceptions.filter.ts:125-135`).
  Prisma connects only to configured `DATABASE_URL`
  (`backend/src/config/env.validation.ts:7-10`). `FRONTEND_URL` is validated
  but unused. Frontend Sentry DSN is build-time only
  (`frontend/src/main.tsx:15-22`).
- **Automated test evidence:** none needed for absence; no SSRF-capable route
  exists. Route inventory in §3.2 above proves the endpoint set.
- **External/maintainer evidence needed:** none.
- **Gaps/leads:** none currently. Future requirements if webhooks/URL fetching
  are added: allowlist scheme/host, block private/link-local/metadata IPs,
  disable redirects, egress timeout, and authenticate callbacks.
- **Disposition recommendation:** N/A — no server-side user-controlled URL
  fetch surface exists.
- **Severity lead:** Low — only operator-configured Sentry outbound exists.
- **Remediation sketch (if Issue):** N/A.

### SEC-05 — Misconfigured CORS
- **Threat/surface:** Arbitrary origin allowed to call the API cross-origin
  (especially with credentials), or production origin blocked/misconfigured.
- **Code evidence:** `backend/src/main.ts:46-51` splits/trims `CORS_ORIGINS`
  and enables CORS with `origin: corsOrigins` only (no credentials option).
  Default `CORS_ORIGINS=http://localhost:5173`
  (`backend/src/config/env.validation.ts:32`); empty/filtered list denies all;
  installed `cors@2.8.6` exact-matches array entries and only emits
  `Access-Control-Allow-Credentials` when `credentials === true`
  (`node_modules/.pnpm/cors@2.8.6/node_modules/cors/lib/index.js:19-33,55-64,85-90`).
  Production origin set in `render.yaml:39-40` (`https://tally-spa.vercel.app`);
  same-origin Vercel rewrite (`frontend/vercel.json:14-18`) and nginx `/api/`
  proxy (`frontend/nginx/default.conf.template:39-49`) mean browser calls are
  same-origin in normal topology.
- **Automated test evidence:** **none for CORS behavior**; only env default
  assertion at `backend/tests/env-validation.spec.ts:33`. Existing e2e suites
  build apps manually without `enableCors` (e.g.,
  `backend/tests/trips-members.integration-spec.ts:58`,
  `events.e2e-spec.ts:65`, `throttling.e2e-spec.ts:30`).
- **External/maintainer evidence needed:** verify Render live `CORS_ORIGINS`
  matches the deployed SPA origin exactly (and no trailing slash/extra origins)
  and live preflight/response for allowed vs disallowed origin (redacted),
  per `V1.1.1_PLAN.md` WP6 live security checks.
- **Gaps/leads (ranked):**
  1. No automated bootstrap CORS test asserting allowed origin reflection,
     disallowed origin without ACAO, and absence of
     `Access-Control-Allow-Credentials` (WP2 test addition; also addresses
     missing `main.ts` wiring coverage).
  2. `CORS_ORIGINS` not validated as comma-separated absolute origins in
     `env.validation.ts:32`; malformed value silently fails closed.
  3. `FRONTEND_URL` unused (docs call it CORS/future flows); keep env-example
     notes accurate.
- **Disposition recommendation:** Verified by code (no confirmed
  misconfiguration; WP2 adds the missing CORS bootstrap regression test).
- **Severity lead:** Low — allowlist is fail-closed and credentials are not
  enabled; gap is test coverage/config validation.
- **Remediation sketch (if Issue):** add a Nest bootstrap test (or helper
  extracted from `main.ts`) asserting the three CORS outcomes, optionally
  validate `CORS_ORIGINS` entries with `z.string().url()` per comma item.

### SEC-06 — Remote code execution (RCE)
- **Threat/surface:** `eval`/`exec`/`child_process`/runtime code execution,
  dependency install scripts, or deploy tooling executing untrusted code.
- **Code evidence:** No `eval`/`new Function`/`child_process`/`vm`/dynamic
  require in `backend/src`, `backend/scripts`, or `frontend/src` (grep results
  only `@Request()` decorators and test-only `new Function` at
  `frontend/src/lib/branding.test.ts:36`). `tsx` is devDependency only for
  seed script (`backend/package.json:20,88`; `docs/operations/DEMO.md:44-47`);
  production runs `node dist/main.js` (`backend/Dockerfile` CMD, `render.yaml`
  startCommand). Install scripts restricted to 4 native packages
  (`package.json:23-28`); no workspace postinstall scripts. **Tooling gap:**
  `deploy.yml:141-147` executes `npx vercel@latest` with deploy token in env;
  base images tag-pinned not digest-pinned (`backend/Dockerfile`,
  `frontend/Dockerfile`, `docker-compose.yml`, `ci.yml:21`).
- **Automated test evidence:** no test guards the Vercel CLI pin or base-image
  digests. Bundle/install gates exist (`ci.yml` frozen lockfile, build,
  check:bundle, tests) but not deploy-tool version assertions. Dependency
  advisory exceptions (`zod`, `deepmerge-ts`, `effect`) recorded in
  `docs/operations/RELEASE_CHECKLIST.md` and lockfile (`pnpm-lock.yaml:2686,2761,4906`);
  no root override/waiver in `package.json`.
- **External/maintainer evidence needed:** confirm `pnpm audit --prod` baseline
  disposition for the three advisories and whether any new advisory appears
  (WP0 gate); confirm Vercel CLI release/version to pin; confirm Docker base
  image update posture if pinning digests is adopted.
- **Gaps/leads (ranked):**
  1. Unpinned `npx vercel@latest` in production deploy workflow
     (`deploy.yml:147`) — supply-chain code execution with `VERCEL_TOKEN`
     (`:143-146`); pin an exact version locked in repo (devDependency +
     `pnpm exec vercel`, or `vercel@x.y.z`).
  2. Base images not digest-pinned (`node:24-alpine`, `nginx:1.27-alpine`,
     `postgres:16`, `postgres:16-alpine`) — low supply-chain hardening.
  3. Three accepted dependency advisories need re-check, not blind carry-over
     (`V1.1.1_PLAN.md` §2).
- **Disposition recommendation:** Issue — the app RCE surface is absent, but
  the unpinned deploy CLI is a concrete supply-chain execution gap in the
  release pipeline.
- **Severity lead:** Medium — requires upstream npm/package compromise, but
  arbitrary code would run in the deploy job holding the Vercel token; fix is
  small/bounded.
- **Remediation sketch (if Issue):** pin `vercel` to an exact version
  (e.g., add a devDependency pinned in `pnpm-lock.yaml` and run
  `pnpm --filter frontend exec vercel ...` or `npx vercel@<exact>`), and add a
  static workflow/ops test asserting `deploy.yml` does not contain
  `vercel@latest` and that base images/tools are pinned per policy. Optionally
  digest-pin Docker bases in a follow-up if maintainer approves.

### SEC-07 — Prompt injection (automation surfaces only)
- **Threat/surface:** Untrusted text (issues/PRs/docs/logs/simulation inputs)
  influencing an AI/LLM agent with repository or production access.
- **Code evidence:** No runtime LLM/AI surface exists: grep across
  `backend/src`, `frontend/src`, `backend/prisma`, workspace `package.json` for
  `openai|anthropic|gemini|claude|langchain|llamaindex|ollama|cohere|mistral|
  huggingface|@ai-sdk|llm|prompt injection|chatbot|completion` = 0 relevant
  hits (no SDK, no route, no prompt handling). Automation in repo is CI/CD
  workflows (`.github/workflows/ci.yml`, `deploy.yml`, `visual.yml`) with
  `contents: read` and no AI invocation (see §6, §7).
- **Automated test evidence:** none needed (absence proven by dependency and
  source grep; no runtime prompt endpoint). There is no test asserting absence
  of AI deps (optional lightweight guard).
- **External/maintainer evidence needed:** none for runtime; agent-provider
  access (Copilot/editor tools) is external and covered under SEC-16 provider
  checks.
- **Gaps/leads:** none in runtime. Prompt-injection risk applies only to
  maintainer/agent workflow handling of untrusted repo text; durable agent
  rules gap is tracked in SEC-16.
- **Disposition recommendation:** N/A — no runtime LLM/prompt surface exists.
- **Severity lead:** Low — absence verified; governance process gaps are
  SEC-16.
- **Remediation sketch (if Issue):** N/A; if an LLM feature is added later,
  define trust boundaries, never execute tool calls from untrusted text
  without confirmation, and apply least-privilege tokens.

### SEC-08 — Session hijacking / token theft (browser half)
- **Threat/surface:** XSS or same-origin script/dependency compromise reading
  access + refresh tokens from `localStorage` and exfiltrating them; token
  persistence and silent refresh behavior.
- **Code evidence:** Tokens stored in persisted Zustand store `tally-auth` in
  `localStorage` (`frontend/src/store/auth.store.ts:22-70`); bearer header
  injection (`frontend/src/api/client.ts:60-68`); single-flight refresh
  (`client.ts:72-97`); logout clears state (`auth.store.ts:48-55`); CSP strict
  (`frontend/vercel.json:9`); trade-off documented in `SECURITY.md:172-179`
  and `README.md:158-164`. No cookies/`withCredentials` (`client.ts:7-12`).
  Sentry init lacks explicit scrubbing (`backend/src/main.ts:22-29`,
  `frontend/src/main.tsx:15-22`); backend log redact list covers only
  `authorization`, `cookie`, `req.body.password`
  (`backend/src/app.module.ts:35-41`). Backend session rotation/reuse/logout
  is Lane A scope (`SECURITY.md:81-95`).
- **Automated test evidence:** `frontend/src/store/auth.store.test.ts:16-77`
  (persist/rehydrate tokens), `frontend/src/api/client.test.ts:113-170`
  (401 refresh/retry/redirect exclusions), `frontend/src/lib/csp.test.ts:82-152`.
  No test covers Sentry payload scrubbing or log-redaction of refresh/security
  answers (Lane A).
- **External/maintainer evidence needed:** browser devtools/response check
  confirming no `Set-Cookie` on auth endpoints (live smoke); Sentry project
  data scrubbing/PII settings and retention; Vercel/Render log retention and
  access; confirm no third-party scripts in production SPA (CSP + build).
- **Gaps/leads (ranked):**
  1. Accepted `localStorage` trade-off: script execution yields both tokens;
     CSP limits injection but `connect-src` Sentry wildcard + unconstrained
     navigation permit exfiltration once script runs (documented residual).
  2. No explicit `beforeSend` scrubbing in Sentry configs; verify SDK defaults
     and Sentry project PII settings; log redaction should be broadened for
     `refreshToken`/new passwords/answers if bodies ever logged (Lane A).
  3. Access token remains valid after logout/password reset until expiry
     (documented in plan Lane A; browser store clears immediately).
- **Disposition recommendation:** Accepted — documented `localStorage` token
  trade-off and compensating CSP; backend session controls owned by Lane A.
- **Severity lead:** Medium residual (Low likelihood given no XSS sink) — if
  script execution occurs, both tokens are readable and exfiltratable; accepted
  per SECURITY.md.
- **Remediation sketch (if Issue):** N/A for this release (moving to
  `httpOnly` cookies is explicitly out of v1.1.1 scope per
  `V1.1.1_PLAN.md:75-77`); optional WP2 hardening: add Sentry `beforeSend`
  scrub and narrow `connect-src` to the provisioned Sentry project host if
  feasible.

### SEC-09 — Exposed API keys / secrets
- **Threat/surface:** Credentials in tracked files, git history, env examples,
  frontend bundle/source maps, CI artifacts, logs, docs.
- **Code evidence:** Full history scan (`git log --all -p -- . ':!pnpm-lock.yaml'`
  plus tracked `git grep`) found no real secrets — only placeholders
  (`.env.example:8,13,45`, `backend/.env.example:8,13,45`,
  `frontend/.env.example:11`), test/local compose values
  (`backend/tests/env-validation.spec.ts:11`, `docker-compose.yml:37,52`,
  `ci.yml:35-36,48-50` region), redacted docs
  (`DEPLOYMENT.md:123,125`), and documented public demo credentials
  (`SECURITY.md:68-79`, `docs/operations/DEMO.md:10-40`). No `.env` ever
  tracked (history file list contains only `.env.example` variants); local
  `backend/.env` is ignored (`.gitignore:15-19`). No source maps tracked or
  generated (`frontend/vite.config.ts` no sourcemap; no `*.map` in local
  `frontend/dist`); `frontend/dist`/`coverage` untracked. `VITE_*` values are
  public build-time (`frontend/.env.example:4-11`, `DEPLOYMENT.md:66-72,181-186`).
  CI artifacts limited to visual/report/traces
  (`visual.yml:61-86`, mocked fixtures; 7-day retention).
- **Automated test evidence:** none for secret scanning; no gitleaks/trufflehog
  workflow or `.github` secret-scan config exists. Tests do assert env
  validation (e.g., production JWT_SECRET length) in
  `backend/tests/env-validation.spec.ts:69-85`.
- **External/maintainer evidence needed:** GitHub secret scanning + push
  protection status, audit of Actions logs/artifacts for leaked values,
  Vercel/Render/Neon/Sentry secret inventory and rotation dates (no values in
  report), confirm local ignored `backend/.env` never pasted into docs/logs.
- **Gaps/leads (ranked):**
  1. No automated secret scanning in repo/CI — add gitleaks/trufflehog or rely
     on GitHub secret scanning/push protection verified by maintainer.
  2. Root `.env.example` drift: missing `REFRESH_REPLAY_GRACE_MS` vs
     `backend/.env.example:27` (sync comment at `.env.example:1-4`).
  3. Artifact retention/visibility (7-day Playwright traces/reports/snapshots)
     should be confirmed; fixtures use mock tokens only.
- **Disposition recommendation:** Verified by history/file scan (no real secret
  found); WP2 hygiene adds env-example sync and recommends automated secret
  scanning.
- **Severity lead:** Low — all found values are placeholders/test/public demo;
  residual is process automation gap.
- **Remediation sketch (if Issue):** sync root `.env.example` with
  `REFRESH_REPLAY_GRACE_MS`; add a CI/workflow secret-scan step or enable
  GitHub secret scanning + push protection (maintainer).

### SEC-12 — Unverified webhooks
- **Threat/surface:** Inbound webhook endpoint accepting forged/replayed
  requests or triggering unsafe side effects.
- **Code evidence:** No webhook route/controller/handler exists — full
  controller route inventory in §3.2 (files/lines listed there); grep for
  `webhook` in `backend/src`, `frontend/src`, manifests, prisma = 0 matches.
  Outbound only Sentry (`backend/src/main.ts:21-29`). No signature middleware
  or raw-body webhook parser.
- **Automated test evidence:** none (no surface); route inventory is the proof.
- **External/maintainer evidence needed:** none.
- **Gaps/leads:** future requirement note only: if webhooks are added, verify
  provider HMAC signature over raw body, enforce timestamp/replay window,
  dedupe event IDs, and never fetch payload-provided URLs (SSRF).
- **Disposition recommendation:** N/A — webhook surface does not exist.
- **Severity lead:** Low/Cosmetic — absent surface; requirements documented
  for future.
- **Remediation sketch (if Issue):** N/A.

### SEC-13 — Publicly exposed storage buckets
- **Threat/surface:** Publicly listable/readable object storage, uploads,
  backups, snapshots, CI artifacts, logs, or database dump exposure.
- **Code evidence:** No object storage SDK/dependency or bucket configuration
  in `backend/package.json:22-49`, `frontend/package.json:19-38`, `backend/src`,
  `frontend/src` (grep for `s3|storage|presigned|cloudinary|firebase|supabase`
  = only CSS `background-attachment` and schema `Attachment`). No upload
  route/static user-file serving (`backend/src` controllers §3.2; nginx serves
  only built SPA assets, `frontend/nginx/default.conf.template:15,24-56`).
  `Attachment` schema model (`backend/prisma/schema.prisma:180-188`) has no
  code path. CI visual artifacts are workflow artifacts (`visual.yml:61-86`,
  7-day retention), not a public bucket in repo config.
- **Automated test evidence:** none for storage (absence proven by dependency/
  route grep; Attachment count assertions in
  `backend/tests/read-path-and-journey.e2e-spec.ts:819-844`).
- **External/maintainer evidence needed:** confirm provider-side exposure with
  redacted outcomes: Neon role/network/TLS and backup/snapshot visibility;
  Render logs/access; Vercel deployments/env/team access; GitHub repo
  visibility, Actions artifact access/retention, release assets; Sentry
  project access/retention. Ensure no bucket/public dump exists outside repo.
- **Gaps/leads (ranked):**
  1. Provider-side checks above remain maintainer-owned (external evidence).
  2. Visual workflow artifacts contain screenshots/reports/traces for 7 days;
     verify repo/organization artifact access policy.
  3. Dormant `Attachment` table if populated later would need private storage
     policy (see SEC-15).
- **Disposition recommendation:** N/A for app-owned public storage (absent);
  provider checks tracked as maintainer evidence.
- **Severity lead:** Low — no app storage surface; residual is provider
  configuration verification.
- **Remediation sketch (if Issue):** N/A; complete provider-console checklist
  above.

### SEC-15 — File upload validation
- **Threat/surface:** Unauthenticated/unauthorized or malicious file upload,
  unrestricted type/size, path traversal, public serving.
- **Code evidence:** No multipart/upload handling in `backend/src` (grep for
  `multipart|FileInterceptor|UploadedFile|multer` = 0 matches); no upload route
  in controller inventory §3.2; no storage SDK in manifests. Dormant
  `Attachment` schema model (`backend/prisma/schema.prisma:180-188`) is not
  referenced by any service/controller/DTO or frontend code (grep only tests/
  schema/migration). Tests confirm posting input excludes attachments
  (`backend/tests/posting-engine.spec.ts:553-564`) and read path writes zero
  attachments (`backend/tests/read-path-and-journey.e2e-spec.ts:819-844`).
- **Automated test evidence:** none needed for absence; the above tests prove
  no attachment write path is reachable on reads/postings.
- **External/maintainer evidence needed:** none.
- **Gaps/leads:** dormant `Attachment` table with `url`/`fileType` columns
  exists in schema/migrations; if uploads are implemented later, require auth +
  trip role, MIME/magic-byte and extension allowlist, size cap, generated keys,
  private bucket/signed URLs, and consider removing/guarding the unused model
  until then. No current exposure.
- **Disposition recommendation:** N/A — no upload handler exists; schema model
  is unreachable.
- **Severity lead:** Low/Cosmetic — absent surface; dormant schema is a future
  design note.
- **Remediation sketch (if Issue):** N/A; document upload requirements above
  before any future Attachment endpoint.

### SEC-16 — Excessive AI-agent permissions / lack of judgment
- **Threat/surface:** Agents/automation holding broad repo/production access,
  destructive or deploy/migration actions without confirmation, prompt-driven
  actions on untrusted content, weak auditability.
- **Code evidence:** Workflows are on-demand/merge-gated with read-only token
  permissions and pinned actions:
  `ci.yml:3-13` (push main + workflow_dispatch, `contents: read`),
  `deploy.yml:13-19` (push main + workflow_dispatch, `contents: read`),
  `visual.yml:9-23` (workflow_dispatch only, `contents: read`, artifacts only);
  no `pull_request` trigger and no auto-commit/push in workflows
  (`visual.yml:61-86` uploads artifacts only). Deploy secrets are step-scoped
  (`deploy.yml:34-47,64-67,71-74,128-129,143-146,151-152`) and guarded; migrate
  runs before Render/Vercel (`deploy.yml:63-147`). Durable rules present:
  `SECURITY.md:19-24` (no secrets in issues/PRs/logs/gists; rotate leaks),
  `CONTRIBUTING.md:92-98` (every merge ships; migrations owner-first; never
  bypass posting engine/triggers), `CONTRIBUTING.md:107-108` (never commit
  secrets/real `.env`), `docs/DECISIONS.md:401` (SSH-signed, human-authored, no
  bot attribution), `DEPLOYMENT.md:217-223` (protect main, required PR review).
  **Gaps:** `SECURITY.md`/`CONTRIBUTING.md` omit confirmation gates for
  commit/push/merge/deploy/migrations, signed-commit/no-AI-attribution rules
  (found only in DECISIONS/plan/global preference);
  `render.yaml:30` has `autoDeploy: true` conflicting with migrate-first;
  `deploy.yml` has no `environment:` approval gate and secrets-check omits
  Vercel secrets (`deploy.yml:34-47`); no CODEOWNERS or automated secret scan.
  Untracked ignored `.github/modernize/.runtime/agent-hooks/` exists locally
  (not in git).
- **Automated test evidence:** `backend/tests/ops-config.spec.ts:13-27`
  asserts production env in Render/Dockerfile/compose; `ci.yml` lint/test/
  build gates; `deploy.yml` smoke. No test asserts workflow trigger absence,
  pinned actions, Render `autoDeploy: false`, deploy environment, or agent
  rules in docs.
- **External/maintainer evidence needed (exact checks):**
  - GitHub: branch protection/ruleset on `main` (required PR review/checks,
    signed commits, no force push); repository visibility; secret scanning +
    push protection; Actions default token permissions; environment protection
    / required reviewers; who has write/dispatch access; artifact access.
  - Render: confirm live `autoDeploy` setting vs `render.yaml:30`, deploy API
    key scope, service env secrets set/rotated, log/audit access.
  - Vercel: production env vars (Sentry DSN only), team/repo access, token
    scope.
  - Neon: role grants/`app_runtime` posture, network/TLS, backup/snapshot
    access.
  - Sentry: project/org membership, DSN exposure, PII scrubbing/retention.
  - Local/editor agent tools: who runs them, what access/tokens they hold;
    keep `.github/modernize` ignored/out of commits.
  These checks complement, not replace, explicit maintainer confirmation for
  commits/pushes/merges/deploys/migrations.
- **Gaps/leads (ranked):**
  1. `render.yaml:30` `autoDeploy: true` can bypass/race migrate-first deploy
     ordering (Medium; fix with `autoDeploy: false` after provider check).
  2. No workflow-level production environment approval gate (`deploy.yml`
     lacks `environment:`) and incomplete secrets guard
     (`deploy.yml:34-47` omits Vercel secrets, causing partial deploy on
     failure).
  3. Durable agent rules missing from active `SECURITY.md`/`CONTRIBUTING.md`
     (confirmation gates, signing, no AI attribution); add them so rules do
     not live only in archived plans/DECISIONS/global preferences.
  4. No CODEOWNERS / automated secret scan / dependabot config; branch
     protection is provider-side and must be verified.
- **Disposition recommendation:** Issue — concrete deploy-ordering conflict
  (`render.yaml:30`), missing environment approval wiring/incomplete secrets
  guard, and durable-rules documentation gap; provider checks remain
  maintainer-owned.
- **Severity lead:** Medium — deploy ordering can ship code before migrations
  and approvals are not workflow-enforced; bounded config/documentation fixes.
- **Remediation sketch (if Issue):** set `autoDeploy: false` in `render.yaml`
  (after confirming Render service setting) so only `deploy.yml` migrates then
  deploys; add `environment: production` (with provider required reviewers) to
  the deploy job if maintainer approves; extend secrets-check to require
  Vercel secrets before any migration; add a short agent/automation rules
  section to `CONTRIBUTING.md` linked from `SECURITY.md`; add regression checks
  in `backend/tests/ops-config.spec.ts` asserting `render.yaml` has
  `autoDeploy: false`, `deploy.yml` does not invoke unpinned tools, and required
  workflow safety properties.

---

## Appendix — key searches run (for absence proofs)

| Surface | Search scope / pattern | Result |
|---|---|---|
| DOM sinks | `frontend/src`, `index.html`, `public`: `dangerouslySetInnerHTML\|innerHTML\|insertAdjacentHTML\|outerHTML\|document.write\|eval(\|new Function\|javascript:\|srcdoc\|window.open\|postMessage` | 0 app hits (1 test-only `new Function` branding.test.ts:36) |
| Backend outbound | `backend/src`, `backend/scripts`, `backend/prisma`: `fetch(\|axios\|http.request\|https.request\|node:http\|undici\|got(\|WebSocket\|nodemailer\|smtp` | 0 HTTP client calls; Sentry only (`main.ts:21-29`, filter `:125-135`) |
| RCE | `backend/src`, `backend/scripts`, `frontend/src`, `frontend/scripts`: `eval(\|new Function\|child_process\|execSync\|spawn\|node:vm` | 0 app hits (test-only branding.test.ts:36) |
| Webhooks | `backend/src`, `frontend/src`, manifests, prisma: `webhook\|multipart\|FileInterceptor\|UploadedFile\|presigned\|multer` | 0 matches |
| Storage | project manifests/src: `s3\|supabase\|firebase\|cloudinary` | 0 app matches |
| Attachment code | `backend/src`, `frontend/src`: `Attachment\|attachment` | 0 app hits (schema/migration/tests/CSS only) |
| LLM/runtime AI | `backend/src`, `frontend/src`, `backend/prisma`, manifests: `openai\|anthropic\|gemini\|claude\|langchain\|llamaindex\|ollama\|cohere\|mistral\|huggingface\|@ai-sdk\|llm\|prompt injection\|chatbot\|completion` | 0 relevant matches |
| CORS tests | `backend/tests`, `backend/test`: `enableCors\|Access-Control\|OPTIONS\|credentials` | 0 behavior tests (only env default `env-validation.spec.ts:33`) |
| Hostile-text tests | `frontend/src` tests: `<script\|onerror\|xss\|inject\|javascript:` | 0 XSS regression tests (csp.test.ts only) |
| Secrets | `git grep` tracked + `git log --all -p -- . ':!pnpm-lock.yaml'` for token/URL/key/private-key patterns; `.env` history names | only placeholders/test/local-compose/public demo; no tracked `.env` ever |
| Secrets in artifacts | `git ls-files` for `dist/\|coverage/\|*.map\|playwright-report\|test-results`; find maps in local `frontend/dist` | 0 tracked build/coverage/map files; 0 maps in dist; screenshots baseline PNGs tracked only |
| CORS library behavior | `node_modules/.pnpm/cors@2.8.6/node_modules/cors/lib/index.js:19-33,55-64,85-90` | exact array match, no credentials header unless set |

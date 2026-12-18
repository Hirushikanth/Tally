# Security Policy

## Reporting a vulnerability

Please report security issues privately — **do not open a public issue**.

- **Email/GitHub security advisory:** open a
  [private vulnerability report](https://github.com/Hirushikanth/Tally/security/advisories/new)
  on GitHub. Include:
  - affected endpoint / file / component,
  - a minimal reproduction, and
  - suspected impact.
- **Encrypted details are not required**, but if you send secrets or a PoC,
  prefer the private channel over email.

You can expect an initial reply within 3 business days and a fix strategy
shortly after.

## Reporting obligations

- Never put real credentials, tokens, or a populated `.env` in an issue, PR,
  log, or gist.
- When reporting a suspected leak, reference the exact repo and the advice
  above; secrets in the live environment are rotated, not cleaned in place.

## Supported / maintained

| Environment | Status |
|---|---|
| `main` (production) | Supported — releases are cut from here |

Production runs from `main`. Older tags are not patched individually.

## Preferred fix path

1. A private report → a fix on `main` → a patch release.
2. The patch ships through the same pipeline (CI → deploy) the rest of the
   releases do.

## Recovery flow and accepted enumeration (D6)

Password recovery uses per-account security questions:

- Verification requires **all** stored security questions for the account.
  Partial answer sets, duplicate question IDs, and extra/unknown IDs are
  rejected, and answers are compared against the complete stored set (failed
  verification returns `401`).
- Password reset tokens are single-use and consumed atomically, so a token
  succeeds exactly once even under concurrent redemption.
- Public recovery endpoints (`/auth/forgot-password`,
  `/auth/verify-answers`, `/auth/reset-password`) do not trigger the frontend
  session-expiry redirect; failed verification is shown inline on the recovery
  page.

**Accepted trade-off:** `POST /auth/forgot-password` intentionally returns
`{ found, questions }` so an existing account receives its real recovery
question text and an unknown email receives `{ found: false, questions: [] }`.
This means unauthenticated callers can probe account existence and read
security-question text. That enumeration/disclosure is accepted in
[Decision D6](docs/DECISIONS.md) to keep the recovery UX usable; do not describe
these responses as hiding account existence.

Adding a member (`POST /trips/:tripId/members`, trip `ADMIN` or above) returns
a uniform failure message for unknown accounts and existing active members.
A successful add still proves account existence; this is accepted as lower risk
because the route is restricted to trip admins (D6).

## Public demo account (L-3)

Tally publishes a public, read-only demo account (`demo@tally.app`) with a
documented default password and recovery answers. **Accepted trade-off:** these
credentials are public by design and non-production — they are not secrets and
should not be reported as leaked. The account holds no sensitive data, and its
only trip is archived (`ARCHIVED`), so archived read-only enforcement (D4)
removes every write surface even for the logged-in demo user; production auth
rate limiting still applies. The recovery answers are also public so a changed
password can be restored through the normal recovery flow. See
[docs/operations/DEMO.md](docs/operations/DEMO.md) for the seed runbook and the
full trade-off record.

## Refresh-token rotation and replay grace (P1.2E)

Refresh tokens rotate atomically and inherit a family id. Replaying a rotated
token outside the grace window is treated as reuse: the request returns `401`
and every active token in that family is revoked. A duplicate refresh arriving
within the configurable grace window (`REFRESH_REPLAY_GRACE_MS`, default
`10000` ms) is rejected with `401` **without** revoking the family, so a
concurrent or retried refresh (for example, two tabs racing) cannot invalidate
the winning child token. The replayed old token remains unusable.

Only recently rotated tokens (a token with `replacedByTokenId` set) receive
this grace. Tokens revoked by logout or password change/reset have no
replacement token and are rejected immediately; tokens in an already-revoked
family remain unusable. Setting `REFRESH_REPLAY_GRACE_MS=0` disables the grace
window and revokes the family on every rotated-token replay.

## Rate limiting and production configuration (P1.3B)

- **Global throttler:** 100 requests/min per client bucket; disabled only when
  `NODE_ENV=test` so e2e suites run fast. Active in development and production;
  `/health` is skipped with `@SkipThrottle()`.
- **Auth-specific throttler:** production-only brute-force protection for
  `AuthController` — 5/min on register/login/recovery/change-password routes and
  20/min on refresh/logout. Outside production (`development`, `test`) this
  bucket is skipped, while the global throttler remains active outside test.
- **Production `NODE_ENV`:** `render.yaml`, `backend/Dockerfile`, and
  `docker-compose.yml` set `NODE_ENV=production`; this is required for the
  auth-specific limits to apply. Config files are checked by
  `backend/tests/ops-config.spec.ts`, and behavior in production vs
  non-production is exercised by `backend/tests/throttling.e2e-spec.ts`.
- **Per-instance storage:** throttling uses in-memory storage inside each API
  process. Limits are enforced per instance and are not shared across replicas;
  scaling the API horizontally requires a shared `ThrottlerStorage` backend
  (for example Redis). Without it, the effective limit multiplies by the number
  of instances.

## Append-only ledger enforcement (D1)

`Posting` and `BusinessEvent` immutability is guaranteed by the
`BEFORE UPDATE OR DELETE` append-only triggers, which apply to every database
connection including the table owner and superuser. When a restricted
`app_runtime` role exists, a separate conditional migration additionally
revokes `UPDATE`/`DELETE` on both tables from `app_runtime` as defense in
depth; if the role is absent the migration no-ops. The triggers remain the
official enforcement mechanism. Production role/grant verification (in the
Neon SQL editor, query `pg_roles` and
`information_schema.role_table_grants`; `\du`/`\dp` meta-commands are
unavailable there, and confirm the runtime URL does not use the owner role) is
a manual D1 operating check documented in
[docs/DECISIONS.md](docs/DECISIONS.md) and `docs/operations/DEPLOYMENT.md`.

## Agent and automation access (SEC-16)

AI agents and automation may hold repository read/write access, but they
never hold unilateral authority over durable or production-affecting actions:

- **Confirmation gates.** An agent or automated tool must never commit, push,
  merge, tag, deploy, or run a shared-database migration without explicit
  maintainer confirmation for that specific action each time. Preparing a
  branch, diff, or plan is fine; executing the gate is not.
- **Signed, unattributed history.** Commits are SSH-signed and carry no
  AI/tool attribution. Signing and merge gates are never bypassed.
- **Merge-gated CI.** CI stays merge-gated: workflows run on pushes to `main`
  and deliberate `workflow_dispatch` only — there is no `pull_request`
  trigger. Production deploys follow exactly one pipeline
  (`.github/workflows/deploy.yml`): owner-connection migrations first, then
  the Render API trigger/health, then the Vercel SPA, then the live smoke
  journey. Render's branch-push `autoDeploy` stays off (`render.yaml`) so a
  push cannot race the migration step.
- **No destructive production testing.** Do not test against production with
  fake outages, failure endpoints, brute forcing, or real-user data.
- **Append-only journal.** `BusinessEvent` and `Posting` rows are never edited
  or deleted; see "Append-only ledger enforcement (D1)" above and
  [docs/DECISIONS.md](docs/DECISIONS.md) D1.

Deliberate trade-offs (recovery-flow enumeration, the public demo account, and
`localStorage` tokens) are recorded in the sections above and in
[docs/DECISIONS.md](docs/DECISIONS.md); this section cross-references them
rather than restating them.

**Maintainer-owned provider checks:** some controls live outside the repository
and cannot be proven from source alone. The maintainer verifies them in the
provider consoles: GitHub branch protection on `main` plus a protected GitHub
Environment for production deploys (required reviewers/approvals); GitHub
secret scanning (and push protection); and Render, Vercel, Neon, and Sentry
console settings (environment variables/secrets, deploy triggers, database
roles/backups, DSN and alert configuration).

## Content Security Policy and browser token storage (P1.3A)

The SPA sends a strict `Content-Security-Policy` header from both deployment
targets (`frontend/vercel.json` and `frontend/nginx/default.conf.template`),
plus `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer` on
every SPA response. The policies and companion headers are kept identical and
are checked by `frontend/src/lib/csp.test.ts`.

Key choices and trade-offs:

- **No inline scripts.** `script-src 'self'` is used without `'unsafe-inline'`
  or `'unsafe-eval'`. The pre-paint theme script is an external same-origin
  file (`frontend/public/theme-init.js`, served as `/theme-init.js`) loaded
  synchronously in `<head>` so it still applies the saved/OS theme before first
  paint without a flash.
- **Styles are split deliberately.** `style-src 'self'` allows same-origin
  stylesheets and blocks inline `<style>` elements; `style-src-attr
  'unsafe-inline'` is allowed because the React UI uses inline `style` props
  and the theme script sets `document.documentElement.style.colorScheme`.
  This is narrower than `style-src 'unsafe-inline'`, but injected style
  attributes would still be possible if an XSS bug existed; script execution
  remains disallowed.
- **Self-hosted assets and API.** `img-src 'self' data:`, `font-src 'self'`,
  and `connect-src 'self'` cover self-hosted fonts/icons and the same-origin
  `/api` proxy/rewrite. If `VITE_API_URL` is configured to a cross-origin API,
  add that origin to `connect-src` in both deployment configs.
- **Optional Sentry.** `connect-src` includes Sentry ingest wildcards
  (`https://*.ingest.sentry.io`, `https://*.ingest.us.sentry.io`,
  `https://*.ingest.de.sentry.io`, `https://*.ingest.eu.sentry.io`) so a
  build-time `VITE_SENTRY_DSN` works without editing static headers. If a
  self-hosted or different-region Sentry endpoint is used, replace these with
  the DSN's exact ingest origin in both configs.
- **Hardening directives.** `default-src 'self'`, `object-src 'none'`,
  `frame-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and
  `frame-ancestors 'none'` are set. `upgrade-insecure-requests` is omitted so
  the same nginx template works for local HTTP Docker smoke tests.
- **nginx inheritance gotcha.** Because a location-level `add_header` stops
  inheritance of server-level `add_header` directives, the CSP header is
  repeated alongside `Cache-Control` in the `/assets/`, static-file, and SPA
  fallback locations.

**`localStorage` token trade-off:** auth tokens remain in `localStorage` and
are readable by JavaScript. CSP reduces the impact of many XSS injection
attempts (no inline scripts, no third-party/eval script origins), but it does
**not** make `localStorage` equivalent to `httpOnly` cookies: if an attacker
achieves script execution in the app origin, or a same-origin dependency is
compromised, tokens can still be read or exfiltrated to an allowed origin.
Moving session tokens to `httpOnly` cookies remains a longer-term hardening
option.

### Header smoke checks

```bash
# Vercel SPA or local nginx compose
curl -sI https://<spa-origin>/ | grep -iE '^(content-security-policy|x-content-type-options|referrer-policy):'
curl -sI localhost:8080/theme-init.js | grep -iE '^(content-security-policy|x-content-type-options|referrer-policy):'
ASSET=$(curl -s localhost:8080/ | grep -o '/assets/[^"]*\.js' | head -1)
curl -sI "localhost:8080$ASSET" | grep -iE '^(content-security-policy|x-content-type-options|referrer-policy):'
```

## Hardening context

For what the project does about attacks, see `docs/archive/planning/PRODUCTION_HARDENING.md`
(Helmet/CORS/rate limiting/Prisma error mapping, refresh-token rotation,
DB-enforced financial invariants). For the invariants themselves, see
`docs/accounting/ACCOUNTING.md`. Deliberate trade-offs and divergences are
recorded in [docs/DECISIONS.md](docs/DECISIONS.md).
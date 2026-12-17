# Deployment

Reproducible production deployment for the Tally stack. A fresh engineer should
be able to stand up the whole stack in under an hour using this document.

## Topology

**Recommended (zero-ops SPA):**

| Component | Host | Notes |
|---|---|---|
| SPA (Vite/React) | Vercel | `frontend/vercel.json` rewrites `/api/*` to the API and falls back unknown paths to `index.html` |
| API (NestJS) | Render | `render.yaml` blueprint, `node dist/main` |
| Postgres | Neon | pooled URL for runtime, owner URL for migrations |

**Alternative (fully self-hosted):** run everything in containers with the
provided `docker-compose.yml` (or deploy the two images anywhere Docker runs).
The nginx container serves the SPA and proxies `/api/*` to the API on the same
origin, so no CORS configuration is needed in this topology.

The hosted topology uses CI/CD (`.github/workflows/deploy.yml`), which runs
migrations before releasing; the self-hosted compose stack mirrors that
ordering with its `migrate` service. Builds and the API runtime use Node 24
(`.nvmrc`, root `engines.node` `>=24`, workflows `node-version: 24`, and
`node:24-alpine` Docker stages).

## Cold starts (free tier)

The hosted API runs on Render's free tier, which spins the service down after
inactivity. The first request after idle wakes it up and can take **30–60
seconds** to complete.

The SPA watches in-flight API requests and, after ~8 seconds, shows a small
dismissible notice ("Tally's free server may be waking up — this can take up to
a minute. Hang tight or try again shortly."). The request keeps running, the
page stays usable, and the notice clears automatically once the slow request
finishes. Waiting and retrying both work: the request resolves when the server
is awake, or the user can retry shortly if it does not.

To remove the wait, run the API on an always-on instance (an upgraded Render
plan, or the self-hosted Docker topology above), which does not spin down. No
warm-up ping automation is used (decision L-2).

## Public demo account

The seeded read-only demo account and its seed/additive-reset procedure are
documented in [DEMO.md](DEMO.md).

## Environment variables

### Backend (`backend/.env.example` — canonical)

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Postgres URL. In production: Neon **pooled** URL with the restricted `app_runtime` role (`?sslmode=require`; host `<project>-pooler.neon.tech`). |
| `JWT_SECRET` | yes | `openssl rand -base64 48`. Must be ≥ 32 chars when `NODE_ENV=production` (the app refuses to boot otherwise). |
| `NODE_ENV` | no | `development` / `test` / `production`. Default `development`. The Render blueprint, backend Docker image, and compose backend service set `production`. Required in production for auth-specific rate limiting; the global throttler is disabled only in `test`. |
| `PORT` | no | Default `3000`. |
| `JWT_EXPIRES_IN` | no | Default `15m`. |
| `REFRESH_TOKEN_EXPIRES_IN` | no | Default `30d`. |
| `REFRESH_REPLAY_GRACE_MS` | no | Replay grace window in milliseconds for a recently rotated refresh token. Default `10000`. A duplicate/replay inside the window returns `401` without revoking the token family, so a concurrent or retried refresh cannot invalidate the winning child; `0` disables the grace window. See [SECURITY.md](../../SECURITY.md) — "Refresh-token rotation and replay grace (P1.2E)". |
| `LOG_LEVEL` | no | `info` in production (when unset). |
| `CORS_ORIGINS` | no | Comma-separated allowlist. Only relevant when the SPA calls the API cross-origin; the nginx/Vercel topologies are same-origin. |
| `FRONTEND_URL` | no | Validated only; reserved for future use. |
| `SENTRY_DSN` | no | Sentry DSN for error reporting. Optional — unset disables Sentry entirely (the API still boots; 5xx responses just aren't reported). |

### Frontend (`frontend/.env.example`)

| Variable | Required | Notes |
|---|---|---|
| `VITE_API_URL` | no | Default `/api` (same-origin). Leave unset in production. |
| `VITE_SENTRY_DSN` | no | Sentry DSN. **Build-time only** — must be set in the Vercel project settings (or build command) *before* the build; runtime env vars on a static host do nothing. Unset → Sentry is tree-shaken out of the bundle. |

### GitHub Actions secrets (`Settings → Secrets and variables → Actions`)

| Secret | Used for |
|---|---|
| `DATABASE_URL_OWNER` | Migrations (`prisma migrate deploy`). Neon **owner** connection string, not pooled. |
| `RENDER_API_KEY` | Triggering deploys: Render dashboard → Account → API Keys. |
| `RENDER_SERVICE_ID` | The Render service id (`srv-…` from the service URL or dashboard). |
| `VERCEL_TOKEN` | Deploying the SPA (`vercel` CLI token). |
| `VERCEL_ORG_ID` | `vercel whoami` output after linking. |
| `VERCEL_PROJECT_ID` | `.vercel/project.json` after linking. |
| `API_URL` | Live smoke tests. This deployment: `https://tally-api-f95d.onrender.com`. |

## Rate limiting and instance scope

- **Global throttler:** 100 requests/min per client bucket; disabled only when
  `NODE_ENV=test` (e2e suites rely on this). It is active in development and
  production.
- **Auth-specific throttler:** 5 requests/min on auth endpoints (20/min for
  refresh/logout), enabled only when `NODE_ENV=production` and only for
  `AuthController`. In development/test this bucket is skipped; the global
  bucket still applies in development.
- **Production config check:** confirm `NODE_ENV=production` on the deployed API
  service. `render.yaml`, `backend/Dockerfile`, and `docker-compose.yml` set it;
  `backend/tests/ops-config.spec.ts` asserts those deployment files, and
  `backend/tests/throttling.e2e-spec.ts` verifies the production vs non-production
  behavior.
- **In-memory only:** throttler counters live in each API process. Rate limits
  are per instance, not shared across replicas. If the API scales horizontally,
  configure a shared `ThrottlerStorage` backend (for example Redis) so replicas
  share counters.

## One-time provisioning

### 1. Neon (Postgres)

1. Create a project (any region close to the API; free tier is fine to start).
2. Create two roles in the SQL editor (or dashboard):
   - `app_runtime` — restricted runtime role: `SELECT, INSERT, UPDATE, DELETE`
     on the app tables plus usage on sequences. Grant on the `public` schema for
     the app's tables. Append-only immutability is guaranteed by the
     `BEFORE UPDATE OR DELETE` triggers on `Posting` and `BusinessEvent`,
     including for owner/superuser connections. When `app_runtime` exists, the
     conditional migration `20261216160000_conditional_revoke_append_only_privileges`
     additionally revokes `UPDATE`/`DELETE` on those two tables from
     `app_runtime` as defense in depth; if the role is absent that migration
     no-ops and the triggers remain the guaranteed mechanism.
   - owner role — the project owner is fine for migrations.
3. Connection strings:
   - Runtime `DATABASE_URL`: pooled endpoint
     `postgresql://app_runtime:***@<project>-pooler.neon.tech/tally?sslmode=require`
   - Migrations `DATABASE_URL_OWNER`: direct/owner endpoint
     `postgresql://owner:***@ep-…amazonaws.com/tally?sslmode=require`
4. **D1 operating check (Neon):** the Neon SQL editor accepts SQL only (no
   `psql` meta-commands such as `\du` or `\dp`). Run the equivalent catalog
   queries and confirm the runtime `DATABASE_URL` uses `app_runtime` rather
   than the project owner:

   ```sql
   -- Login roles and role attributes
   SELECT rolname, rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb
   FROM pg_roles
   WHERE rolname NOT LIKE 'pg_%'
   ORDER BY rolname;

   -- Table privileges by grantee
   SELECT grantee, table_name,
          string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
   FROM information_schema.role_table_grants
   WHERE table_schema = 'public'
     AND grantee IN ('app_runtime', 'neondb_owner')
   GROUP BY grantee, table_name
   ORDER BY grantee, table_name;
   ```

   Confirm `app_runtime` has no `UPDATE`/`DELETE` on `"Posting"` or
   `"BusinessEvent"` (append-only tables are `INSERT, SELECT` only) while
   retaining CRUD on the mutable app tables. Migration success alone does not
   verify production role grants; record this manual check at deploy time.
5. Backups: Neon PITR is enabled by default and the restore history window is
   set by the plan tier (6 hours on the Free plan) — see Backups below.

### 2. Render (API)

1. Create the service from the blueprint: Render dashboard → Blueprint → paste
   the contents of `render.yaml` (or `render blueprint launch`).
2. **Render now requires a payment method on file before it will create any
   service via the API** (dashboard → Billing → add a card; free-tier services
   are not charged).
3. Set the two required secrets (`sync: false` vars): `DATABASE_URL` (pooled)
   and `JWT_SECRET` (`openssl rand -base64 48`). Keep the blueprint's
   `NODE_ENV=production` — auth-specific rate limiting is disabled outside
   production.
4. Update `CORS_ORIGINS` / `FRONTEND_URL` in `render.yaml` to the SPA origin
   before the first deploy (Vercel URL, or the nginx container host if
   self-hosted).
5. Copy the service id (`srv-…`) into GitHub secret `RENDER_SERVICE_ID`.
6. Create an API key (Account settings → API keys) → GitHub secret
   `RENDER_API_KEY`.
7. First deploy: push to `main` (CI/CD) or use Dashboard → Manual Deploy.

### 3. Vercel (SPA)

1. Import the repo as a new project.
2. Framework preset: **Vite**; Root Directory: `frontend`.
3. Build settings: Build Command `pnpm build`, Output Directory `dist`
   (the commit `frontend/vercel.json` overrides the /api rewrite; the CLI
   deploy in CI/CD also uses these settings).
4. **Sentry (optional):** in Vercel → Project → Settings → Environment
   Variables, add `VITE_SENTRY_DSN` for the Production environment (Preview/
   Development optional). This is a *build-time* variable — it must exist
   before the build runs or Sentry is omitted from the bundle. A dummy value
   builds the bundle identically but sends nothing. The CSP `connect-src`
   allows the standard Sentry ingest hosts; if you use a self-hosted or
   different-region Sentry endpoint, update `connect-src` in both
   `frontend/vercel.json` and `frontend/nginx/default.conf.template`.
5. Edit `frontend/vercel.json` → replace the `destination` with your real
   Render API URL. This deployment: `https://tally-api-f95d.onrender.com/:path*`.
   Routing behavior: existing static files (assets, `theme-init.js`, favicon)
   are served first; `/api/:path*` rewrites to the API; every other unknown
   path falls back to `/index.html` for client-side routing.
6. Link locally for the CI token:
   ```
   npx vercel link
   npx vercel whoami            # VERCEL_ORG_ID + VERCEL_TOKEN
   cat .vercel/project.json     # VERCEL_PROJECT_ID
   ```
7. Set GitHub secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.

### 4. Sentry

1. Create a project at [sentry.io](https://sentry.io) for the **API** and copy
   its DSN → Render service env var `SENTRY_DSN` (or the `render.yaml`
   secret). Restart the service so it picks up the DSN; there is no
   `sentry_sdk.init` boot/startup event (the API calls `Sentry.init` without an
   explicit boot message) — verify live data flow by confirming
   transactions/errors arrive in the project's Issues and Explore views.
2. Create a second project for the **SPA** and copy its DSN → Vercel
   Production env `VITE_SENTRY_DSN` (see Vercel provisioning above), then
   redeploy.
3. Sanity-check: hit an endpoint with an invalid body while
   `NODE_ENV=production` (or trigger a frontend render error) — both should
   appear in their respective Sentry projects.

### 5. GitHub

1. Protect `main` — require pull-request review. CI runs on pushes to `main`
   and manual `workflow_dispatch`, not on pull requests; Deploy runs
   independently on `main`/dispatch. Verify CI is green before tagging or
   releasing. Adding a PR-triggered CI gate would require a workflow change.
2. Add all secrets from the table above.

## Local smoke (Docker)

```bash
docker compose up --build -d
curl -s localhost:8080/api/health        # liveness (through nginx)
curl -s localhost:8080/api/health/ready  # readiness incl. DB ping
curl -s localhost:8080/ | head           # SPA served

# CSP header on SPA HTML, static script, and hashed assets (through nginx)
curl -sI localhost:8080/ | grep -i '^content-security-policy:'
curl -sI localhost:8080/theme-init.js | grep -i '^content-security-policy:'
ASSET=$(curl -s localhost:8080/ | grep -o '/assets/[^"]*\.js' | head -1)
curl -sI "localhost:8080$ASSET" | grep -i '^content-security-policy:'
```

For Vercel, run the same header check against the deployed SPA origin:

```bash
curl -sI https://<spa-origin>/ | grep -i '^content-security-policy:'
```

The smoke journey (register → create trip → add expense → balances) can be
replayed against `localhost:8080/api`; the CI deploy workflow runs the same
journey against the live URL.

## Release flow

Every push to `main` (or manual `workflow_dispatch`) runs
`.github/workflows/deploy.yml`. Until the checked deploy secrets
(`DATABASE_URL_OWNER`, `RENDER_API_KEY`, `RENDER_SERVICE_ID`, `API_URL`) exist,
the workflow skips every deploy step with a notice. When configured it runs on
Node 24 with pnpm:

1. `prisma migrate deploy` (owner `DATABASE_URL_OWNER` connection) — schema is
   applied **before** any new code runs.
2. Render deploy triggered via the API; the workflow waits for the Render
   deploy status to become `live` (15-minute timeout), then waits for
   `/health` to return 200 (10-minute timeout).
3. SPA deployed to Vercel (`npx vercel@latest --prod --yes`).
4. Live smoke against `API_URL`: register (with security questions) → login →
   create trip → add shared expense → read ledger balances.

If a migration needs a manual step (data backfill, destructive change), split
it into its own migration and run the backfill as part of the PR that adds it;
do not rely on the automatic flow for anything interactive.

## Rollback

| Layer | Action |
|---|---|
| API | Render dashboard → service → deploys → **Deploy** on the previous successful deploy. Code and migrations are independent: an old image can run against a new schema as long as the change is additive. |
| SPA | Vercel dashboard → Deployments → previous deployment → Promote. |
| DB | `prisma migrate resolve --rolled-back <migration>` to mark a failed migration, then re-run. For data loss: Neon → **Branches → Create branch → Branch data and schema from a past point in time** (within the plan's restore window) to create a restored branch, verify it, then repoint `DATABASE_URL`. The dashboard's **Restore** dialog restores `production` **in place** and does not create a new branch. |

Order matters for rollback: never roll back the database first if the old API
code predates a migration — roll back API/SPA, then the DB if required.

## Backups

**Neon PITR is the primary backup** — every Neon project enables Point-in-Time
Recovery by default, and the restore history window is set by the plan tier:
**6 hours on the Free plan** (24h–30d on paid plans; verify the current window
in Neon's Backup & Restore view). This covers both schema disasters and small
data-loss windows:

| Layer | What it protects | How |
|---|---|---|
| PITR | Any data loss / bad migration within the plan's restore window | Neon dashboard → **Branches → Create branch → Branch data and schema from a past point in time**; pick a timestamp and create a throwaway branch, verify, then repoint `DATABASE_URL` (or promote) once ready. The dashboard's **Restore** dialog restores the `production` branch **in place** (renaming the current branch to `production_old_<timestamp>`) and does **not** create a new branch. |
| Weekly snapshot | Baseline beyond the PITR window; disaster recovery | Manual maintainer action: Neon dashboard → **Backup & Restore → Create snapshot** from the `production` branch, then rename it `weekly-YYYY-MM-DD`. A snapshot is a snapshot object, not a branch with compute (it is not listed on the Branches page). The Free plan allows **one manual snapshot and no scheduled snapshots**; rotate it weekly by deleting the old snapshot and creating the new one. On a plan with more capacity keep more, or export via `pg_dump` if off-platform storage is required. |
| CI smoke | Detection of silently-broken restores | The `deploy.yml` smoke journey runs against the live DB on every deploy — a corrupted backup is only caught by a restore drill, so treat the quarterly drill below as mandatory. |

Operational schedule (add to your calendar / runbook):

- **Daily** — no action needed (PITR runs automatically within the plan's restore window).
- **Weekly (Mon)** — manual snapshot rotation: delete the old manual snapshot
  and create a new snapshot from the `production` branch, named
  `weekly-YYYY-MM-DD`. Free plan: one manual snapshot, no schedules (scheduled
  snapshots require a paid plan), so the old snapshot must be replaced.
- **Quarterly** — restore drill: restore the latest snapshot or a past point in
  time to a throwaway branch via **Branches → Create branch → Branch data and
  schema from a past point in time**, run `prisma migrate deploy` (expect no
  pending migrations) and a read smoke against it, delete the branch. This
  proves the backups actually restore (and exercises the runbook for a real
  incident).

A restore should be a *new branch* — the live database is never overwritten
until you promote the restored branch or repoint `DATABASE_URL`, so a botched
restore cannot damage production. The dashboard's in-place **Restore** instead
replaces `production` with the restored state (keeping the previous branch as
`production_old_<timestamp>`), so prefer Create branch until you are ready to
cut over.

## Health & observability

- `GET /health` — liveness (no dependencies).
- `GET /health/ready` — readiness (pings Postgres).
- Structured JSON logs (pino); `x-request-id` is echoed on responses so logs
  can be correlated with a request.
- Render: service healthchecks hit `/health`; view logs via the dashboard.
- **Sentry** (optional): uncaught exceptions, unhandled promise rejections,
  and every 5xx response are reported when `SENTRY_DSN` is set; frontend
  render errors are reported via `VITE_SENTRY_DSN`. Unset = disabled (no-op),
  so local development and CI stay quiet.

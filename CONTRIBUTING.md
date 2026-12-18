# Contributing to Tally

Thanks for wanting to help. Tally is a small monorepo — `backend/` (NestJS +
Prisma) and `frontend/` (React + Vite). Everything below reflects how the repo
is actually maintained.

## Requirements

- Node 24 (`nvm use` — `.nvmrc` is committed)
- pnpm 10 (`corepack enable`; the `packageManager` field pins the exact version)
- A local Postgres for the backend test suites and dev server

## Quick start

```bash
corepack enable
pnpm install
cp backend/.env.example backend/.env        # then fill DATABASE_URL / JWT_SECRET
pnpm dev                                     # backend :3000 + frontend :5173

pnpm --filter backend exec prisma migrate dev
```

## Commands that must stay green

| Command | What it runs |
|---|---|
| `pnpm lint` | ESLint (backend) + oxlint (frontend) |
| `pnpm test` | All workspace tests: backend posting engine + integration + e2e and frontend Vitest |
| `pnpm --filter frontend test` | Frontend unit + a11y suites |
| `pnpm --filter frontend test:coverage` | Coverage gate (thresholds in `vitest.config.ts`) |
| `pnpm --filter frontend build` | Type-check + production build |
| `pnpm --filter frontend check:bundle` | JS bundle budgets (H9) |
| `pnpm --filter frontend e2e` | Playwright Tier 1 visual snapshots + real-browser axe (API-mocked production build; separate from backend/DB) |
| `pnpm --filter frontend e2e:a11y` | Real-browser axe scans only |
| `pnpm --filter frontend e2e:update` | Regenerate visual baselines for the current OS (intentional visual changes only) |
| `pnpm audit --prod` | No known vulnerable production deps |

Playwright uses dev-only dependencies (`@playwright/test`,
`@axe-core/playwright`) and Chromium; install it once with
`pnpm --filter frontend exec playwright install --with-deps chromium`. E2E tests
serve the production build via `vite preview` and mock every `/api/**` request,
so no backend or database is needed.

CI (`.github/workflows/ci.yml`) runs lint, tests, builds, and bundle checks on
pushes to `main` and manual `workflow_dispatch`; it does not run on pull
requests. Run the relevant suites locally before opening a PR. Deploys run
independently on `main`/dispatch (`.github/workflows/deploy.yml`); verify CI is
green before tagging or releasing.

The separate `.github/workflows/visual.yml` is **manual-only**
(`workflow_dispatch`, optional `update_snapshots` input), read-only, and
non-blocking. It never commits or pushes snapshots: `update_snapshots: true`
runs `e2e:update` and uploads the generated Linux baselines as an artifact for
a human-signed commit; normal runs upload the HTML report/diffs. GitHub only
allows dispatching a `workflow_dispatch` workflow that exists on the default
branch, so it becomes dispatchable once this workflow is on `main`. See
[D8](docs/DECISIONS.md) and the
[Phase 4 plan](docs/archive/planning/PHASE4_FRONTEND_FINISH_PLAN.md).

### Visual regression snapshots

- Baselines are platform-suffixed under
  `frontend/e2e/__screenshots__/{platform}/{projectName}/`: `linux/` is
  canonical for the Ubuntu CI runner, `darwin/` supports local macOS
  development. Font/anti-aliasing rasterization differs by OS, so both sets
  are committed.
- **Do not hand-edit snapshots or run `e2e:update` casually.** For an
  intentional visual change, regenerate Linux baselines via the manual Visual
  regression workflow (`workflow_dispatch`, `update_snapshots: true`) and
  download/commit the `visual-snapshots-linux` artifact in a human-signed
  commit; regenerate `darwin/` locally with
  `pnpm --filter frontend e2e:update` and commit both platform sets together.
  Review the diff PNGs before committing.
- Tier 1 currently covers 390/820/1440 × light/dark core views (64 view states
  per platform); extra widths/states are deferred Tier 2 work.

## How to contribute

1. Branch off `main`: `git checkout -b fix/your-change`.
2. Make the change with tests where it touches behavior.
3. Run the relevant suite locally (don't rely on CI alone).
4. Open a PR. The template is in `.github/PULL_REQUEST_TEMPLATE.md`.
5. Keep the change small and reviewable; prefer multiple PRs over one big one.

## Automation and agent contributions

Automated tools and AI agents may read and write the repository, but
maintainers own every gate:

- **Confirmation gates.** An agent may prepare a branch, commit, PR, or
  migration/deploy plan, but never execute a commit, push, merge, tag,
  production deploy, or shared-database migration without explicit maintainer
  confirmation for that specific action each time.
- **Review and signing.** Automated changes go through the same PR review and
  green CI as any other change. Commits are SSH-signed and carry no AI/tool
  attribution; do not bypass signing or merge gates.
- **Merge-gated CI.** Workflows run on pushes to `main` and deliberate
  `workflow_dispatch` only (no `pull_request` trigger). Production deploys
  follow exactly one pipeline — `.github/workflows/deploy.yml`:
  owner-connection migrate → Render API trigger → Vercel — and Render's
  branch-push `autoDeploy` stays off.
- **No destructive production testing.** Do not test against production with
  fake outages, failure endpoints, brute forcing, or real-user data.
- **Append-only data.** Never edit or delete `BusinessEvent`/`Posting` rows;
  see [SECURITY.md](SECURITY.md) and [docs/DECISIONS.md](docs/DECISIONS.md) D1.

Provider-side controls remain maintainer-owned and cannot be proven from the
repo alone: GitHub branch protection on `main` and a protected GitHub
Environment for production deploys, GitHub secret scanning, and
Render/Vercel/Neon/Sentry console settings (secrets/env vars, deploy triggers,
database roles/backups, DSNs). Maintainers verify these in the provider
consoles.

## Commit messages

Conventional-style prefixes, matching existing history:
`feat:`, `fix:`, `perf:`, `test:`, `a11y:`, `docs:`, `chore:`, `ci:`,
`ops:`, `infra:`. Example: `fix: reject duplicate email registration with 409`.

## Rules for `main`

- Deploys to production are triggered by pushes to `main` — see
  `.github/workflows/deploy.yml`. Be deliberate; every merge ships.
- Migrations are applied by the pipeline with the **owner** DB connection
  before the API deploys. Never write data-mutating logic that bypasses the
  posting engine or the DB-invariant triggers (see `docs/accounting/ACCOUNTING.md`).
- Add a picture to the release milestone, not to `main`.

## Gotchas

- `prisma generate` updates `node_modules/.prisma` — run it after adding a
  model, or lint/typecheck will fail on unresolved Prisma types.
- The frontend is the gate for bundle size and a11y. The backend is the gate
  for accounting correctness. Respect both.
- Never commit secrets or a real `.env`. Only the `.env.example` variants are
  tracked.
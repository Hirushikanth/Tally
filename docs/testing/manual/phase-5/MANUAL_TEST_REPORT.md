# Manual Test Report — Tally Phase 5 (Launch Readiness)

**Plan:** [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md)
**Build under test (live):** deployed v1.1.0 stack — **not yet released**;
live cases are PENDING until WP3.
**WP0 baseline build:** local `feat/phase5-launch-readiness` from `Dev` at
`1507279` (local only; not live verification).
**Date started:** 2026-12-17.
**Date executed:** baseline local gates 2026-12-17; live verification
**not yet executed**.
**Tester:** agent (baseline local gates; live automation pending) and
maintainer (screen-reader/device cases pending).
**Verdict:** **PENDING** — no live case has been executed or ticked.

## Environment (WP0 baseline)

| Item | Value |
|---|---|
| OS | macOS (darwin) |
| Node | v24.22.1 (`.nvmrc` = 24) |
| pnpm | 10.33.2 |
| Database | local PostgreSQL 16 on `localhost:5432`, database `tally_dev` |
| Live stack | not verified in WP0; v1.0.0 still deployed until WP3 release merge |

## Baseline (WP0) — local evidence only

Recorded in [README.md](README.md) on 2026-12-17. **These are local results,
not live verification.**

| Gate | Result |
|---|---|
| `pnpm install --frozen-lockfile` | pass |
| `pnpm lint` | pass |
| Backend posting-engine | 7 suites / 104 tests passed |
| Backend integration (real PostgreSQL) | 4 suites / 85 tests passed |
| Backend e2e (real PostgreSQL) | 5 suites / 59 tests passed |
| Monorepo `pnpm test` | pass — backend all suites + frontend 54 files / 397 tests passed |
| `pnpm --filter frontend test:coverage` | 54 files / 397 tests passed; 94.2% stmts / 89.89% branch / 97.16% funcs / 96.61% lines (thresholds 40/40/40/30) |
| `pnpm --filter frontend build` | pass |
| `pnpm --filter frontend check:bundle` | pass — 550 kB raw printed (562,728 bytes = 549.54 KiB; warn >550 kB, fail >700 kB) / 103.4 kB gzip initial (warn >130, fail >160) |
| `pnpm --filter frontend e2e` (Playwright) | 128 passed / 16 skipped on macOS |
| `pnpm --filter backend exec prisma migrate status` | 13 migrations found; schema up to date |
| Local Docker Compose smoke | pass — health 200, ready 200 (DB up), SPA served, identical strict CSP on `/`, `/theme-init.js`, hashed asset; stack down afterwards |

## Results — Live API & security spot checks (A.1)

| ID | Scope | Result | Evidence / notes |
|---|---|---|---|
| LQ-01 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-02 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-03 | LIVE + LOCAL | **PENDING** | Local nginx CSP baseline passed in WP0 (identical strict policy on `/`, `/theme-init.js`, `/assets/index-CxxrWjf_.js`); live Vercel CSP smoke pending |
| LQ-04 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-05 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-06 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-07 | LIVE | **PENDING** | Live execution in WP3 |

## Results — Live browser journey (A.2)

| ID | Scope | Result | Evidence / notes |
|---|---|---|---|
| LQ-08 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-09 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-10 | LIVE | **PENDING** | Depends on WP3 demo seed against production |
| LQ-11 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-12 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-13 | LIVE | **PENDING** | Depends on WP1 cold-start notice being deployed |
| LQ-14 | LIVE | **PENDING** | Automated live pass plus maintainer device checks below |
| LQ-15 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-16 | LIVE | **PENDING** | Live execution in WP3 |
| LQ-17 | LOCAL | **PENDING** | Local stack only (backend stopped); intentionally not against production |

## Results — Maintainer human checks (A.3 / L-5)

| ID | Scope | Result | Evidence / notes |
|---|---|---|---|
| SR-01 | MAINTAINER | **PENDING** | Maintainer run on deployed app |
| SR-02 | MAINTAINER | **PENDING** | Maintainer run on deployed app |
| SR-03 | MAINTAINER | **PENDING** | Maintainer run on deployed app |
| SR-04 | MAINTAINER | **PENDING** | Maintainer run on deployed app |
| SR-05 | MAINTAINER | **PENDING** | Maintainer run on deployed app |
| VC-07 | MAINTAINER | **PENDING** | Real phone / iOS Safari |
| VC-08 | MAINTAINER | **PENDING** | Real notched landscape device |
| VC-09 | MAINTAINER | **PENDING** | Real iOS Safari |
| N-07 | MAINTAINER | **PENDING** | 844×390 landscape confirmation on real device |

## Findings summary

No Phase 5 findings logged yet. Live verification is pending; WP0 local gates
were all green. Log any defect in [FIX_PLAN.md](FIX_PLAN.md).

## Re-test log

_None yet._ Append dated re-tests after fixes and pipeline re-deploy.

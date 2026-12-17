# Phase 5 Manual Verification — Fix Plan

**Source:** [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) and live verification
in Phase 5 WP3–WP4.
**Build tested:** deployed v1.1.0 stack (pending release); WP0 baseline local
on `feat/phase5-launch-readiness` from `Dev` at `1507279`.
**Branch:** `feat/phase5-launch-readiness`.
**Status:** empty — no findings logged yet. WP0 baseline gates were all green
locally; live verification has not been executed.

## Findings

| ID | Severity | Related case | Finding | Owner | Status |
|---|---|---|---|---|---|
| — | — | — | No findings logged | — | — |

## Decisions recorded

_None yet._ Record any accepted trade-off or deferral here with a reason and
owner.

## Deferred / follow-ups

Post-release dependency advisories deferred by the pre-deploy Stage A patch
(2026-12-17; see [README.md](README.md) for the audit evidence):

1. **`zod` v4 migration — GHSA-mrhx-c7xc-m3w5** (high; `backend>zod`, currently
   `3.25.76`, fixed in `>=4.6.6`). Deferred because zod v4 is a breaking major
   migration across backend startup config validation and frontend form
   schemas. Not runtime-reachable as an attack vector: backend validates
   trusted env vars at startup and frontend validation is client-side.
   **Long-term fix:** migrate backend and frontend to zod v4 in a dedicated
   change, verify schemas/error handling, then bump to `>=4.6.6`.
2. **`deepmerge-ts` — GHSA-ggr8-5vv4-36mx** (high; `backend>prisma>@prisma/config>deepmerge-ts`,
   currently `7.1.5`, fixed in `>=8.0.0`). Deferred because it is exact-pinned
   by Prisma under `@prisma/config` (CLI/config-time only, never loaded by the
   server runtime). **Long-term fix:** revisit when Prisma updates its
   `@prisma/config` pins (or on the next Prisma upgrade); do not force a major
   override.
3. **`effect` — GHSA-7589-6fvf-x4pw** (high; `backend>prisma>@prisma/config>effect`,
   currently `3.21.0`, fixed in `>=3.22.1`). Deferred because it is
   exact-pinned by Prisma under `@prisma/config` (CLI/config-time only, never
   loaded by the server runtime). **Long-term fix:** revisit when Prisma
   updates its `@prisma/config` pins (or on the next Prisma upgrade); do not
   force an override.

## Re-test criteria

For each finding fixed: state the commit, the exact re-test performed against
the appropriate stack (local for local cases, deployed v1.1.0 for live cases),
the date, and the evidence. Blockers must be fixed and re-deployed through
`deploy.yml` before the `v1.1.0` tag.

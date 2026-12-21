# WP4 — Correct Caching for Stable Data and Static Assets: Evidence Record (Tally v1.2)

> **Status:** COMPLETED — 2026-12-21. WP4 of
> [docs/v1.2-plan.md](../../../v1.2-plan.md) §4. Every result below comes from
> an actual local command or run; nothing is inferred or pre-filled. No
> production/shared database, backend source, or deployed Vercel/nginx service
> was contacted. Evidence kinds: **local** (production Vite build + preview
> against the deterministic API fixture and Vitest/jsdom) and **automated**
> (Vitest, Playwright, TypeScript, oxlint, static header-parity tests, bundle
> checker). No **emulated** performance metrics and no **live** or
> **provider-console** evidence are part of this record. Live deployed static
> cache-header verification is explicitly **DEFERRED to WP7** and is not
> checked here. No tokens, passwords, or secrets are recorded.

## 1. State, preconditions, and working tree

### 1.1 Preconditions (actual results)

| Check | Command | Observed result |
|---|---|---|
| Branch | `git branch --show-current` | `feat/v1.2` |
| Branch tip | `git rev-parse HEAD` | `b3c5e7a6db920df6a6fa5a66d2c3784dc7006962` (`b3c5e7a`) |
| Working tree at WP4 start | `git status --short` | clean before WP4 edits |
| Node | `node -v` with `~/.nvm/versions/node/v24.22.1/bin` first on `PATH` | `v24.22.1` |
| Package manager | `pnpm -v` | `10.33.2` |
| Working tree at close | `git status --short` | only the WP4 changes listed below; nothing staged/committed |

All WP4 changes are **uncommitted**: no `git add`, `git commit`, or `git push`
was run. No dependency was added. No backend or database file was touched. No
change was made to CSP or the existing companion security headers.
`docs/v1.2-plan.md`, the release evidence README, and the existing WP0–WP3
evidence records were **not** edited; the WP4 checkbox lines in
`docs/v1.2-plan.md` therefore remain unchecked by design.

### 1.2 Files created/modified (all uncommitted)

**Created (5 implementation/test files + this record):**

| Path | Change |
|---|---|
| `frontend/src/lib/queryKeys.ts` | new single source of truth for every query key factory + `DEFAULT_EVENT_PAGE_SIZE` |
| `frontend/src/lib/queryKeys.test.ts` | new key-shape tests + static scan forbidding inline query-key literals |
| `frontend/src/lib/queryClient.test.ts` | new default-client policy tests (2 min default, `refetchOnWindowFocus: false`, retry, TTL constants) |
| `frontend/src/hooks/cachePolicy.test.tsx` | new per-resource TTL, remount zero-GET, and mutation-refresh tests with an app-like default client |
| `frontend/e2e/cache-policy.spec.ts` | new browser proofs: repeat navigation, archived reads, event/member invalidation, cross-account, reload, forced 401 |
| `docs/testing/manual/v1.2-release/WP4_CACHE_EVIDENCE.md` | this evidence record |

**Modified (20 files):**

| Path | Change |
|---|---|
| `frontend/src/lib/queryClient.ts` | `CACHE_TTL` constants; default staleTime references the constant (still 2 min) |
| `frontend/src/hooks/useTrips.ts` | centralized keys; 5 min stale / 30 min gc on list + detail; precise create/archive invalidation |
| `frontend/src/hooks/useMembers.ts` | centralized keys; 10 min stale / 60 min gc; single `useInvalidateAfterMemberMutation` helper |
| `frontend/src/hooks/useEvents.ts` | centralized keys; shared mutation invalidation adds `trips.lists()` + exact `trips.detail` + `ledger.all` |
| `frontend/src/hooks/useLedger.ts` | centralized keys; 30s balance polling and short defaults unchanged |
| `frontend/src/hooks/useSettlements.ts` | centralized keys; no TTL change |
| `frontend/src/pages/settings/SettingsPage.tsx` | stray inline `['security-questions']` replaced by `queryKeys.auth.securityQuestions()` |
| `frontend/vercel.json` | 5 route-specific `Cache-Control` entries; existing `/(.*)` security block untouched |
| `frontend/src/lib/csp.test.ts` | 3 new cache-policy/nginx-parity tests (existing 4 CSP/security tests kept) |
| `frontend/src/test/testUtils.tsx` | `cacheOptions()` test helper for reading resolved TanStack options |
| `frontend/e2e/fixtures/api.ts` | typed `GET /api/trips` list fixture as `TripListItem[]` |
| `frontend/e2e/fixtures/session.ts` | seed persisted auth only on the initial document (preserve app-written auth across reload/logout/401 navigations) |
| `frontend/src/hooks/useTrips.test.tsx` | centralized key assertions; TTL + invalidation tests updated |
| `frontend/src/hooks/useMembers.test.tsx` | centralized key assertions; TTL + helper invalidation tests updated |
| `frontend/src/hooks/useEvents.test.ts` | centralized key assertions; mutation invalidation asserts `trips.lists()` + exact `trips.detail` + `ledger.all` |
| `frontend/src/store/auth.store.test.ts` | cache-clear tests use centralized keys + cross-account case under WP4 keys |
| `frontend/src/api/client.test.ts` | forced-401 test asserts cache emptied under WP4 keys |
| `frontend/src/pages/trips/TripDashboardPage.summary.test.tsx` | expected cache keys via `queryKeys` |
| `frontend/src/pages/trips/modals/AdjustBalancesModal.test.tsx` | invalidation expectations via `queryKeys` |
| `frontend/src/pages/trips/modals/RefundModal.test.tsx` | invalidation expectations via `queryKeys` |

## 2. Centralized query-key module

`frontend/src/lib/queryKeys.ts` is the only place that constructs query-key
arrays. Trip list roots (`['trips', 'list', view]`) are disjoint from trip
detail roots (`['trips', tripId]`), and every trip-scoped resource nests under
the per-trip detail root.

| Factory | Key shape |
|---|---|
| `queryKeys.trips.all` | `['trips']` |
| `queryKeys.trips.lists()` | `['trips', 'list']` |
| `queryKeys.trips.list(view)` | `['trips', 'list', view]` (`compact`/`full`) |
| `queryKeys.trips.detail(tripId)` | `['trips', tripId]` |
| `queryKeys.trips.summary(tripId)` | `['trips', tripId, 'summary']` |
| `queryKeys.trips.members(tripId)` | `['trips', tripId, 'members']` |
| `queryKeys.events.all(tripId)` | `['trips', tripId, 'events']` |
| `queryKeys.events.list(tripId, page=1, pageSize=50, view='compact')` | `['trips', tripId, 'events', 'list', view, page, pageSize]` |
| `queryKeys.events.infinite(tripId, view='compact')` | `['trips', tripId, 'events', 'infinite', view]` |
| `queryKeys.events.detail(tripId, eventId)` | `['trips', tripId, 'events', 'detail', eventId]` |
| `queryKeys.ledger.balances(tripId)` | `['trips', tripId, 'balances']` |
| `queryKeys.ledger.all(tripId)` | `['trips', tripId, 'ledger']` |
| `queryKeys.ledger.memberLedger(tripId, memberId)` | `['trips', tripId, 'ledger', memberId]` |
| `queryKeys.settlements.suggestions(tripId)` | `['trips', tripId, 'suggestions']` |
| `queryKeys.auth.securityQuestions()` | `['security-questions']` |

`DEFAULT_EVENT_PAGE_SIZE = 50` is exported from `queryKeys.ts` and used by the
event query keys and hooks (`DEFAULT_PAGE_SIZE` remains exported from
`useEvents.ts` for compatibility). Existing exported aliases were preserved:
`tripKeys = queryKeys.trips`, `eventKeys = queryKeys.events`,
`memberKeys = { list: queryKeys.trips.members }`,
`ledgerKeys = queryKeys.ledger`, `settlementKeys = queryKeys.settlements`.

### Remaining inline-literal count (post-audit)

The audit found the production source already had zero inline query-key arrays,
but **7 test files** still had raw key literals (`['trips', ...]`) in mock
seeding/assertions; those were migrated to `queryKeys` factories (exact shape
assertions remain only in `queryKeys.test.ts`). Final counts:

| Scope | Pattern | Remaining |
|---|---|---:|
| Production source (`frontend/src` excluding tests) | `queryKey: [` | **0** |
| All tests/mocks in `frontend/src` | `queryKey: [` | **0** |
| Tests/mocks outside `queryKeys.ts` and `queryKeys.test.ts` | raw `['trips'...]` key literal | **0** |
| `frontend/e2e` | `queryKey` literal | **0** (E2E exercises UI/network only) |

`queryKeys.test.ts` enforces this statically: it scans every `.ts`/`.tsx` under
`frontend/src` (including test files, except its own shape assertions) for
`queryKey: [` and raw trip/security-question key literals, and asserts both
lists are empty.

## 3. Client cache TTL policy

`frontend/src/lib/queryClient.ts` keeps the existing defaults
(`staleTime: 2 min`, `retry: 1`, `refetchOnWindowFocus: false`, TanStack 5-min
default `gcTime` left unset) and adds `CACHE_TTL`:

| Resource | staleTime | gcTime | Notes |
|---|---:|---:|---|
| Trip list (compact/full) | 5 min (`300000`) | 30 min (`1800000`) | applied in `useTrips` |
| Trip detail | 5 min (`300000`) | 30 min (`1800000`) | applied in `useTrip` |
| Trip members | 10 min (`600000`) | 60 min (`3600000`) | applied in `useMembers` |
| Events list/infinite/detail | 2 min default | default (5 min) | no override; short financial freshness |
| Trip summary | 2 min default | default (5 min) | no override |
| Balances | 2 min default | default (5 min) | `refetchInterval: 30_000` unchanged |
| Member ledger | 2 min default | default (5 min) | no override |
| Settlement suggestions | 2 min default | default (5 min) | no override |
| Auth / recovery (`security-questions`, refresh/login/logout) | 2 min default | default (5 min) | no additional cache; auth mutations are not cached |

No backend cache-aside service, persisted query-cache plugin, or `localStorage`
query persistence was added. Cached data stays visible during background
refetches (TanStack default; no placeholder/reset change), and truthful
loading states remain. `queryClient.clear()` stays on login and logout
(including forced 401); `setAuth` (token refresh) keeps the cache.

## 4. Mutation → invalidation map and helper choice

| Hook / mutation | Invalidated keys |
|---|---|
| `useCreateTrip` | `trips.lists()` |
| `useArchiveTrip(tripId)` | `trips.lists()`, `trips.detail(tripId)` with `exact: true` |
| `useAddMember(tripId)` | `trips.lists()`, `trips.members(tripId)`, `trips.detail(tripId)` with `exact: true`, `ledger.balances(tripId)` |
| `useLeaveTrip(tripId)` | `trips.all` (broad, preserved) |
| `useCreateSharedExpense`, `useCreateLoan`, `useCreateCashMovement`, `useCreateRefund`, `useCreateAdjustment` (all via `useInvalidateAll(tripId)`) | `events.all(tripId)`, `ledger.balances(tripId)`, `ledger.all(tripId)`, `settlements.suggestions(tripId)`, `trips.summary(tripId)`, `trips.lists()`, `trips.detail(tripId)` with `exact: true` |

**Members source / mutation-helper choice:** trip detail remains the UI's
members source for forms and member counts. `useMembers.ts` defines one
shared helper, `useInvalidateAfterMemberMutation(tripId)`, consumed by both
`useAddMember` and `useLeaveTrip`, so the members list cache and the enclosing
trip detail/list/balances caches are synchronized from one place rather than
divergent component-level invalidations. Add/rejoin invalidates the disjoint
list root, members list, exact detail row, and balances. Trip detail
invalidations use `exact: true` because the detail key is also the prefix for
summary/events/balances/suggestions/ledger; without `exact`, a member mutation
caused duplicate detail/overlapping refetches (observed during implementation
and fixed). Leave keeps the intentional broad `trips.all` invalidation.

## 5. Vercel static cache headers and nginx parity

`frontend/vercel.json` (valid JSON; existing CSP / `X-Content-Type-Options` /
`Referrer-Policy` `/(.*)` entry untouched, with **no** Cache-Control attached to
it) adds exactly 5 Cache-Control routes:

| Vercel `source` | `Cache-Control` | nginx parity source |
|---|---|---|
| `/assets/(.*)` | `public, max-age=31536000, immutable` | `location ^~ /assets/` (`public, max-age=31536000, immutable`) |
| `/favicon.svg` | `public, max-age=86400` | `location ~* \.(?:svg\|ico\|png\|jpg\|jpeg\|webp\|woff2?)$` (`public, max-age=86400`) |
| `/theme-init.js` | `no-cache` | falls through nginx's extension regex to `location /` (`no-cache`) |
| `/index.html` | `no-cache` | `location /` (`try_files $uri /index.html`, `no-cache`) |
| `/((?!assets/\|api/\|favicon\.svg\|theme-init\.js\|index\.html).*)` | `no-cache` | `location /` SPA fallback (`no-cache`) |

Header-parity test coverage (`frontend/src/lib/csp.test.ts`, 7 tests, all
passing):

1. `keeps Vercel and nginx CSP policies identical and strict` (existing CSP contract preserved)
2. `emits CSP with preserved cache headers on every SPA nginx location` (existing)
3. `emits companion security headers on Vercel and every SPA nginx location` (existing)
4. `uses an external same-origin theme script instead of an inline script` (existing)
5. `matches nginx static cache policy for hashed assets, favicon, and HTML/SPA/theme-init` (new: asserts nginx asset/static/SPA policies and Vercel mapping for all 5 routes)
6. `keeps one-year immutable caching confined to hashed /assets on Vercel` (new: exactly 5 Cache-Control entries; only `/assets/(.*)` may be immutable/one-year)
7. `preserves the existing Vercel security header entry untouched alongside route-specific cache headers` (new: `/(.*)` still contains exactly CSP + nosniff + no-referrer and no Cache-Control)

Live deployed header verification (actual HTTP responses from Vercel/nginx) is
**DEFERRED to WP7** and not performed or claimed here.

## 6. Browser and unit proof summary

### 6.1 Playwright browser proofs (`frontend/e2e/cache-policy.spec.ts`)

The spec runs against the production Vite build/preview with deterministic API
fixtures. `skipUnlessCacheProject` self-skips every project except
`light-1440`; observed in the full matrix as **7 passed / 35 skipped**.

| Proof | Observed result |
|---|---|
| Repeat navigation inside TTL issues zero GETs | `CACHE_REPEAT_NAV {"listGets":1,"detailGets":1,"repeatRequests":[],"totalRecordedRequests":4}` — navigating list → detail → list → detail added no network requests after the first visit; list/detail each fetched once |
| Event mutation refreshes counts | `CACHE_EVENT_INVALIDATION {"initialActivities":7,"updatedActivities":8,"listGets":2,"detailGets":2,"postCount":1,"uiListText":"...4 travelers\n·\n8 activities"}` — adding a shared expense refetched compact list + exact detail once and both showed `8 activities` |
| Member add refreshes counts | `CACHE_MEMBER_INVALIDATION {"initialMemberCount":4,"updatedMemberCount":5,"listGets":2,"detailGets":2,"balancesGets":2,"postCount":1,"uiListText":"...5 travelers\n·\n7 activities"}` — trip list card, dashboard subtitle (`5 travelers`), detail refetch, and balances refetch all updated |
| Archived reads from cache stay read-only | `CACHE_ARCHIVED_REVISIT {"archivedDetailGets":1,"writeControls":{"addExpense":0,"moreActions":0},"repeatRequests":[]}` — cached revisit made zero repeat GETs and exposed no write controls; archived banner and balances chart remained visible |
| Cross-account switch never shows prior trips | `CACHE_CROSS_ACCOUNT {"tripListGets":["alice","bob"],"authRequests":["POST /api/auth/logout","POST /api/auth/login"],"bobTripVisible":true,"aliceTripCount":0}` — while Bob's delayed list was in flight a loading state showed and Alice's trips were absent; Alice's trips never appeared under Bob; list fetched once per account |
| Reload drops in-memory cache | `CACHE_RELOAD {"listGets":2,"detailGets":2,"totalRequests":8}` — after reload the app refetched detail and list fresh (no persisted query cache) |
| Forced 401 with failed refresh signs out and clears cache | `CACHE_FORCED_401 {"authCalls":["401 GET /api/trips/trip-kandy-ella","401 POST /api/auth/refresh","200 POST /api/auth/login"],"listGets":2,"persistedStateAfter401":{"user":null,"token":null,"refreshToken":null,"isAuthenticated":false}}` — redirected to `/login`, persisted auth cleared, prior trips absent, and signing back in fetched a fresh list |

### 6.2 Unit/integration proofs (Vitest)

- `queryClient.test.ts`: default staleTime is 2 min, `retry: 1`,
  `refetchOnWindowFocus: false`, default gcTime undefined; `CACHE_TTL` values
  match 2/5/30/10/60 min policy.
- `queryKeys.test.ts`: exact shapes for all factories and static scan proving
  zero inline key literals outside the central module (including tests).
- `cachePolicy.test.tsx`:
  - app-like client (`staleTime: 2 min`): trip list/detail get 5 min stale /
    30 min gc; members get 10 min / 60 min; summary, events list, balances,
    member ledger, suggestions all keep default 2 min stale and no gc override;
  - remounting `useTrips`, `useTrip`, and `useMembers` inside TTL issues zero
    additional GETs (each API called once);
  - shared-expense mutation refreshes compact trip list `activityCount` and
    detail `_count.businessEvents` 7→8;
  - member-add mutation refreshes list `memberCount` 4→5, detail members 4→5,
    and members list 4→5.
- `useTrips.test.tsx`, `useMembers.test.tsx`, `useEvents.test.ts`: TTL
  assertions and exact `invalidateQueries` call assertions for every mutation.
- `auth.store.test.ts`: login/logout clear cache; sign-out then sign-in as
  another account never sees prior trips under WP4 keys; `setAuth` keeps cache.
- `client.test.ts`: forced 401 with failed refresh signs out, empties the
  query cache (all cached trips keys gone), and redirects to `/login`.

**Scope note on members in the browser:** the current SPA has no page-level
consumer of the standalone `useMembers` hook (`/members` GET is not mounted in
the UI); trip detail is the members source. Therefore zero-GET reuse and the
members-list refresh after add are proven at the hook/component level in
Vitest, while the browser proof covers trip-list memberCount, trip-detail
refetch, and balances refetch after member add. No browser `/members` GET is
claimed.

## 7. Commands and verbatim results

All commands were run from the repository root (or noted otherwise) with
`export PATH="$HOME/.nvm/versions/node/v24.22.1/bin:$PATH"` first.

### 7.1 Full frontend Vitest suite

Command: `pnpm --filter frontend test`

```text
 Test Files  60 passed (60)
      Tests  457 passed (457)
   Start at  23:15:17
   Duration  16.45s (transform 4.28s, setup 16.26s, import 14.32s, tests 38.71s, environment 64.20s)
```
Exit code: `0`. The runner also printed benign jsdom
`Not implemented: HTMLCanvasElement's getContext() method` warnings (pre-existing
canvas usage in tests); no failures or skipped tests.

### 7.2 Header-parity tests isolated

Command: `pnpm --dir frontend exec vitest run src/lib/csp.test.ts`

```text
 RUN  v4.1.10 /Users/hirushikanth/Documents/Projects/Tally/frontend


 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  23:19:25
   Duration  716ms (transform 33ms, setup 121ms, import 24ms, tests 6ms, environment 448ms)
```
Exit code: `0`.

### 7.3 Lint, build (no-Sentry local build), bundle check, e2e type/lint

Commands and outputs:

```text
$ pnpm --filter frontend lint
> @tally/frontend@1.0.0 lint /Users/hirushikanth/Documents/Projects/Tally/frontend
> oxlint
LINT_EXIT=0
```

```text
$ env -u VITE_SENTRY_DSN pnpm --filter frontend build
> @tally/frontend@1.0.0 build /Users/hirushikanth/Documents/Projects/Tally/frontend
> tsc -b && vite build

vite v8.2.0 building client environment for production...
transforming...✓ 655 modules transformed.
dist/index.html                                                         1.53 kB │ gzip:  0.63 kB
...
✓ built in 187ms
```
Exit code: `0`.

```text
$ env -u VITE_SENTRY_DSN pnpm --filter frontend check:bundle
> @tally/frontend@1.0.0 check:bundle /Users/hirushikanth/Documents/Projects/Tally/frontend
> node scripts/check-bundle-size.mjs

[check-bundle-size]
  total JS (raw)                   568 kB  (warn >    550 kB, fail >    700 kB)  [WARN]
  initial-load JS (gzip)    111.3 kB gzip  (warn > 130.0 kB gzip, fail > 160.0 kB gzip)  [ok]
  Initial modules (7): rolldown-runtime-hePW80VL, react-vendor-BNcON-St, query-vendor-bxYe0ptj, vendor-D7Eordps, icons-Bc_JhSZK, queryKeys-xhjQxQW4, StateMessage-BoFAJaKa
```
Exit code: `0` (the raw-total warning is unchanged from the WP3-recorded
no-Sentry 567 kB raw WARN; initial-load gzip is within budget).

```text
$ cd frontend && pnpm exec tsc -p e2e/tsconfig.json --noEmit
E2E_TSC_OK
$ cd frontend && pnpm exec oxlint e2e/cache-policy.spec.ts e2e/fixtures/session.ts
E2E_OXLINT_OK
```
Exit codes: `0`, `0`.

### 7.4 Playwright cache-policy spec — light-1440

The Playwright config's `webServer` builds and starts `vite preview` on
`127.0.0.1:4173` automatically; no manually started server was used (port 4173
was confirmed free before/after). Command:
`pnpm --dir frontend exec playwright test -c e2e/playwright.config.ts cache-policy.spec.ts --project=light-1440 --workers=1 --reporter=line`

```text
Running 7 tests using 1 worker

[1/7] [light-1440] › e2e/cache-policy.spec.ts:80:3 › WP4 browser cache policy › repeat navigation inside TTL issues zero trip list/detail network GETs
CACHE_REPEAT_NAV {"listGets":1,"detailGets":1,"repeatRequests":[],"totalRecordedRequests":4}

[2/7] [light-1440] › e2e/cache-policy.spec.ts:146:3 › WP4 browser cache policy › archived trip reads stay cached and read-only on revisit
CACHE_ARCHIVED_REVISIT {"archivedDetailGets":1,"writeControls":{"addExpense":0,"moreActions":0},"repeatRequests":[]}

[3/7] [light-1440] › e2e/cache-policy.spec.ts:214:3 › WP4 browser cache policy › creating an expense refreshes trip activity counts in the list and detail
CACHE_EVENT_INVALIDATION {"initialActivities":7,"updatedActivities":8,"listGets":2,"detailGets":2,"postCount":1,"uiListText":"Active\nLKR\nKandy → Ella\n\nHill country long weekend\n\n4 travelers\n·\n8 activities"}

[4/7] [light-1440] › e2e/cache-policy.spec.ts:334:3 › WP4 browser cache policy › adding a member refreshes trip-list memberCount and trip detail
CACHE_MEMBER_INVALIDATION {"initialMemberCount":4,"updatedMemberCount":5,"listGets":2,"detailGets":2,"balancesGets":2,"postCount":1,"uiListText":"Active\nLKR\nKandy → Ella\n\nHill country long weekend\n\n5 travelers\n·\n7 activities"}

[5/7] [light-1440] › e2e/cache-policy.spec.ts:489:3 › WP4 browser cache policy › sign out then sign in as another account never shows the prior user trips
CACHE_CROSS_ACCOUNT {"tripListGets":["alice","bob"],"authRequests":["POST /api/auth/logout","POST /api/auth/login"],"bobTripVisible":true,"aliceTripCount":0}

[6/7] [light-1440] › e2e/cache-policy.spec.ts:609:3 › WP4 browser cache policy › reload drops the in-memory cache and refetches trips list and detail
CACHE_RELOAD {"listGets":2,"detailGets":2,"totalRequests":8}

[7/7] [light-1440] › e2e/cache-policy.spec.ts:665:3 › WP4 browser cache policy › forced 401 with failed refresh signs out, clears cached trips, and returns to login
CACHE_FORCED_401 {"authCalls":["401 GET /api/trips/trip-kandy-ella","401 POST /api/auth/refresh","200 POST /api/auth/login"],"listGets":2,"persistedStateAfter401":{"user":null,"token":null,"refreshToken":null,"isAuthenticated":false}}

  7 passed (15.7s)
```
Exit code: `0`.

### 7.5 Playwright cache-policy spec — full 6-project matrix (self-skip check)

Command: `pnpm --dir frontend exec playwright test -c e2e/playwright.config.ts cache-policy.spec.ts --reporter=line`

```text
  35 skipped
  7 passed (14.4s)
```
Exit code: `0`. Only `light-1440` executed the 7 proofs; the other 5
theme×width projects self-skipped (35 skipped).

### 7.6 Existing frontend Playwright suite (smoke/regression)

Command: `pnpm --filter frontend e2e` (runs `visual.spec.ts`, `a11y.spec.ts`,
`performance.spec.ts`, and `cache-policy.spec.ts` across all 6 projects).

```text
  79 skipped
  149 passed (1.6m)
```
Exit code: `0`. Skips are the spec-defined project/target self-skips
(cache-policy on non-light-1440, performance on non-target projects, and
conditional visual/a11y cases such as `more-sheet` at narrow widths).

No listener remained on port 4173 after the runs (`lsof -nP -iTCP:4173 -sTCP:LISTEN` → no output / `PORT_4173_FREE`).

## 8. Anomalies and caveats (honest record)

1. **Forced-401 browser test initially failed and was fixed in the test
   fixture.** The first light-1440 run failed at waiting for the login heading
   (6 passed, 1 failed). Cause: `e2e/fixtures/session.ts` `preparePage` registered an
   `addInitScript` that re-seeded authenticated `tally-auth` on *every* document
   navigation, so the app's post-401 `window.location.href = '/login'`
   navigation re-authenticated the browser. The fixture now seeds the persisted
   session only when `tally-auth` is absent (preserving app-written logout/login
   state across reloads/navigations). After the fix the spec passed **7/7**, the
   matrix run passed **7 passed / 35 skipped**, and the full e2e suite passed
   **149 passed / 79 skipped**. No assertion was weakened.
2. **Members hook has no page-level consumer.** Browser proof does not exercise
   a `GET /api/trips/:id/members` request because no current page mounts
   `useMembers`; hook-level zero-GET reuse/TTL and member-list invalidation are
   proven in Vitest, and browser proof covers trip-list `memberCount`, trip
   detail, and balances refresh after adding a member. Stated explicitly above.
3. **`check:bundle` raw-total warning.** Exit 0, initial-load gzip 111.3 kB
   within budget; total JS raw 568 kB triggers the pre-existing WARN threshold
   (WP3 recorded 567 kB raw WARN for the same no-Sentry build). Not a failure
   and no new chunking change was made in WP4.
4. **One duplicate shape-only unit test was removed during key
   centralization.** The redundant shape assertions in `useEvents.test.ts`
   (and raw literals in other tests) were moved to `queryKeys.test.ts`, so the
   final suite count is **457** (60 files) rather than the pre-audit 458;
   actual TTL/invalidation coverage was expanded (net +19 tests vs WP3's 438).
5. **Audit adjustment:** residual inline key literals existed only in 7 test
   files and were migrated; production source already had zero. The static scan
   in `queryKeys.test.ts` now also covers test files to prevent regression.
6. **`theme-init.js` nginx parity** is via nginx's `location /` SPA fallback
   (no image/font extension, so it does not match the static-file regex); the
   parity test asserts the actual nginx policy mapping rather than assuming a
   dedicated nginx block.
7. **No live deployed header verification.** Vercel/nginx deployed responses
   were not requested or checked; `vercel.json` was validated by JSON parse and
   static config tests only. Live static-cache/security-header verification
   remains a WP7 item.

No STOP condition was triggered.

## 9. WP4 scope completeness

| WP4 item (plan §4) | Status |
|---|---|
| Centralize query keys (including stray `security-questions`) | Done; zero inline literals outside `queryKeys.ts`/shape tests |
| Distinguish list vs detail roots; no broad `['trips']` substitute | Done; list root separate, exact detail matching for scoped invalidations, broad only for leave/all |
| Longer TTLs only for trips (5/30) and members (10/60) | Done; financial reads keep short default; auth no added cache |
| No backend cache-aside / no persistent query-cache plugin | Done; in-memory only |
| Close invalidation gaps both directions | Done: event mutations invalidate lists + exact detail + all financial/read-model keys; member add invalidates lists + members + exact detail + balances; leave broad; create/archive precise |
| Single members mutation helper / sync caches | Done: `useInvalidateAfterMemberMutation`; trip detail remains members source |
| Cached data visible during background refetch; truthful loading; error/retry and `refetchOnWindowFocus` unchanged | Done; defaults preserved and verified |
| Vercel cache headers + nginx parity tests | Done statically; live response verification deferred to WP7 by plan |
| Repeat navigation, mutation invalidation, archived reads, cross-account, forced 401, reload tests | Done (Playwright + Vitest); members-list note above |
| `docs/v1.2-plan.md` checkboxes / existing docs | Intentionally **not edited** per task instructions; checkboxes remain unchecked; README status hub untouched |

**Deferred / incomplete items:**

- Live deployed HTTP header verification on Vercel and nginx is deferred to
  WP7 (explicitly not checked here).
- WP4 plan/README checkbox/status lines were not updated because editing
  `docs/v1.2-plan.md` and existing evidence/README docs was out of scope for
  this run.

All changes remain uncommitted in the working tree.

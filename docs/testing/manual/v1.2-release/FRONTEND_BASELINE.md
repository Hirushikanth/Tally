# Frontend Performance Baseline — Tally v1.2 (WP0)

> **Status:** RECORDED — 2026-12-20. Baseline for the frontend half of WP0 in
> [docs/v1.2-plan.md](../../../v1.2-plan.md) §2–§3. Every number below comes
> from an actual command or Playwright run on the date shown; nothing is
> inferred or pre-filled. Evidence kinds: **local** (production builds and
> bundle checker on this machine), **emulated** (Playwright Chromium with
> deterministic API mocks, CDP network/CPU throttling and `PerformanceObserver`
> capture), **automated** (Playwright spec, TypeScript check, lint). No
> **live** (deployed-stack) measurement is part of this record. The backend
> baseline is recorded separately by its own WP0 lane.

## 1. Baseline environment and working-tree state

- **Branch / commit:** `feat/v1.2` at `56d7e53`
  (`docs: plan v1.2 performance release with audited current-state findings`).
  `git status --short` was clean before this capture created its artifacts.
- **Node:** `v24.22.1` (`.nvmrc` specifies `24`; binary from the pre-installed
  nvm toolchain at `~/.nvm/versions/node/v24.22.1`). The shell's default
  `node` on PATH was `v25.8.2`; every build, checker and Playwright command
  below was run with the Node 24.22.1 bin directory first on `PATH`. pnpm
  `10.33.2`.
- **Dependencies:** no install was run and no dependency was added.
  `frontend/node_modules/.bin/vite` was already present (Vite `8.2.0`);
  Playwright `1.66.0`.
- **Hardware:** MacBook Air (`Mac16,12`), Apple M4 (10 cores: 4 performance +
  6 efficiency), 16 GB memory, macOS `27.2.1` (build `26B131`).
- **Build / server conditions:** local production build served by
  `vite preview` on `127.0.0.1:4173`. Browser captures ran against the
  dummy-`VITE_SENTRY_DSN` build left in `frontend/dist` (the CI-matching
  production flavor). The `e2e/fixtures/test.ts` auto-fixture installed the
  deterministic `/api/**` mocks; unmocked API requests would have failed each
  test. Each iteration opened a fresh document with the browser HTTP cache
  disabled through CDP, so network bytes are cold-cache first-visit bytes
  against a warm local preview server. No `pnpm install` process was present
  when each build was checked.
- **Uncommitted artifacts:** `frontend/e2e/performance.spec.ts` and this
  document. The backend files visible in the working tree belong to the
  concurrent backend WP0 lane and were not touched.

## 2. Production bundle baseline (both build flavors)

The checker reads `frontend/scripts/check-bundle-size.mjs` (units are KiB,
`KB = 1024`, although the output labels them `kB`; initial gzip is
`gzipSync(level 9)` over the `.js` files module-preloaded in `index.html`).

### 2.1 No-Sentry local build

Command:

```sh
env -u VITE_SENTRY_DSN pnpm --filter frontend build
pnpm --filter frontend check:bundle
```

Verbatim checker output:

```text
[check-bundle-size]
  total JS (raw)                   566 kB  (warn >    550 kB, fail >    700 kB)  [WARN]
  initial-load JS (gzip)    111.0 kB gzip  (warn > 130.0 kB gzip, fail > 160.0 kB gzip)  [ok]
  Initial modules (6): rolldown-runtime-hePW80VL, react-vendor-BNcON-St, query-vendor-bxYe0ptj, vendor-D7Eordps, icons-BLOiIeTl, StateMessage-DyWMucOX
```

### 2.2 Dummy-`VITE_SENTRY_DSN` build (CI flavor, retained for Playwright)

Command:

```sh
VITE_SENTRY_DSN='https://dummy@ci.ingest.sentry.io/0000000000' pnpm --filter frontend build
pnpm --filter frontend check:bundle
```

Verbatim checker output:

```text
[check-bundle-size]
  total JS (raw)                   638 kB  (warn >    550 kB, fail >    700 kB)  [WARN]
  initial-load JS (gzip)    134.8 kB gzip  (warn > 130.0 kB gzip, fail > 160.0 kB gzip)  [WARN]
  Initial modules (6): rolldown-runtime-hePW80VL, react-vendor-BNcON-St, query-vendor-bxYe0ptj, vendor-r_-KR3kV, icons-Dj6ruOin, StateMessage-0ULJ5-cQ
```

Both builds match the expected plan shape: the no-Sentry build reproduces
`566 kB` raw / `111.0 kB` gzip (plan recorded `110.9 kB`), and the Sentry
build reproduces `638 kB` raw / `134.8 kB` gzip (v1.1.1 CI recorded `638 kB`
/ `134.7 kB`; the 0.1 kB gzip difference is recorded as measured). Total raw
JS is `WARN` in both flavors and initial gzip is also `WARN` in the Sentry
flavor; neither exceeds the `FAIL` walls (`700 kB` raw / `160 kB` gzip).
Sentry adds `72 kB` raw and `23.8 kB` initial gzip in this build.

## 3. Per-route first-visit network bytes (emulated, mobile profile)

### Method and commands

`frontend/e2e/performance.spec.ts` enumerates the requested routes using the
existing `VIEW_CASES` entries for trips, dashboard, balances, settle, ledger
and settings; `expenses` is the real `/trips/:tripId/expenses` route
(`frontend/src/App.tsx:69`), opened through the same `openView` +
`waitForStable` helpers because it has no Tier 1 visual view case, using the
existing mocked `/api/trips/:tripId/events` fixture. It plugs into the
`fixtures/test.ts` auto-mocked API pattern and fails on any unmocked request.

**Mobile profile:** 390×844 viewport (Playwright `light-390` project), light
theme, CDP `Emulation.setCPUThrottlingRate` rate `4`, CDP
`Network.emulateNetworkConditions` latency `150 ms`,
`downloadThroughput = 200,000 B/s` (1.6 Mbps) and `uploadThroughput =
93,750 B/s` (750 kbps; upload is not part of the budget). **Desktop
comparison:** 1440×900 (`light-1440` project), light theme, no CPU or network
throttling. Both profiles used `Network.setCacheDisabled(true)` on a fresh
document per iteration.

Ten iterations were run per route per profile (`7 × 10 = 70` navigations per
profile). Byte values were identical in all 10 iterations of every route
(`byteVariance: false`) and identical between the mobile and desktop profiles
(same build, fixtures and cache-disabled cold load), so the desktop byte table
would duplicate this one; desktop results are quoted in §4 for vitals. Byte
definitions:

- **raw** = decoded response body length measured by
  `response.body().length` in the Playwright network layer;
- **gzip** = `zlib.gzipSync(body, { level: 9 }).length`, the same
  deterministic recompression level as the bundle checker (not a transport
  header);
- **wire** = CDP `Network.loadingFinished.encodedDataLength` (recorded in the
  run summaries, includes transport/header overhead; preview served
  `Content-Encoding: gzip` for JS/CSS/HTML/API and identity for `.woff2`).

`vite preview` was started manually from the already-built dummy-Sentry dist
so the measured build stayed fixed (Playwright's `reuseExistingServer` path
reused it); the concurrency check found no `pnpm install` before the builds.

```sh
export PATH="$HOME/.nvm/versions/node/v24.22.1/bin:$PATH"
cd frontend
./node_modules/.bin/vite preview --host 127.0.0.1 --port 4173 --strictPort &
pnpm exec playwright test -c e2e/playwright.config.ts performance.spec.ts \
  --project=light-390 --workers=1 --reporter=line
pnpm exec playwright test -c e2e/playwright.config.ts performance.spec.ts \
  --project=light-1440 --workers=1 --reporter=line
```

Run result: `7 passed (3.0m)` for `light-390` and `7 passed (1.2m)` for
`light-1440`; zero unmocked-request failures, zero page errors, zero
network-quiet timeouts, zero third-party requests. Self-skip was verified by
running `--grep "settings$"` across all six projects: `4 skipped` / `2 passed`
(only `light-390` and `light-1440` execute; `light-820`, `dark-390`,
`dark-820`, `dark-1440` skip). `tsc -p e2e/tsconfig.json --noEmit` and
`oxlint e2e/performance.spec.ts` both passed.

### Byte medians by route

Exact bytes, shown as `raw / gzip`. Every route also receives the document
HTML (`1,452 B` raw / `618 B` gzip) and `theme-init.js` (counted in JS:
`1,078 B` raw / `541 B` gzip). Image/other/third-party counts were `0`. Total
raw includes the document HTML.

| Route | JS raw / gzip (B) | CSS raw / gzip (B) | Font raw (B) | API raw / gzip (B) | Total raw (B) | Mocked API GETs on first visit |
|---|---:|---:|---:|---:|---:|---|
| trips | 542,162 / 172,520 | 41,828 / 8,956 | 80,092 | 3,185 / 615 | 668,719 | `/api/trips` |
| dashboard | 598,091 / 187,189 | 53,540 / 12,297 | 92,876 | 10,358 / 2,259 | 756,317 | `/api/trips`, `/api/trips/trip-kandy-ella`, `/summary`, `/ledger/balances` |
| expenses | 584,583 / 183,264 | 48,083 / 10,737 | 79,988 | 11,115 / 2,167 | 725,221 | `/api/trips`, `/api/trips/trip-kandy-ella`, `/events?page=1&pageSize=50` |
| balances | 456,270 / 149,591 | 39,374 / 8,949 | 92,876 | 4,919 / 1,285 | 594,891 | `/api/trips`, `/api/trips/trip-kandy-ella`, `/ledger/balances` |
| settle | 458,213 / 149,877 | 37,112 / 7,957 | 79,988 | 4,766 / 1,216 | 581,531 | `/api/trips`, `/api/trips/trip-kandy-ella`, `/settlements/suggestions` |
| ledger | 455,670 / 149,115 | 37,964 / 8,167 | 92,876 | 7,335 / 1,733 | 595,297 | `/api/trips`, `/api/trips/trip-kandy-ella`, `/ledger/members/member-alice` |
| settings | 545,259 / 172,580 | 36,235 / 7,643 | 67,204 | 3,306 / 731 | 653,456 | `/api/trips`, `/api/auth/security-questions` |

The exact bytes above are the measured medians; KiB values are the same
numbers divided by 1024 (for example trips JS `529.5 KiB` raw / `168.5 KiB`
gzip).

Route observations from the network inventory:

- Every route downloads the shared entry/runtime/vendor/query chunks,
  including the entry chunk `assets/index-CqbnpGhB.js` (`20,987 B` raw /
  `6,544 B` gzip) and `theme-init.js`. This is why per-route JS exceeds the
  bundle checker's "initial-load JS (gzip)": the checker only counts
  `<link rel="modulepreload" href="/assets/*.js">` files and does not include
  the entry `<script type="module" src="/assets/index-*.js">` or
  `/theme-init.js`.
- `forms-vendor` (`86,952 B` raw / `23,379 B` gzip) is downloaded on trips
  (create-trip form imports `react-hook-form`/`zod` eagerly), dashboard and
  expenses (modal forms eager), and settings (settings form eager); the
  routes without form usage (balances, settle, ledger) do not download it.
  Dashboard and expenses additionally download `AdjustBalancesModal`
  (`38,445 B` raw / `8,819 B` gzip) on first visit. These are the concrete
  first-visit route-graph facts for the WP5 modal/route targets.
- Fonts are already precompressed `.woff2` and served identity-encoded; the
  "gzip" recompression of those bodies is larger than raw
  (`80,092` vs `80,199 B` on trips), so font transfer should be read as raw.

## 4. Emulated Web Vitals (10 iterations per route / profile)

LCP and CLS were captured by a `PerformanceObserver` init script registered
before the app ran. LCP is the last `largest-contentful-paint` entry
`startTime`; CLS uses `layout-shift` entries with `hadRecentInput` excluded
and the standard 1 s gap / 5 s session-window maximum. INP was instrumented
with the Event Timing API (`type: 'event'`, `durationThreshold: 16`, plus
`first-input`), supported in this Chromium (`eventTiming.supported: true`),
but **0 event entries and 0 first-input entries were emitted across all 140
iterations**. A cold route load has no user interaction, so reporting an INP
number would require synthesizing input; it is therefore recorded as
**DEFERRED — no user interaction exists during the measured route load
(Event Timing observed zero interaction entries)**. p75 uses nearest-rank
`ceil(0.75 × 10) − 1 = index 7` on ascending samples. All values are
**emulated**.

| Route | Mobile LCP p75 (ms) | Mobile CLS p75 | Desktop LCP p75 (ms) | Desktop CLS p75 | INP |
|---|---:|---:|---:|---:|---|
| trips | 1,632 | 0 | 376 | 0.0011 | deferred (see note) |
| dashboard | 1,892 | 0 | 376 | 0 | deferred (see note) |
| expenses | 2,028 | 0 | 368 | 0.0011 | deferred (see note) |
| balances | 1,588 | 0.0003 | 368 | 0 | deferred (see note) |
| settle | 1,624 | 0.0003 | 364 | 0.0011 | deferred (see note) |
| ledger | 1,640 | 0.2298 | 376 | 0.0011 | deferred (see note) |
| settings | 1,632 | 0 | 380 | 0.0011 | deferred (see note) |

- Mobile LCP p75 range is `1,588–2,028 ms`, all below the `2.5 s` target
  under the defined emulated profile; desktop comparison p75 is
  `364–380 ms`. Mobile LCP elements were stable per route (trips
  `h1.trips-list-title`; dashboard `p.zc-net`; expenses
  `h1.expenses-title`; balances `p.balances-section-sub`; settle
  `p.settle-sub`; ledger `p.ledger-sub`; settings `p.settings-sub`); the
  desktop LCP candidate alternated between `div.sidebar-brand-name` and the
  page heading because both paint within a few milliseconds without throttling.
- **Baseline finding (recorded, not hidden):** mobile ledger CLS p75 is
  `0.2298`, above the plan's `0.1` target (individual samples
  `0`, `0.0149`, `0.2298`, `0.2796`); desktop ledger CLS is `0.0011`.
  Other routes are at or below `0.0003` mobile / `0.0011` desktop. This is
  the measured v1.2 pre-optimization baseline; the ledger layout-shift source
  is not investigated by WP0.
- `eventTiming.eventEntryCount` and `firstInputEntryCount` were `0` for every
  route/profile; no page errors occurred.

## 5. Image, public-asset and static-cache inventory

### 5.1 Production `<img>` / `<picture>` and public assets

- **No production `<img>` or `<picture>` element exists in `frontend/src`.**
  Searching `frontend/src` (`--include=*.ts --include=*.tsx`) for `<img` /
  `<picture` returns only hostile-text test payloads:
  - `frontend/src/lib/hostileText.test.tsx:43` —
    `const IMG_PAYLOAD = '<img src=x onerror=alert(1)>';`
  - `frontend/src/lib/hostileText.test.tsx:236` —
    `const hostilePayer = \`<img src=x onerror=alert(1)>\`;`
  There are no other `<img>`/`<picture>`, `createElement('img')`,
  `document.createElement(<img>)`, or production `new Image` uses in
  `frontend/src`.
- **Avatars are CSS + initials:** `frontend/src/components/common/Avatar.tsx:9-17`
  renders a `<div className="avatar avatar-{size}" data-initials={getInitials(name)} ... />`;
  `frontend/src/index.css:691-708` styles it with background/border-radius and
  renders initials via `.avatar::before { content: attr(data-initials); }`
  (`line 706-708`). No image source is involved.
- **Icons are inline SVG:** shared icon frame `<svg ...>` is
  `frontend/src/components/common/icons/Icon.tsx:17-33`; brand mark inline
  SVG is `frontend/src/components/common/BrandMark.tsx:12-29`; other inline
  SVGs are at `frontend/src/components/common/ActionMenu.tsx:206` and
  `frontend/src/components/common/PasswordInput.tsx:11,28`.
- **Public directory:** `frontend/public/` contains only `favicon.svg`
  (`550 B`) and `theme-init.js` (`1,078 B`). The only image/icon public asset
  is `favicon.svg`, referenced at `frontend/index.html:5`; `theme-init.js` is
  the unhashed blocking theme script referenced at `frontend/index.html:12`
  (it is a script, not an image). The limited Playwright network captures made
  no request for `/favicon.svg` in headless Chromium (`image` count `0`).
- **Below-fold image item:** **N/A at this baseline** — there are no real
  `<img>`/`<picture>` elements in the production SPA to classify as above- or
  below-fold; avatars are CSS/initials and icons are inline SVG, and the only
  image asset is the document favicon. This is an evidenced empty inventory,
  not a pass claim for future images; WP5 owns the future-image regression
  guard and the `loading="lazy"` policy.

### 5.2 Static-cache headers

- **nginx (existing deployment):**
  - Hashed `/assets/`: `location ^~ /assets/` at
    `frontend/nginx/default.conf.template:25-31` with
    `add_header Cache-Control "public, max-age=31536000, immutable";` at
    **`frontend/nginx/default.conf.template:27`**.
  - Unhashed static files (favicon/icon/font patterns):
    `location ~* \.(?:svg|ico|png|jpg|jpeg|webp|woff2?)$` at
    `frontend/nginx/default.conf.template:35-41` with
    `add_header Cache-Control "public, max-age=86400";` at
    **`frontend/nginx/default.conf.template:37`**.
  - SPA fallback / `index.html`: `location /` at
    `frontend/nginx/default.conf.template:57-63` with
    `add_header Cache-Control "no-cache";` at
    **`frontend/nginx/default.conf.template:59`**.
  Each location repeats the CSP/companion security headers; the header-parity
  tests at `frontend/src/lib/csp.test.ts:119-127` assert those three nginx
  Cache-Control directives.
- **Vercel (existing `frontend/vercel.json`):** the full file
  (`frontend/vercel.json:1-32`) has a header block at lines `3-21` whose only
  header entries are CSP (`8-9`), `X-Content-Type-Options` (`11-13`) and
  `Referrer-Policy` (`15-17`); there is **no `Cache-Control` entry anywhere**
  in the file (grep for `Cache-Control|cache-control` over
  `frontend/vercel.json` returns nothing). Vercel therefore currently lacks
  parity with nginx's hashed `/assets/` immutable policy, HTML no-cache and
  favicon 24-hour policy; that gap is WP4 work, recorded here as baseline
  evidence.

## 6. Evidence summary and anomalies

| Evidence item | Kind | Result |
|---|---|---|
| No-Sentry bundle | local | `566 kB` raw `[WARN]`, `111.0 kB` initial gzip `[ok]` |
| Dummy-Sentry bundle (CI flavor) | local | `638 kB` raw `[WARN]`, `134.8 kB` initial gzip `[WARN]` |
| Per-route first-visit bytes (mobile) | emulated | captured for 7 routes, 10 iterations each; frozen across iterations and identical on desktop |
| Web Vitals (mobile + desktop) | emulated | LCP/CLS p75 recorded; INP deferred due to zero interaction entries |
| Playwright capture spec | automated | `7 passed` mobile, `7 passed` desktop; self-skip check `4 skipped / 2 passed`; e2e `tsc` and `oxlint` clean |
| Image/public-asset inventory | local source audit | no production `<img>`/`<picture>`; favicon only image asset; below-fold item N/A |
| Cache headers | local config audit | nginx emits three policies; Vercel has no `Cache-Control` |

Anomalies / conditions to carry forward:

1. **Package-manager concurrency:** every `pnpm --filter frontend build`
   pre-check (`ps aux | grep -E "pnpm install" | grep -v grep`) found no
   install process. The Playwright runs reused the manually started `vite
   preview` of the measured Sentry build, so no hidden build was triggered.
2. **Node PATH:** default shell Node was `v25.8.2`; Node `24.22.1` from the
   existing nvm installation was used explicitly for all commands, matching
   `.nvmrc`'s Node 24 line. No install was performed.
3. **Bundle-checker scope:** `check-bundle-size.mjs` counts only
   module-preloaded `href="/assets/*.js"` files for "initial-load JS"; the
   entry script and `/theme-init.js` are not in that sum, while the per-route
   network capture (correctly) includes them.
4. **Preview compression:** `vite preview` negotiates gzip on localhost for
   JS/CSS/HTML/API, so CDP wire bytes slightly exceed recompressed gzip due to
   headers/framing; `.woff2` fonts are identity-encoded and their recompressed
   size exceeds raw.
5. **Sentry network silence:** with the dummy DSN, clean mocked route loads
   produced zero third-party requests (`thirdParty.count = 0` for every route
   and iteration); no Sentry ingest traffic was observed during capture.
6. **Mobile ledger CLS** p75 `0.2298` exceeds the `0.1` target in this
   baseline; recorded as an existing finding for the later optimization/
   verification work packages, not suppressed or reclassified.
7. **Favicon not fetched:** headless Chromium did not request `/favicon.svg`
   during these navigations, so the favicon cache-header policy is verified
   from config/test evidence, not from a captured browser response.

## 7. Reproduction checklist

Run from the repository root with Node 24.22.1 first on PATH:

```sh
export PATH="$HOME/.nvm/versions/node/v24.22.1/bin:$PATH"
ps aux | grep -E "pnpm install" | grep -v grep   # concurrency check before every build
env -u VITE_SENTRY_DSN pnpm --filter frontend build
pnpm --filter frontend check:bundle
VITE_SENTRY_DSN='https://dummy@ci.ingest.sentry.io/0000000000' pnpm --filter frontend build
pnpm --filter frontend check:bundle
cd frontend
pnpm exec tsc -p e2e/tsconfig.json --noEmit
pnpm exec oxlint e2e/performance.spec.ts
./node_modules/.bin/vite preview --host 127.0.0.1 --port 4173 --strictPort &
pnpm exec playwright test -c e2e/playwright.config.ts performance.spec.ts --project=light-390 --workers=1 --reporter=line
pnpm exec playwright test -c e2e/playwright.config.ts performance.spec.ts --project=light-1440 --workers=1 --reporter=line
```

The spec prints one `PERF_SUMMARY <route> <json>` summary and one
`PERF_RESOURCES <route> <json>` first-iteration resource list per route and
attaches the full per-iteration JSON to the test report. Stop the preview
process when finished.

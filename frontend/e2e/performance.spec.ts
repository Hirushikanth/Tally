import { gzipSync } from 'node:zlib';
import { expect, test } from './fixtures/test';
import type { Page, Response } from '@playwright/test';
import { ACTIVE_TRIP_ID } from './fixtures/data';
import { openView, waitForStable } from './fixtures/session';
import { projectMatrix, VIEW_CASES, type ViewCase } from './fixtures/views';

/**
 * Emulated frontend performance baseline (docs/v1.2-plan.md §3).
 *
 * Runs against the API-mocked production build using the existing `test`
 * fixture (so any unmocked `/api/**` request still fails the test). Only the
 * light-390 project captures the mobile profile (390 px viewport, 4× CPU
 * throttle, ~1.6 Mbps down / 150 ms RTT via CDP) and light-1440 captures the
 * desktop comparison (1440 px, no throttle). Every other theme×width project
 * self-skips, like `visual.spec.ts`.
 *
 * Per-iteration capture uses a fresh document with browser HTTP cache disabled
 * through CDP. JS/CSS/font/API bytes come from the network layer: raw bytes are
 * the decoded response body length, gzip bytes are `gzipSync(level 9)` of that
 * body (same level as `scripts/check-bundle-size.mjs`), and wire bytes are the
 * CDP `Network.loadingFinished.encodedDataLength`. LCP and CLS are recorded by
 * `PerformanceObserver` installed before app scripts run. INP is observed via
 * the Event Timing API but is deferred: cold route loads have no user
 * interactions, so there is no meaningful interaction latency to report.
 */

const ITERATIONS = 10;
const P75 = 0.75;

const MOBILE_EMULATION = {
  viewportWidth: 390,
  cpuThrottleRate: 4,
  latencyMs: 150,
  // 1.6 Mbps = 1,600,000 bits/s = 200,000 bytes/s.
  downloadBytesPerSecond: 200_000,
  // Upload is not part of the budget; 750 kbps keeps CDP emulation realistic.
  uploadBytesPerSecond: 93_750,
} as const;

type Profile = 'mobile' | 'desktop';
type ByteCategory =
  | 'js'
  | 'css'
  | 'font'
  | 'api'
  | 'document'
  | 'image'
  | 'other'
  | 'thirdParty';

const BYTE_CATEGORIES: readonly ByteCategory[] = [
  'js',
  'css',
  'font',
  'api',
  'document',
  'image',
  'other',
  'thirdParty',
];

interface VitalsSnapshot {
  lcp: number | null;
  lcpElement: string | null;
  cls: number;
  eventTimingSupported: boolean;
  eventEntries: Array<{
    entryType: string;
    name: string;
    duration: number;
    interactionId: number;
  }>;
  firstInputEntries: Array<{
    name: string;
    duration: number;
  }>;
}

interface ResourceRecord {
  url: string;
  path: string;
  category: ByteCategory;
  resourceType: string;
  status: number;
  contentType: string;
  contentEncoding: string;
  cacheControl: string;
  rawBytes: number | null;
  gzipBytes: number | null;
  wireBytes: number | null;
  bodyError: string | null;
}

interface CategoryTotals {
  raw: number;
  gzip: number;
  wire: number;
  count: number;
}

type TotalsByCategory = Record<ByteCategory, CategoryTotals>;

interface IterationResult {
  iteration: number;
  durationMs: number;
  quiet: boolean;
  quietTimeoutMs: number;
  pendingRequestsAtTimeout: string[];
  vitals: VitalsSnapshot;
  totals: TotalsByCategory;
  resources: ResourceRecord[];
}

interface RouteCase {
  name: string;
  open: (page: Page, theme: 'light' | 'dark') => Promise<void>;
}

function viewCase(name: string): ViewCase {
  const found = VIEW_CASES.find((view) => view.name === name);
  if (!found) {
    throw new Error(`Missing VIEW_CASES entry "${name}" in fixtures/views.ts`);
  }
  return found;
}

/**
 * `/trips/:tripId/expenses` is a real SPA route (src/App.tsx) backed by the
 * existing `/api/trips/:tripId/events` fixture, but it has no Tier 1 visual
 * view case. Open it with the same `openView` + `waitForStable` pattern.
 */
async function openExpenses(
  page: Page,
  theme: 'light' | 'dark',
): Promise<void> {
  await openView(page, `/trips/${ACTIVE_TRIP_ID}/expenses`, {
    theme,
    authenticated: true,
  });
  await expect(
    page.getByRole('heading', { name: 'All Expenses', level: 1 }),
  ).toBeVisible();
  await expect(page.locator('.expenses-row').first()).toBeVisible();
  await waitForStable(page);
}

const ROUTE_CASES: readonly RouteCase[] = [
  { name: 'trips', open: viewCase('trips').open },
  { name: 'dashboard', open: viewCase('dashboard').open },
  { name: 'expenses', open: openExpenses },
  { name: 'balances', open: viewCase('balances').open },
  { name: 'settle', open: viewCase('settle').open },
  { name: 'ledger', open: viewCase('ledger').open },
  { name: 'settings', open: viewCase('settings').open },
];

function emptyTotals(): TotalsByCategory {
  return Object.fromEntries(
    BYTE_CATEGORIES.map((category) => [
      category,
      { raw: 0, gzip: 0, wire: 0, count: 0 },
    ]),
  ) as TotalsByCategory;
}

function categorize(
  url: string,
  resourceType: string,
  origin: string,
): ByteCategory {
  const parsed = new URL(url);
  if (parsed.origin !== origin) return 'thirdParty';
  if (parsed.pathname.startsWith('/api/')) return 'api';
  if (resourceType === 'document') return 'document';
  if (resourceType === 'stylesheet' || parsed.pathname.endsWith('.css')) {
    return 'css';
  }
  if (
    resourceType === 'font' ||
    /\.(?:woff2?|ttf|otf)$/i.test(parsed.pathname)
  ) {
    return 'font';
  }
  if (resourceType === 'script' || parsed.pathname.endsWith('.js')) {
    return 'js';
  }
  if (
    resourceType === 'image' ||
    /\.(?:svg|png|jpe?g|webp|gif|ico)$/i.test(parsed.pathname)
  ) {
    return 'image';
  }
  return 'other';
}

function percentile(values: number[], fraction: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(fraction * sorted.length) - 1),
  );
  return sorted[index] ?? null;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface CdpNetworkTracker {
  pending: Set<string>;
  urlByRequestId: Map<string, string>;
  encodedByUrl: Map<string, number[]>;
  reset(): void;
}

function createTracker(cdp: {
  on(event: string, listener: (event: never) => void): void;
}): CdpNetworkTracker {
  const tracker: CdpNetworkTracker = {
    pending: new Set<string>(),
    urlByRequestId: new Map<string, string>(),
    encodedByUrl: new Map<string, number[]>(),
    reset() {
      tracker.pending.clear();
      tracker.urlByRequestId.clear();
      tracker.encodedByUrl.clear();
    },
  };

  type RequestEvent = { requestId: string; request: { url: string } };
  type ResponseEvent = {
    requestId: string;
    response: { url: string };
  };
  type FinishedEvent = { requestId: string; encodedDataLength: number };

  cdp.on('Network.requestWillBeSent', ((event: RequestEvent) => {
    tracker.pending.add(event.requestId);
    tracker.urlByRequestId.set(event.requestId, event.request.url);
  }) as (event: never) => void);
  cdp.on('Network.responseReceived', ((event: ResponseEvent) => {
    tracker.urlByRequestId.set(event.requestId, event.response.url);
  }) as (event: never) => void);
  cdp.on('Network.loadingFinished', ((event: FinishedEvent) => {
    tracker.pending.delete(event.requestId);
    const url = tracker.urlByRequestId.get(event.requestId);
    if (!url) return;
    const lengths = tracker.encodedByUrl.get(url) ?? [];
    lengths.push(event.encodedDataLength);
    tracker.encodedByUrl.set(url, lengths);
  }) as (event: never) => void);
  cdp.on('Network.loadingFailed', ((event: { requestId: string }) => {
    tracker.pending.delete(event.requestId);
  }) as (event: never) => void);

  return tracker;
}

async function waitForQuiet(
  tracker: CdpNetworkTracker,
  timeoutMs: number,
): Promise<{ quiet: boolean; pending: string[] }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (tracker.pending.size === 0) {
      // Require a short quiet window so requests started by late paint settle.
      await sleep(100);
      if (tracker.pending.size === 0) return { quiet: true, pending: [] };
    }
    await sleep(50);
  }
  return {
    quiet: false,
    pending: [...tracker.pending]
      .map((id) => tracker.urlByRequestId.get(id) ?? id)
      .sort(),
  };
}

interface InitVitalsState {
  lcp: number | null;
  lcpElement: string | null;
  cls: number;
  eventTimingSupported: boolean;
  eventEntries: VitalsSnapshot['eventEntries'];
  firstInputEntries: VitalsSnapshot['firstInputEntries'];
}

async function collectResources(
  responses: Response[],
  tracker: CdpNetworkTracker,
  origin: string,
): Promise<ResourceRecord[]> {
  const records = await Promise.all(
    responses.map(async (response) => {
      const request = response.request();
      const url = response.url();
      const headers = response.headers();
      let body: Buffer | null = null;
      let bodyError: string | null = null;
      try {
        body = await response.body();
      } catch (error) {
        bodyError = error instanceof Error ? error.message : String(error);
      }
      const lengths = tracker.encodedByUrl.get(url);
      const wireBytes = lengths && lengths.length > 0 ? lengths.shift()! : null;
      const parsed = new URL(url);
      const resourceType = request.resourceType();
      return {
        url,
        path: `${parsed.pathname}${parsed.search}`,
        category: categorize(url, resourceType, origin),
        resourceType,
        status: response.status(),
        contentType: headers['content-type'] ?? '',
        contentEncoding: headers['content-encoding'] ?? '',
        cacheControl: headers['cache-control'] ?? '',
        rawBytes: body ? body.length : null,
        gzipBytes: body ? gzipSync(body, { level: 9 }).length : null,
        wireBytes,
        bodyError,
      } satisfies ResourceRecord;
    }),
  );
  return records;
}

test.describe('Emulated frontend performance baseline', () => {
  for (const route of ROUTE_CASES) {
    test(route.name, async ({ page }, testInfo) => {
      test.setTimeout(300_000);
      const { theme, width } = projectMatrix(testInfo);
      const target =
        theme === 'light' && (width === 390 || width === 1440);
      test.skip(
        !target,
        `${route.name} performance capture runs only in light-390 (mobile) and light-1440 (desktop); skipped ${theme}-${width}`,
      );
      const profile: Profile = width === 390 ? 'mobile' : 'desktop';

      await page.addInitScript(() => {
        const state: InitVitalsState = {
          lcp: null,
          lcpElement: null,
          cls: 0,
          eventTimingSupported:
            typeof PerformanceObserver !== 'undefined' &&
            PerformanceObserver.supportedEntryTypes.includes('event'),
          eventEntries: [],
          firstInputEntries: [],
        };
        (window as unknown as { __perfVitals?: InitVitalsState }).__perfVitals =
          state;
        const observers: PerformanceObserver[] = [];
        (
          window as unknown as { __perfObservers?: PerformanceObserver[] }
        ).__perfObservers = observers;

        const supported = (type: string) =>
          typeof PerformanceObserver !== 'undefined' &&
          PerformanceObserver.supportedEntryTypes.includes(type);

        if (supported('largest-contentful-paint')) {
          const observer = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              state.lcp = entry.startTime;
              const element = (entry as PerformanceEntry & {
                element?: Element | null;
              }).element;
              state.lcpElement = element
                ? `${element.tagName.toLowerCase()}${
                    element.id ? `#${element.id}` : ''
                  }${element.className ? `.${String(element.className).trim().split(/\s+/).join('.')}` : ''}`
                : null;
            }
          });
          observer.observe({
            type: 'largest-contentful-paint',
            buffered: true,
          });
          observers.push(observer);
        }

        if (supported('layout-shift')) {
          let sessionValue = 0;
          let sessionStart = 0;
          let sessionLast = 0;
          const observer = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              const shift = entry as PerformanceEntry & {
                value: number;
                hadRecentInput: boolean;
              };
              if (shift.hadRecentInput) continue;
              const time = entry.startTime;
              const withinWindow =
                sessionValue > 0 &&
                time - sessionLast < 1000 &&
                time - sessionStart < 5000;
              if (withinWindow) {
                sessionValue += shift.value;
              } else {
                sessionValue = shift.value;
                sessionStart = time;
              }
              sessionLast = time;
              if (sessionValue > state.cls) state.cls = sessionValue;
            }
          });
          observer.observe({ type: 'layout-shift', buffered: true });
          observers.push(observer);
        }

        if (state.eventTimingSupported) {
          const eventObserver = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              const timed = entry as PerformanceEntry & {
                interactionId?: number;
              };
              state.eventEntries.push({
                entryType: entry.entryType,
                name: entry.name,
                duration: entry.duration,
                interactionId: timed.interactionId ?? 0,
              });
            }
          });
          eventObserver.observe({
            type: 'event',
            buffered: true,
            durationThreshold: 16,
          } as PerformanceObserverInit);
          observers.push(eventObserver);
        }

        if (supported('first-input')) {
          const firstInputObserver = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              state.firstInputEntries.push({
                name: entry.name,
                duration: entry.duration,
              });
            }
          });
          firstInputObserver.observe({ type: 'first-input', buffered: true });
          observers.push(firstInputObserver);
        }
      });

      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      if (profile === 'mobile') {
        await cdp.send('Emulation.setCPUThrottlingRate', {
          rate: MOBILE_EMULATION.cpuThrottleRate,
        });
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: MOBILE_EMULATION.latencyMs,
          downloadThroughput: MOBILE_EMULATION.downloadBytesPerSecond,
          uploadThroughput: MOBILE_EMULATION.uploadBytesPerSecond,
        });
      }

      const tracker = createTracker(cdp as unknown as {
        on(event: string, listener: (event: never) => void): void;
      });

      let currentResponses: Response[] = [];
      const pageErrors: string[] = [];
      page.on('response', (response) => {
        currentResponses.push(response);
      });
      page.on('pageerror', (error) => {
        pageErrors.push(error.message);
      });

      const iterations: IterationResult[] = [];
      for (let index = 0; index < ITERATIONS; index += 1) {
        currentResponses = [];
        tracker.reset();
        const started = Date.now();
        await route.open(page, theme);
        const quietState = await waitForQuiet(tracker, 5_000);
        await page.waitForTimeout(250);
        const vitals = await page.evaluate(async () => {
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() =>
              requestAnimationFrame(() => resolve()),
            );
          });
          const state = (
            window as unknown as { __perfVitals?: VitalsSnapshot }
          ).__perfVitals;
          return {
            lcp: state?.lcp ?? null,
            lcpElement: state?.lcpElement ?? null,
            cls: state?.cls ?? 0,
            eventTimingSupported: state?.eventTimingSupported ?? false,
            eventEntries: state?.eventEntries ?? [],
            firstInputEntries: state?.firstInputEntries ?? [],
          } satisfies VitalsSnapshot;
        });
        const captured = currentResponses;
        currentResponses = [];
        const origin = new URL(page.url()).origin;
        const resources = await collectResources(captured, tracker, origin);
        const totals = emptyTotals();
        for (const resource of resources) {
          const bucket = totals[resource.category];
          bucket.count += 1;
          bucket.raw += resource.rawBytes ?? 0;
          bucket.gzip += resource.gzipBytes ?? 0;
          bucket.wire += resource.wireBytes ?? 0;
        }
        iterations.push({
          iteration: index + 1,
          durationMs: Date.now() - started,
          quiet: quietState.quiet,
          quietTimeoutMs: 5_000,
          pendingRequestsAtTimeout: quietState.pending,
          vitals,
          totals,
          resources,
        });
      }

      const lcpValues = iterations.map((item) => item.vitals.lcp ?? 0);
      const clsValues = iterations.map((item) => item.vitals.cls);
      const byteMedians = emptyTotals();
      let byteVariance = false;
      for (const category of BYTE_CATEGORIES) {
        const rawValues = iterations.map(
          (item) => item.totals[category].raw,
        );
        const gzipValues = iterations.map(
          (item) => item.totals[category].gzip,
        );
        const wireValues = iterations.map(
          (item) => item.totals[category].wire,
        );
        const counts = iterations.map(
          (item) => item.totals[category].count,
        );
        if (
          new Set(rawValues).size > 1 ||
          new Set(gzipValues).size > 1 ||
          new Set(counts).size > 1
        ) {
          byteVariance = true;
        }
        byteMedians[category] = {
          raw: median(rawValues),
          gzip: median(gzipValues),
          wire: median(wireValues),
          count: median(counts),
        };
      }
      const allEventEntries = iterations.flatMap(
        (item) => item.vitals.eventEntries,
      );
      const allFirstInputEntries = iterations.flatMap(
        (item) => item.vitals.firstInputEntries,
      );
      const summary = {
        evidenceKind: 'emulated',
        profile,
        route: route.name,
        theme,
        width,
        viewport: page.viewportSize(),
        iterations: ITERATIONS,
        emulation:
          profile === 'mobile'
            ? MOBILE_EMULATION
            : { cpuThrottleRate: 1, networkThrottle: 'none' },
        percentileMethod:
          'nearest-rank p75 (ceil(0.75 * n) - 1 on ascending samples)',
        p75: {
          lcpMs: percentile(lcpValues, P75),
          cls: percentile(clsValues, P75),
        },
        lcpValuesMs: lcpValues,
        clsValues,
        byteMedians,
        byteVariance,
        quietAll: iterations.every((item) => item.quiet),
        pendingRequestsAtTimeout: iterations.flatMap(
          (item) => item.pendingRequestsAtTimeout,
        ),
        eventTiming: {
          supported: iterations.every(
            (item) => item.vitals.eventTimingSupported,
          ),
          eventEntryCount: allEventEntries.length,
          firstInputEntryCount: allFirstInputEntries.length,
          entries: allEventEntries,
          status: allEventEntries.length === 0 ? 'deferred' : 'observed',
        },
        pageErrors: [...new Set(pageErrors)],
        lcpElements: [
          ...new Set(
            iterations
              .map((item) => item.vitals.lcpElement)
              .filter((value): value is string => Boolean(value)),
          ),
        ],
      };

      console.log(`PERF_SUMMARY ${route.name} ${JSON.stringify(summary)}`);
      console.log(
        `PERF_RESOURCES ${route.name} ${JSON.stringify(
          (iterations[0]?.resources ?? []).map((resource) => ({
            path: resource.path,
            category: resource.category,
            resourceType: resource.resourceType,
            status: resource.status,
            contentType: resource.contentType,
            contentEncoding: resource.contentEncoding,
            rawBytes: resource.rawBytes,
            gzipBytes: resource.gzipBytes,
            wireBytes: resource.wireBytes,
          })),
        )}`,
      );
      await testInfo.attach(`performance-${profile}-${route.name}.json`, {
        body: JSON.stringify(
          { summary, iterations },
          null,
          2,
        ),
        contentType: 'application/json',
      });

      expect(summary.quietAll).toBe(true);
      expect(
        Object.values(summary.byteMedians).some((bucket) => bucket.count > 0),
      ).toBe(true);
    });
  }
});

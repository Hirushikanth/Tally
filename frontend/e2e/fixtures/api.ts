import { expect, type Page } from '@playwright/test';
import {
  ACTIVE_BALANCES,
  ACTIVE_EVENTS,
  ACTIVE_EVENTS_PAGE,
  ACTIVE_SUGGESTIONS_RESPONSE,
  ACTIVE_SUMMARY,
  ACTIVE_TRIP,
  ACTIVE_TRIP_ID,
  ARCHIVED_BALANCES,
  ARCHIVED_EVENTS,
  ARCHIVED_EVENTS_PAGE,
  ARCHIVED_SUGGESTIONS_RESPONSE,
  ARCHIVED_SUMMARY,
  ARCHIVED_TRIP,
  ARCHIVED_TRIP_ID,
  buildMemberLedger,
  SECOND_EVENTS_PAGE,
  SECOND_TRIP,
  SECOND_TRIP_ID,
  SECURITY_QUESTIONS,
  TRIPS,
} from './data';

export type ApiFixture = unknown | ((url: URL) => unknown);

/**
 * Fixture table keyed by `METHOD /api/path`. Query strings are ignored because
 * every Tier 1 view requests a single fixed page/window of data.
 */
export function createApiRoutes(): Record<string, ApiFixture> {
  const routes: Record<string, ApiFixture> = {
    'GET /api/trips': TRIPS,

    [`GET /api/trips/${ACTIVE_TRIP_ID}`]: ACTIVE_TRIP,
    [`GET /api/trips/${ACTIVE_TRIP_ID}/summary`]: ACTIVE_SUMMARY,
    [`GET /api/trips/${ACTIVE_TRIP_ID}/ledger/balances`]: ACTIVE_BALANCES,
    [`GET /api/trips/${ACTIVE_TRIP_ID}/settlements/suggestions`]:
      ACTIVE_SUGGESTIONS_RESPONSE,
    [`GET /api/trips/${ACTIVE_TRIP_ID}/events`]: ACTIVE_EVENTS_PAGE,

    [`GET /api/trips/${ARCHIVED_TRIP_ID}`]: ARCHIVED_TRIP,
    [`GET /api/trips/${ARCHIVED_TRIP_ID}/summary`]: ARCHIVED_SUMMARY,
    [`GET /api/trips/${ARCHIVED_TRIP_ID}/ledger/balances`]: ARCHIVED_BALANCES,
    [`GET /api/trips/${ARCHIVED_TRIP_ID}/settlements/suggestions`]:
      ARCHIVED_SUGGESTIONS_RESPONSE,
    [`GET /api/trips/${ARCHIVED_TRIP_ID}/events`]: ARCHIVED_EVENTS_PAGE,

    [`GET /api/trips/${SECOND_TRIP_ID}`]: SECOND_TRIP,
    [`GET /api/trips/${SECOND_TRIP_ID}/events`]: SECOND_EVENTS_PAGE,

    'GET /api/auth/security-questions': SECURITY_QUESTIONS,
  };

  for (const member of ACTIVE_TRIP.members) {
    routes[
      `GET /api/trips/${ACTIVE_TRIP_ID}/ledger/members/${member.id}`
    ] = buildMemberLedger(ACTIVE_TRIP.members, ACTIVE_EVENTS, member.id);
  }

  for (const member of ARCHIVED_TRIP.members) {
    routes[
      `GET /api/trips/${ARCHIVED_TRIP_ID}/ledger/members/${member.id}`
    ] = buildMemberLedger(ARCHIVED_TRIP.members, ARCHIVED_EVENTS, member.id);
  }

  return routes;
}

export interface ApiMocks {
  /** Requests seen so far, as `METHOD /api/path?query`. */
  readonly requests: readonly string[];
  /** Requests for which no fixture was registered. */
  readonly unmocked: readonly string[];
  assertNoUnmockedRequests(): void;
}

/**
 * Intercepts every `/api/**` request with deterministic JSON fixtures.
 * Any unmocked API request is recorded (and fails the test via
 * `assertNoUnmockedRequests`) so accidental backend/network dependence is
 * caught instead of silently rendering an error state.
 */
export async function installApiMocks(page: Page): Promise<ApiMocks> {
  const routes = createApiRoutes();
  const requests: string[] = [];
  const unmocked: string[] = [];

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const method = request.method().toUpperCase();
    const url = new URL(request.url());
    const key = `${method} ${url.pathname}`;
    requests.push(`${key}${url.search}`);

    const fixture = routes[key];
    if (fixture === undefined) {
      const description = `${method} ${url.pathname}${url.search}`;
      unmocked.push(description);
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          statusCode: 500,
          message: `Unmocked API request: ${description}`,
        }),
      });
      return;
    }

    const body =
      typeof fixture === 'function'
        ? (fixture as (requestUrl: URL) => unknown)(url)
        : fixture;

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });

  return {
    requests,
    unmocked,
    assertNoUnmockedRequests() {
      expect(
        [...unmocked],
        `Unmocked API requests (add fixtures in e2e/fixtures/data.ts or api.ts):\n${unmocked.join('\n')}`,
      ).toEqual([]);
    },
  };
}

import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures/test';
import { openView, waitForStable } from './fixtures/session';
import { projectMatrix } from './fixtures/views';
import {
  ACTIVE_BALANCES,
  ACTIVE_EVENTS,
  ACTIVE_TRIP,
  ACTIVE_TRIP_ID,
  ARCHIVED_TRIP,
  ARCHIVED_TRIP_ID,
  CURRENT_USER,
  TRIPS,
} from './fixtures/data';

/**
 * WP4 cache-policy browser proof (docs/v1.2-plan.md §4).
 *
 * Runs against the production build with the deterministic API fixture and
 * targets the light-1440 project only; the other theme×width projects
 * self-skip (mirroring performance.spec.ts). Stateful route overrides are
 * installed per test and fall through to the shared fixture for untouched
 * endpoints, so unmocked API requests still fail through `apiMocks`.
 */

async function fulfillJson(route: Route, body: unknown): Promise<void> {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

function skipUnlessCacheProject(testInfo: Parameters<typeof projectMatrix>[0]): void {
  const { theme, width } = projectMatrix(testInfo);
  test.skip(
    !(theme === 'light' && width === 1440),
    `cache-policy spec runs only in light-1440; skipped ${theme}-${width}`,
  );
}

function compactTrip(
  trip: typeof ACTIVE_TRIP,
  overrides: { memberCount?: number; activityCount?: number } = {},
) {
  return {
    id: trip.id,
    name: trip.name,
    description: trip.description,
    currency: trip.currency,
    status: trip.status,
    createdAt: trip.createdAt,
    createdById: trip.createdById,
    memberCount: overrides.memberCount ?? trip.members.length,
    activityCount:
      overrides.activityCount ?? trip._count?.businessEvents ?? 0,
  };
}

function compactTrips(
  overrides: Partial<
    Record<string, { memberCount?: number; activityCount?: number }>
  > = {},
) {
  return TRIPS.map((trip) => compactTrip(trip, overrides[trip.id] ?? {}));
}

async function openTripsList(page: Page): Promise<void> {
  await page
    .locator('.sidebar-nav')
    .getByRole('link', { name: 'Trips', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Your Trips', level: 1 }),
  ).toBeVisible();
  await waitForStable(page);
}

test.describe('WP4 browser cache policy', () => {
  test('repeat navigation inside TTL issues zero trip list/detail network GETs', async ({
    page,
    apiMocks,
  }, testInfo) => {
    skipUnlessCacheProject(testInfo);
    const { theme } = projectMatrix(testInfo);

    await openView(page, '/trips', { theme, authenticated: true });
    await expect(
      page.getByRole('heading', { name: 'Your Trips', level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 2 }),
    ).toBeVisible();
    await waitForStable(page);

    const listGets = () =>
      apiMocks.requests.filter((request) => request === 'GET /api/trips?view=compact')
        .length;
    const detailGets = () =>
      apiMocks.requests.filter(
        (request) => request === `GET /api/trips/${ACTIVE_TRIP_ID}`,
      ).length;
    expect(listGets()).toBe(1);
    expect(detailGets()).toBe(0);

    await page.getByRole('link', { name: ACTIVE_TRIP.name }).click();
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 1 }),
    ).toBeVisible();
    await expect(
      page.locator('.balance-chart.balance-chart--go'),
    ).toBeVisible();
    await waitForStable(page);
    expect(detailGets()).toBe(1);
    const afterFirstVisit = apiMocks.requests.length;

    await openTripsList(page);
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 2 }),
    ).toBeVisible();
    await page.getByRole('link', { name: ACTIVE_TRIP.name }).click();
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 1 }),
    ).toBeVisible();
    await expect(
      page.locator('.balance-chart.balance-chart--go'),
    ).toBeVisible();
    await waitForStable(page);

    const repeatRequests = apiMocks.requests.slice(afterFirstVisit);
    console.log(
      'CACHE_REPEAT_NAV',
      JSON.stringify({
        listGets: listGets(),
        detailGets: detailGets(),
        repeatRequests,
        totalRecordedRequests: apiMocks.requests.length,
      }),
    );
    expect(repeatRequests).toEqual([]);
    expect(listGets()).toBe(1);
    expect(detailGets()).toBe(1);
    apiMocks.assertNoUnmockedRequests();
  });

  test('archived trip reads stay cached and read-only on revisit', async ({
    page,
    apiMocks,
  }, testInfo) => {
    skipUnlessCacheProject(testInfo);
    const { theme } = projectMatrix(testInfo);

    await openView(page, '/trips', { theme, authenticated: true });
    await expect(
      page.getByRole('heading', { name: ARCHIVED_TRIP.name, level: 2 }),
    ).toBeVisible();
    await waitForStable(page);

    const archivedDetail = `GET /api/trips/${ARCHIVED_TRIP_ID}`;
    const archivedGets = () =>
      apiMocks.requests.filter((request) => request === archivedDetail).length;

    await page.getByRole('link', { name: ARCHIVED_TRIP.name }).click();
    await expect(
      page.getByRole('heading', { name: ARCHIVED_TRIP.name, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText('This trip is archived and read-only'),
    ).toBeVisible();
    await expect(page.locator('.balance-chart.balance-chart--go')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add expense' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'More actions' })).toHaveCount(
      0,
    );
    await waitForStable(page);
    expect(archivedGets()).toBe(1);
    const afterFirstArchivedRead = apiMocks.requests.length;

    await openTripsList(page);
    await page.getByRole('link', { name: ARCHIVED_TRIP.name }).click();
    await expect(
      page.getByRole('heading', { name: ARCHIVED_TRIP.name, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText('This trip is archived and read-only'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add expense' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'More actions' })).toHaveCount(
      0,
    );
    await waitForStable(page);

    const repeatRequests = apiMocks.requests.slice(afterFirstArchivedRead);
    console.log(
      'CACHE_ARCHIVED_REVISIT',
      JSON.stringify({
        archivedDetailGets: archivedGets(),
        writeControls: {
          addExpense: await page
            .getByRole('button', { name: 'Add expense' })
            .count(),
          moreActions: await page
            .getByRole('button', { name: 'More actions' })
            .count(),
        },
        repeatRequests,
      }),
    );
    expect(archivedGets()).toBe(1);
    expect(repeatRequests).toEqual([]);
    apiMocks.assertNoUnmockedRequests();
  });

  test('creating an expense refreshes trip activity counts in the list and detail', async ({
    page,
  }, testInfo) => {
    skipUnlessCacheProject(testInfo);
    const { theme } = projectMatrix(testInfo);

    let activityCount = ACTIVE_EVENTS.length;
    const calls: string[] = [];
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const method = request.method().toUpperCase();
      const url = new URL(request.url());
      const entry = `${method} ${url.pathname}${url.search}`;

      if (
        method === 'GET' &&
        url.pathname === '/api/trips' &&
        url.searchParams.get('view') === 'compact'
      ) {
        calls.push(entry);
        await fulfillJson(
          route,
          compactTrips({
            [ACTIVE_TRIP_ID]: { activityCount },
          }),
        );
        return;
      }
      if (
        method === 'GET' &&
        url.pathname === `/api/trips/${ACTIVE_TRIP_ID}`
      ) {
        calls.push(entry);
        await fulfillJson(route, {
          ...ACTIVE_TRIP,
          _count: { businessEvents: activityCount },
        });
        return;
      }
      if (
        method === 'POST' &&
        url.pathname === `/api/trips/${ACTIVE_TRIP_ID}/events/shared-expense`
      ) {
        calls.push(entry);
        activityCount += 1;
        await fulfillJson(route, { id: 'event-new-expense' });
        return;
      }
      await route.fallback();
    });

    const listKey = 'GET /api/trips?view=compact';
    const detailKey = `GET /api/trips/${ACTIVE_TRIP_ID}`;
    const postKey = `POST /api/trips/${ACTIVE_TRIP_ID}/events/shared-expense`;

    // Every trip list/detail request in this test is recorded by the override
    // above (the stateful list/detail responses are needed to observe the
    // refreshed activity count).
    await openView(page, '/trips', { theme, authenticated: true });
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 2 }),
    ).toBeVisible();
    await waitForStable(page);
    const activeCard = page
      .locator('.trip-card')
      .filter({ hasText: ACTIVE_TRIP.name });
    await expect(activeCard).toContainText(`${ACTIVE_EVENTS.length} activities`);
    expect(calls.filter((entry) => entry === listKey)).toHaveLength(1);

    await activeCard.click();
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 1 }),
    ).toBeVisible();
    await waitForStable(page);
    expect(calls.filter((entry) => entry === detailKey)).toHaveLength(1);

    await page.getByRole('button', { name: 'Add expense' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add expense' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Amount (LKR)').fill('100');
    await dialog.getByRole('button', { name: 'Alice Perera' }).click();
    await expect(
      dialog.getByText('Payer amounts cover the full total'),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Add expense' }).click();

    await expect.poll(() => calls.filter((entry) => entry === postKey).length).toBe(1);
    await expect.poll(() => calls.filter((entry) => entry === detailKey).length).toBe(2);
    await expect.poll(() => calls.filter((entry) => entry === listKey).length).toBe(2);
    await expect(dialog).toHaveCount(0);

    // Sidebar trip chips render the compact trip list; the detail refetch also
    // completed. Both received the incremented count from the server.
    const sidebarChip = page
      .locator('.sidebar-trip-chip')
      .filter({ hasText: ACTIVE_TRIP.name });
    await expect(sidebarChip).toContainText(`${activityCount} activities`);
    expect(activityCount).toBe(ACTIVE_EVENTS.length + 1);

    await openTripsList(page);
    const refreshedCard = page
      .locator('.trip-card')
      .filter({ hasText: ACTIVE_TRIP.name });
    await expect(refreshedCard).toContainText(`${activityCount} activities`);
    // Navigation reused the invalidated/refetched list; no third list GET.
    expect(calls.filter((entry) => entry === listKey)).toHaveLength(2);

    console.log(
      'CACHE_EVENT_INVALIDATION',
      JSON.stringify({
        initialActivities: ACTIVE_EVENTS.length,
        updatedActivities: activityCount,
        listGets: calls.filter((entry) => entry === listKey).length,
        detailGets: calls.filter((entry) => entry === detailKey).length,
        postCount: calls.filter((entry) => entry === postKey).length,
        uiListText: await refreshedCard.innerText(),
      }),
    );
  });

  test('adding a member refreshes trip-list memberCount and trip detail', async ({
    page,
  }, testInfo) => {
    skipUnlessCacheProject(testInfo);
    const { theme } = projectMatrix(testInfo);

    const members = [...ACTIVE_TRIP.members];
    const newMember = {
      id: 'member-carol',
      tripId: ACTIVE_TRIP_ID,
      userId: 'user-carol',
      user: {
        id: 'user-carol',
        name: 'Carol Perera',
        email: 'carol@example.com',
      },
      role: 'MEMBER' as const,
      joinedAt: '2026-07-10T00:00:00.000Z',
      leftAt: null,
    };
    let memberAdded = false;
    const calls: string[] = [];
    const listKey = 'GET /api/trips?view=compact';
    const detailKey = `GET /api/trips/${ACTIVE_TRIP_ID}`;
    const balancesKey = `GET /api/trips/${ACTIVE_TRIP_ID}/ledger/balances`;
    const postKey = `POST /api/trips/${ACTIVE_TRIP_ID}/members`;

    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const method = request.method().toUpperCase();
      const url = new URL(request.url());

      if (
        method === 'GET' &&
        url.pathname === '/api/trips' &&
        url.searchParams.get('view') === 'compact'
      ) {
        calls.push(listKey);
        await fulfillJson(
          route,
          compactTrips({
            [ACTIVE_TRIP_ID]: {
              memberCount: members.length,
              activityCount: ACTIVE_EVENTS.length,
            },
          }),
        );
        return;
      }
      if (
        method === 'GET' &&
        url.pathname === `/api/trips/${ACTIVE_TRIP_ID}`
      ) {
        calls.push(detailKey);
        await fulfillJson(route, {
          ...ACTIVE_TRIP,
          members: [...members],
          _count: { businessEvents: ACTIVE_EVENTS.length },
        });
        return;
      }
      if (
        method === 'GET' &&
        url.pathname === `/api/trips/${ACTIVE_TRIP_ID}/ledger/balances`
      ) {
        calls.push(balancesKey);
        await fulfillJson(route, {
          ...ACTIVE_BALANCES,
          balances: memberAdded
            ? [
                ...ACTIVE_BALANCES.balances,
                {
                  memberId: newMember.id,
                  userId: newMember.userId,
                  userName: newMember.user.name,
                  userEmail: newMember.user.email,
                  role: newMember.role,
                  balance: 0,
                },
              ]
            : ACTIVE_BALANCES.balances,
        });
        return;
      }
      if (
        method === 'POST' &&
        url.pathname === `/api/trips/${ACTIVE_TRIP_ID}/members`
      ) {
        calls.push(postKey);
        if (!memberAdded) {
          memberAdded = true;
          members.push(newMember);
        }
        await fulfillJson(route, newMember);
        return;
      }
      await route.fallback();
    });

    await openView(page, '/trips', { theme, authenticated: true });
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 2 }),
    ).toBeVisible();
    await waitForStable(page);
    const activeCard = page
      .locator('.trip-card')
      .filter({ hasText: ACTIVE_TRIP.name });
    await expect(activeCard).toContainText('4 travelers');
    expect(calls.filter((entry) => entry === listKey)).toHaveLength(1);

    await activeCard.click();
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 1 }),
    ).toBeVisible();
    await expect(page.locator('.dashboard-sub')).toContainText('4 travelers');
    await waitForStable(page);
    expect(calls.filter((entry) => entry === detailKey)).toHaveLength(1);

    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Add member' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add member' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Email address').fill('carol@example.com');
    await dialog.getByRole('button', { name: 'Add member' }).click();

    await expect.poll(() => calls.filter((entry) => entry === postKey).length).toBe(1);
    await expect.poll(() => calls.filter((entry) => entry === detailKey).length).toBe(2);
    await expect.poll(() => calls.filter((entry) => entry === listKey).length).toBe(2);
    await expect(
      page.locator('.dashboard-sub'),
    ).toContainText('5 travelers');
    await expect(dialog).toHaveCount(0);

    await openTripsList(page);
    const refreshedCard = page
      .locator('.trip-card')
      .filter({ hasText: ACTIVE_TRIP.name });
    await expect(refreshedCard).toContainText('5 travelers');
    expect(calls.filter((entry) => entry === listKey)).toHaveLength(2);
    expect(calls.filter((entry) => entry === balancesKey)).toHaveLength(2);

    console.log(
      'CACHE_MEMBER_INVALIDATION',
      JSON.stringify({
        initialMemberCount: ACTIVE_TRIP.members.length,
        updatedMemberCount: members.length,
        listGets: calls.filter((entry) => entry === listKey).length,
        detailGets: calls.filter((entry) => entry === detailKey).length,
        balancesGets: calls.filter((entry) => entry === balancesKey).length,
        postCount: calls.filter((entry) => entry === postKey).length,
        uiListText: await refreshedCard.innerText(),
      }),
    );
  });

  test('sign out then sign in as another account never shows the prior user trips', async ({
    page,
  }, testInfo) => {
    skipUnlessCacheProject(testInfo);
    const { theme } = projectMatrix(testInfo);

    const BOB_AUTH = {
      accessToken: 'bob-access-token',
      refreshToken: 'bob-refresh-token',
      user: {
        id: 'user-bob-account',
        name: 'Bob Account',
        email: 'bob@example.com',
      },
    };
    const BOB_TRIP = {
      id: 'trip-bob-bali',
      name: 'Bob Bali Getaway',
      description: 'Bob private trip',
      currency: 'IDR',
      status: 'ACTIVE',
      createdAt: '2026-06-01T00:00:00.000Z',
      createdById: 'user-bob-account',
      memberCount: 2,
      activityCount: 3,
    };
    let account: 'alice' | 'bob' = 'alice';
    const tripListGets: string[] = [];
    const authRequests: string[] = [];

    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const method = request.method().toUpperCase();
      const url = new URL(request.url());

      if (method === 'GET' && url.pathname === '/api/trips') {
        tripListGets.push(account);
        if (account === 'bob') {
          // Keep the Bob list loading long enough to fail if Alice's cached
          // trips were still rendered from memory under the 5-minute TTL.
          await new Promise((resolve) => setTimeout(resolve, 400));
          await fulfillJson(route, [BOB_TRIP]);
        } else {
          await fulfillJson(route, compactTrips());
        }
        return;
      }
      if (method === 'POST' && url.pathname === '/api/auth/logout') {
        authRequests.push('POST /api/auth/logout');
        await fulfillJson(route, { success: true });
        return;
      }
      if (method === 'POST' && url.pathname === '/api/auth/login') {
        authRequests.push('POST /api/auth/login');
        const body = request.postDataJSON() as { email?: string };
        if (body.email !== 'bob@example.com') {
          await route.fulfill({
            status: 401,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Invalid email or password' }),
          });
          return;
        }
        account = 'bob';
        await fulfillJson(route, BOB_AUTH);
        return;
      }
      await route.fallback();
    });

    await openView(page, '/trips', { theme, authenticated: true });
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 2 }),
    ).toBeVisible();
    await waitForStable(page);
    expect(tripListGets).toEqual(['alice']);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(
      page.getByRole('heading', { name: 'Welcome back', level: 1 }),
    ).toBeVisible();
    await expect(page.getByText(ACTIVE_TRIP.name)).toHaveCount(0);

    await page.getByLabel('Email').fill('bob@example.com');
    await page.locator('#login-password').fill('bob-password');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(
      page.getByRole('heading', { name: 'Your Trips', level: 1 }),
    ).toBeVisible();
    // While Bob's list is still loading, Alice's cached trips must be absent.
    await expect(page.getByText(ACTIVE_TRIP.name)).toHaveCount(0);
    expect(
      page.locator('.skeleton, .trips-list-loading'),
      'loading state is truthful while the new account list is in flight',
    ).not.toHaveCount(0);

    await expect(
      page.getByRole('heading', { name: BOB_TRIP.name, level: 2 }),
    ).toBeVisible();
    await expect(page.getByText(ACTIVE_TRIP.name)).toHaveCount(0);
    expect(tripListGets).toEqual(['alice', 'bob']);
    expect(authRequests).toEqual([
      'POST /api/auth/logout',
      'POST /api/auth/login',
    ]);

    console.log(
      'CACHE_CROSS_ACCOUNT',
      JSON.stringify({
        tripListGets,
        authRequests,
        bobTripVisible: await page
          .getByRole('heading', { name: BOB_TRIP.name, level: 2 })
          .isVisible(),
        aliceTripCount: await page.getByText(ACTIVE_TRIP.name).count(),
      }),
    );
  });

  test('reload drops the in-memory cache and refetches trips list and detail', async ({
    page,
    apiMocks,
  }, testInfo) => {
    skipUnlessCacheProject(testInfo);
    const { theme } = projectMatrix(testInfo);

    const listGets = () =>
      apiMocks.requests.filter(
        (request) => request === 'GET /api/trips?view=compact',
      ).length;
    const detailGets = () =>
      apiMocks.requests.filter(
        (request) => request === `GET /api/trips/${ACTIVE_TRIP_ID}`,
      ).length;

    await openView(page, '/trips', { theme, authenticated: true });
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 2 }),
    ).toBeVisible();
    await waitForStable(page);
    await page.getByRole('link', { name: ACTIVE_TRIP.name }).click();
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 1 }),
    ).toBeVisible();
    await expect(page.locator('.balance-chart.balance-chart--go')).toBeVisible();
    await waitForStable(page);
    expect(listGets()).toBe(1);
    expect(detailGets()).toBe(1);

    await page.reload({ waitUntil: 'load' });
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 1 }),
    ).toBeVisible();
    await expect(page.locator('.balance-chart.balance-chart--go')).toBeVisible();
    await waitForStable(page);
    await expect.poll(detailGets).toBe(2);

    await openTripsList(page);
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 2 }),
    ).toBeVisible();
    await waitForStable(page);
    await expect.poll(listGets).toBe(2);

    console.log(
      'CACHE_RELOAD',
      JSON.stringify({
        listGets: listGets(),
        detailGets: detailGets(),
        totalRequests: apiMocks.requests.length,
      }),
    );
    apiMocks.assertNoUnmockedRequests();
  });

  test('forced 401 with failed refresh signs out, clears cached trips, and returns to login', async ({
    page,
    apiMocks,
  }, testInfo) => {
    skipUnlessCacheProject(testInfo);
    const { theme } = projectMatrix(testInfo);

    let force401 = false;
    const authCalls: string[] = [];
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const method = request.method().toUpperCase();
      const url = new URL(request.url());

      if (
        force401 &&
        method === 'GET' &&
        url.pathname === `/api/trips/${ACTIVE_TRIP_ID}`
      ) {
        authCalls.push(`401 GET /api/trips/${ACTIVE_TRIP_ID}`);
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Unauthorized' }),
        });
        return;
      }
      if (
        force401 &&
        method === 'POST' &&
        url.pathname === '/api/auth/refresh'
      ) {
        authCalls.push('401 POST /api/auth/refresh');
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Refresh token rejected' }),
        });
        return;
      }
      if (method === 'POST' && url.pathname === '/api/auth/login') {
        authCalls.push('200 POST /api/auth/login');
        await fulfillJson(route, {
          accessToken: 'alice-access-token',
          refreshToken: 'alice-refresh-token',
          user: CURRENT_USER,
        });
        return;
      }
      await route.fallback();
    });

    const listGets = () =>
      apiMocks.requests.filter(
        (request) => request === 'GET /api/trips?view=compact',
      ).length;

    await openView(page, '/trips', { theme, authenticated: true });
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 2 }),
    ).toBeVisible();
    await waitForStable(page);
    expect(listGets()).toBe(1);

    force401 = true;
    await page.getByRole('link', { name: ACTIVE_TRIP.name }).click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole('heading', { name: 'Welcome back', level: 1 }),
    ).toBeVisible();
    await expect(page.getByText(ACTIVE_TRIP.name)).toHaveCount(0);
    expect(authCalls).toEqual([
      `401 GET /api/trips/${ACTIVE_TRIP_ID}`,
      '401 POST /api/auth/refresh',
    ]);

    const persisted = await page.evaluate(() => {
      const raw = window.localStorage.getItem('tally-auth');
      return raw ? (JSON.parse(raw) as { state: Record<string, unknown> }) : null;
    });
    expect(persisted?.state.user).toBeNull();
    expect(persisted?.state.token).toBeNull();
    expect(persisted?.state.isAuthenticated).toBe(false);

    // Signing back in after forced sign-out must fetch a fresh list: no trip
    // data from the cleared cache may render.
    await page.getByLabel('Email').fill('alice@example.com');
    await page.locator('#login-password').fill('correct-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(
      page.getByRole('heading', { name: 'Your Trips', level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 2 }),
    ).toBeVisible();
    await waitForStable(page);
    await expect.poll(listGets).toBe(2);
    expect(authCalls).toEqual([
      `401 GET /api/trips/${ACTIVE_TRIP_ID}`,
      '401 POST /api/auth/refresh',
      '200 POST /api/auth/login',
    ]);

    console.log(
      'CACHE_FORCED_401',
      JSON.stringify({
        authCalls,
        listGets: listGets(),
        persistedStateAfter401: persisted?.state,
      }),
    );
  });
});

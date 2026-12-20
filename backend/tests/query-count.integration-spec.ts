import { Test, TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as bcrypt from 'bcrypt';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const supertest = require('supertest') as (
  app: unknown,
) => import('supertest').SuperTest<import('supertest').Test>;

// Must precede AppModule evaluation so ConfigModule validates NODE_ENV=test
// (throttler skipped, non-production query instrumentation active).
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL ??= 'warn';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { AppModule } = require('../src/app.module') as typeof import('../src/app.module');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { configureApp } = require('../src/main') as typeof import('../src/main');

import { PrismaService } from '../src/common/prisma/prisma.service';
import {
  QUERY_COUNT_HEADER,
  QUERY_DURATION_HEADER,
} from '../src/common/observability/query-metrics';
import { attachRefundedTotals } from '../src/events/event-payload';
import {
  DEFAULT_FIXTURE_PASSWORD,
  FIXTURE_DATASETS,
  FIXTURE_HOT_TRIP_NAME,
  FIXTURE_PASSWORD_ENV,
  type FixtureDatasetKey,
} from '../scripts/fixture-contract';
import {
  assertLocalDatabaseUrl,
  seedDataset,
} from '../scripts/seed-fixture';

/**
 * WP1 — query-count regression proof and attachRefundedTotals regressions.
 *
 * Boots the real AppModule with the production bootstrap wiring
 * (configureApp) so the non-production query counter is active, seeds both
 * additive `v12perf_` fixture datasets against the local Compose database
 * only, and measures Prisma Client query calls per read request from the
 * `x-query-count` response header.
 */

const MAX_QUERIES_PER_READ = 12;
const READ_ROUTE_KEYS: FixtureDatasetKey[] = ['small', 'representative'];

interface DatasetContext {
  key: FixtureDatasetKey;
  token: string;
  userId: string;
  tripId: string;
  eventId: string;
  ownerMemberId: string;
}

interface FixtureFacts {
  userTripCount: number;
  hotTripEvents: number;
  hotTripPostings: number;
  activeMembers: number;
  ownerPostings: number;
}

interface RouteSpec {
  route: string;
  expected: number;
  path: (context: DatasetContext) => string;
  assertCardinality: (
    context: DatasetContext,
    body: any,
    facts: FixtureFacts,
  ) => void;
}

const AUTH_TRIP_ID = 'v12wp1_auth_trip';
const OTHER_TRIP_ID = 'v12wp1_other_trip';
const MISSING_TRIP_ID = 'v12wp1_missing_trip';

describe('WP1 — query-count regression suite (read routes)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const contexts = {} as Record<FixtureDatasetKey, DatasetContext>;
  const factsByDataset = {} as Record<FixtureDatasetKey, FixtureFacts>;

  let authTokens: {
    owner: string;
    nonMember: string;
    departed: string;
    crossTeam: string;
  };

  const getTestDbUrl = () =>
    process.env.DATABASE_URL || process.env.TEST_DATABASE_URL || '';

  const request = () => supertest(app.getHttpServer());

  const getAs = (
    token: string,
    path: string,
  ): import('supertest').Test => {
    const req = request().get(path);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  const login = async (
    email: string,
    password: string,
  ): Promise<{ token: string; userId: string }> => {
    const res = await request()
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    return {
      token: res.body.accessToken as string,
      userId: res.body.user.id as string,
    };
  };

  const queryCountOf = (
    headers: Record<string, unknown>,
  ): number => {
    const raw = headers[QUERY_COUNT_HEADER];
    expect(typeof raw).toBe('string');
    const value = Number(raw);
    expect(Number.isInteger(value)).toBe(true);
    return value;
  };

  beforeAll(async () => {
    const dbUrl = getTestDbUrl();
    if (!dbUrl) {
      throw new Error(
        'DATABASE_URL must point at the local Compose tally database',
      );
    }
    assertLocalDatabaseUrl(dbUrl);
    process.env.DATABASE_URL = dbUrl;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureApp(app as NestExpressApplication);
    await app.init();
    prisma = moduleFixture.get<PrismaService>(PrismaService);

    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "Posting", "Attachment", "BusinessEvent", "Member", "Trip", "User", "RefreshToken", "SecurityQuestion", "PasswordResetToken" CASCADE;`,
    );

    const password =
      process.env[FIXTURE_PASSWORD_ENV] ?? DEFAULT_FIXTURE_PASSWORD;
    const passwordHash = await bcrypt.hash(password, 12);

    const smallReport = await seedDataset(prisma, 'small', passwordHash);
    const representativeReport = await seedDataset(
      prisma,
      'representative',
      passwordHash,
    );
    expect(smallReport.action).toBe('seeded');
    expect(representativeReport.action).toBe('seeded');

    // Additive v12wp1_ authorization-contract fixtures (not part of the
    // cardinality datasets): one active owner, one departed member, one
    // non-member and a member of a different trip.
    await prisma.user.createMany({
      data: [
        {
          id: 'v12wp1_owner',
          name: 'V12 WP1 Owner',
          email: 'v12wp1_owner@example.test',
          passwordHash,
        },
        {
          id: 'v12wp1_departed',
          name: 'V12 WP1 Departed',
          email: 'v12wp1_departed@example.test',
          passwordHash,
        },
        {
          id: 'v12wp1_nonmember',
          name: 'V12 WP1 Nonmember',
          email: 'v12wp1_nonmember@example.test',
          passwordHash,
        },
        {
          id: 'v12wp1_crossteam',
          name: 'V12 WP1 Cross Team',
          email: 'v12wp1_crossteam@example.test',
          passwordHash,
        },
      ],
    });
    await prisma.trip.createMany({
      data: [
        {
          id: AUTH_TRIP_ID,
          name: 'V12 WP1 Auth Trip',
          description: 'v1.2 WP1 authorization contract fixture',
          currency: 'LKR',
          status: 'ACTIVE',
          createdById: 'v12wp1_owner',
        },
        {
          id: OTHER_TRIP_ID,
          name: 'V12 WP1 Other Team Trip',
          description: 'v1.2 WP1 cross-team fixture',
          currency: 'USD',
          status: 'ACTIVE',
          createdById: 'v12wp1_crossteam',
        },
      ],
    });
    await prisma.member.createMany({
      data: [
        {
          id: 'v12wp1_auth_mem_owner',
          tripId: AUTH_TRIP_ID,
          userId: 'v12wp1_owner',
          role: 'OWNER',
          joinedAt: new Date('2026-01-01T00:00:00.000Z'),
          leftAt: null,
        },
        {
          id: 'v12wp1_auth_mem_departed',
          tripId: AUTH_TRIP_ID,
          userId: 'v12wp1_departed',
          role: 'MEMBER',
          joinedAt: new Date('2026-01-01T00:01:00.000Z'),
          leftAt: new Date('2026-02-01T00:00:00.000Z'),
        },
        {
          id: 'v12wp1_other_mem_owner',
          tripId: OTHER_TRIP_ID,
          userId: 'v12wp1_crossteam',
          role: 'OWNER',
          joinedAt: new Date('2026-01-01T00:00:00.000Z'),
          leftAt: null,
        },
      ],
    });

    const ownerAuth = await login('v12wp1_owner@example.test', password);
    const nonMemberAuth = await login(
      'v12wp1_nonmember@example.test',
      password,
    );
    const departedAuth = await login(
      'v12wp1_departed@example.test',
      password,
    );
    const crossTeamAuth = await login(
      'v12wp1_crossteam@example.test',
      password,
    );
    authTokens = {
      owner: ownerAuth.token,
      nonMember: nonMemberAuth.token,
      departed: departedAuth.token,
      crossTeam: crossTeamAuth.token,
    };

    for (const key of READ_ROUTE_KEYS) {
      const contract = FIXTURE_DATASETS[key];
      const auth = await login(contract.email, password);
      const tripsRes = await getAs(auth.token, '/trips').expect(200);
      const trips = tripsRes.body as Array<{ id: string; name: string }>;
      const hotTrip = trips.find(
        (trip) => trip.id === contract.hotTripId,
      );
      if (!hotTrip) {
        throw new Error(
          `Fixture hot trip ${contract.hotTripId} missing for dataset ${key}`,
        );
      }
      expect(
        trips.some((trip) => trip.name === FIXTURE_HOT_TRIP_NAME),
      ).toBe(true);

      const eventsRes = await getAs(
        auth.token,
        `/trips/${contract.hotTripId}/events?page=1`,
      ).expect(200);
      const eventId = (eventsRes.body.items as Array<{ id: string }>)[0]?.id;
      if (!eventId) {
        throw new Error(`Fixture event missing for dataset ${key}`);
      }

      const membersRes = await getAs(
        auth.token,
        `/trips/${contract.hotTripId}/members`,
      ).expect(200);
      const members = membersRes.body as Array<{
        id: string;
        user: { id: string };
      }>;
      const ownerMember =
        members.find((member) => member.user.id === auth.userId) ??
        members[0];
      if (!ownerMember) {
        throw new Error(`Fixture member missing for dataset ${key}`);
      }

      contexts[key] = {
        key,
        token: auth.token,
        userId: auth.userId,
        tripId: contract.hotTripId,
        eventId,
        ownerMemberId: ownerMember.id,
      };

      const [
        userTripCount,
        hotTripEvents,
        hotTripPostings,
        activeMembers,
        ownerPostings,
      ] = await Promise.all([
        prisma.trip.count({
          where: {
            members: {
              some: { userId: auth.userId, leftAt: null },
            },
          },
        }),
        prisma.businessEvent.count({
          where: { tripId: contract.hotTripId },
        }),
        prisma.posting.count({
          where: { businessEvent: { tripId: contract.hotTripId } },
        }),
        prisma.member.count({
          where: { tripId: contract.hotTripId, leftAt: null },
        }),
        prisma.posting.count({ where: { memberId: ownerMember.id } }),
      ]);

      factsByDataset[key] = {
        userTripCount,
        hotTripEvents,
        hotTripPostings,
        activeMembers,
        ownerPostings,
      };
    }
  }, 180_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('seeds the additive v12perf_ fixtures with 2-vs-25 parent trips and 10-vs-5,000-event / 3-vs-20-member children', () => {
    expect(factsByDataset.small).toMatchObject({
      userTripCount: 2,
      hotTripEvents: 10,
      hotTripPostings: 25,
      activeMembers: 3,
    });
    expect(factsByDataset.representative).toMatchObject({
      userTripCount: 25,
      hotTripEvents: 5000,
      hotTripPostings: 25000,
      activeMembers: 20,
    });
    expect(factsByDataset.representative.ownerPostings).toBeGreaterThan(950);
    expect(factsByDataset.small.ownerPostings).toBeLessThan(950);
  });

  const routeSpecs: RouteSpec[] = [
    {
      route: 'GET /trips',
      expected: 1,
      path: () => '/trips',
      assertCardinality: (context, body) => {
        expect(body).toHaveLength(
          context.key === 'small' ? 2 : 25,
        );
      },
    },
    {
      route: 'GET /trips?view=compact',
      expected: 1,
      path: () => '/trips?view=compact',
      assertCardinality: (context, body) => {
        expect(body).toHaveLength(context.key === 'small' ? 2 : 25);
        for (const trip of body as Array<Record<string, unknown>>) {
          expect(trip).not.toHaveProperty('members');
          expect(trip).not.toHaveProperty('_count');
          expect(typeof trip.memberCount).toBe('number');
          expect(typeof trip.activityCount).toBe('number');
        }
        const hotTrip = (body as Array<{ id: string }>).find(
          (trip) => trip.id === context.tripId,
        );
        expect(hotTrip).toMatchObject({
          memberCount: context.key === 'small' ? 3 : 20,
          activityCount: context.key === 'small' ? 10 : 5000,
        });
      },
    },
    {
      route: 'GET /trips/:id',
      expected: 2,
      path: (context) => `/trips/${context.tripId}`,
      assertCardinality: (context, body) => {
        expect(body.id).toBe(context.tripId);
        expect(body.members).toHaveLength(
          context.key === 'small' ? 3 : 20,
        );
        expect(body._count.businessEvents).toBe(
          context.key === 'small' ? 10 : 5000,
        );
      },
    },
    {
      route: 'GET /trips/:id/summary',
      expected: 4,
      path: (context) => `/trips/${context.tripId}/summary`,
      assertCardinality: (context, body, facts) => {
        expect(body.tripId).toBe(context.tripId);
        expect(body.recentEvents).toHaveLength(5);
        expect(facts.hotTripEvents).toBe(
          context.key === 'small' ? 10 : 5000,
        );
      },
    },
    {
      route: 'GET /trips/:tripId/events?page=1',
      expected: 4,
      path: (context) => `/trips/${context.tripId}/events?page=1`,
      assertCardinality: (context, body) => {
        expect(body.items).toHaveLength(
          context.key === 'small' ? 10 : 50,
        );
        expect(body.total).toBe(context.key === 'small' ? 10 : 5000);
      },
    },
    {
      route: 'GET /trips/:tripId/events?page=1&view=compact',
      expected: 4,
      path: (context) =>
        `/trips/${context.tripId}/events?page=1&view=compact`,
      assertCardinality: (context, body) => {
        expect(body.items).toHaveLength(
          context.key === 'small' ? 10 : 50,
        );
        expect(body.total).toBe(context.key === 'small' ? 10 : 5000);
        for (const item of body.items as Array<Record<string, unknown>>) {
          expect(item).not.toHaveProperty('postings');
          expect(item).not.toHaveProperty('metadata');
          expect(typeof item.refundedTotal).toBe('number');
          expect(item).toHaveProperty('type');
          expect(item).toHaveProperty('notes');
          expect(item).toHaveProperty('category');
          expect(item).toHaveProperty('amount');
          expect(item).toHaveProperty('createdAt');
          expect(item).toHaveProperty('createdBy');
        }
        if (context.key === 'representative') {
          const nonZero = (
            body.items as Array<{ id: string; refundedTotal: number }>
          )
            .filter((item) => item.refundedTotal !== 0)
            .map((item) => [item.id, item.refundedTotal])
            .sort();
          const prefix = context.tripId;
          const eventId = (index: number) =>
            `${prefix}_e${String(index).padStart(5, '0')}`;
          expect(nonZero).toEqual(
            [
              [eventId(4950), 4674],
              [eventId(4951), 3150],
              [eventId(4971), 1150],
            ].sort(),
          );
        }
      },
    },
    {
      route: 'GET /trips/:tripId/events/:id',
      expected: 3,
      path: (context) =>
        `/trips/${context.tripId}/events/${context.eventId}`,
      assertCardinality: (context, body) => {
        expect(body.id).toBe(context.eventId);
        expect(Array.isArray(body.postings)).toBe(true);
      },
    },
    {
      route: 'GET /trips/:tripId/members',
      expected: 2,
      path: (context) => `/trips/${context.tripId}/members`,
      assertCardinality: (context, body) => {
        expect(body).toHaveLength(context.key === 'small' ? 3 : 20);
      },
    },
    {
      route: 'GET /trips/:tripId/ledger/balances',
      expected: 4,
      path: (context) => `/trips/${context.tripId}/ledger/balances`,
      assertCardinality: (context, body) => {
        expect(body.tripId).toBe(context.tripId);
        expect(body.balances).toHaveLength(
          context.key === 'small' ? 3 : 20,
        );
        expect(body.totalSum).toBe(0);
      },
    },
    {
      // WP3 lowered 6 -> 5: the window page query replaces the separate page
      // findMany + newer-postings transfer pair with one raw window read
      // (guard + member + count + aggregate + window read = 5).
      route: 'GET /trips/:tripId/ledger/members/:memberId?page=1',
      expected: 5,
      path: (context) =>
        `/trips/${context.tripId}/ledger/members/${context.ownerMemberId}?page=1`,
      assertCardinality: (context, body, facts) => {
        expect(body.total).toBe(facts.ownerPostings);
        expect(body.items).toHaveLength(
          Math.min(50, facts.ownerPostings),
        );
        if (context.key === 'representative') {
          expect(body.items).toHaveLength(50);
        }
      },
    },
    {
      // WP3 lowered 6 -> 5 (same window rewrite as page 1).
      route: 'GET /trips/:tripId/ledger/members/:memberId?page=20',
      expected: 5,
      path: (context) =>
        `/trips/${context.tripId}/ledger/members/${context.ownerMemberId}?page=20`,
      assertCardinality: (context, body, facts) => {
        expect(body.total).toBe(facts.ownerPostings);
        const expectedItems = Math.max(
          0,
          Math.min(50, facts.ownerPostings - 950),
        );
        expect(body.items).toHaveLength(expectedItems);
        if (context.key === 'small') {
          expect(body.items).toHaveLength(0);
        } else {
          expect(body.items).toHaveLength(50);
        }
      },
    },
    {
      route: 'GET /trips/:tripId/ledger',
      expected: 4,
      path: (context) => `/trips/${context.tripId}/ledger`,
      assertCardinality: (context, body, facts) => {
        expect(body.total).toBe(facts.hotTripPostings);
        expect(body.items).toHaveLength(
          Math.min(50, facts.hotTripPostings),
        );
        if (context.key === 'small') {
          expect(body.items).toHaveLength(25);
        } else {
          expect(body.items).toHaveLength(50);
        }
      },
    },
    {
      route: 'GET /trips/:tripId/settlements/suggestions',
      expected: 4,
      path: (context) =>
        `/trips/${context.tripId}/settlements/suggestions`,
      assertCardinality: (context, body, facts) => {
        expect(body.tripId).toBe(context.tripId);
        expect(Array.isArray(body.suggestedSettlements)).toBe(true);
        expect(facts.activeMembers).toBe(
          context.key === 'small' ? 3 : 20,
        );
      },
    },
  ];

  describe('read-route query counts', () => {
    for (const spec of routeSpecs) {
      it(`${spec.route} stays at an exact ${spec.expected}-query constant across small and representative cardinalities`, async () => {
        const countsByDataset: Record<FixtureDatasetKey, number[]> = {
          small: [],
          representative: [],
        };

        for (const key of READ_ROUTE_KEYS) {
          const context = contexts[key];
          for (let sample = 0; sample < 2; sample++) {
            const res = await getAs(context.token, spec.path(context));
            expect(res.status).toBe(200);
            expect(res.headers[QUERY_DURATION_HEADER]).toBeDefined();
            const count = queryCountOf(res.headers);
            expect(count).toBe(spec.expected);
            expect(count).toBeLessThanOrEqual(MAX_QUERIES_PER_READ);
            countsByDataset[key].push(count);
            if (sample === 0) {
              spec.assertCardinality(
                context,
                res.body,
                factsByDataset[key],
              );
            }
          }
        }

        expect(countsByDataset.small).toEqual([
          spec.expected,
          spec.expected,
        ]);
        expect(countsByDataset.representative).toEqual([
          spec.expected,
          spec.expected,
        ]);
        expect(countsByDataset.small).toEqual(
          countsByDataset.representative,
        );
        expect(
          Math.max(
            ...countsByDataset.small,
            ...countsByDataset.representative,
          ),
        ).toBeLessThanOrEqual(MAX_QUERIES_PER_READ);
      });
    }
  });

  describe('attachRefundedTotals regressions', () => {
    it('returns an empty array and issues no grouped query for an empty events page', async () => {
      const spy = jest.spyOn(prisma.businessEvent, 'groupBy');
      try {
        await expect(attachRefundedTotals(prisma, [])).resolves.toEqual([]);
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }

      const small = contexts.small;
      const res = await getAs(
        small.token,
        `/trips/${small.tripId}/events?page=2`,
      );
      expect(res.status).toBe(200);
      expect(res.body.items).toEqual([]);
      expect(res.body.total).toBe(10);
      expect(queryCountOf(res.headers)).toBe(3);
    });

    it('attaches refunded totals for a page mixing shared-expense and loan refund sources with one grouped query', async () => {
      const small = contexts.small;
      const res = await getAs(
        small.token,
        `/trips/${small.tripId}/events?page=1`,
      );
      expect(res.status).toBe(200);
      expect(queryCountOf(res.headers)).toBe(4);
      expect(res.body.items).toHaveLength(10);

      const items = res.body.items as Array<{
        id: string;
        type: string;
        amount: number;
        refundOfId: string | null;
        refundedTotal: number;
      }>;
      const byId = new Map(items.map((item) => [item.id, item]));
      const prefix = small.tripId;

      expect(byId.get(`${prefix}_e0`)).toMatchObject({
        type: 'SHARED_EXPENSE',
        amount: 12000,
        refundedTotal: 5000,
      });
      expect(byId.get(`${prefix}_e2`)).toMatchObject({
        type: 'LOAN',
        amount: 5000,
        refundedTotal: 2000,
      });
      expect(byId.get(`${prefix}_e3`)).toMatchObject({
        type: 'REFUND',
        refundOfId: `${prefix}_e0`,
        refundedTotal: 0,
      });
      expect(byId.get(`${prefix}_e8`)).toMatchObject({
        type: 'REFUND',
        refundOfId: `${prefix}_e2`,
        refundedTotal: 0,
      });
      expect(byId.get(`${prefix}_e9`)).toMatchObject({
        type: 'REFUND',
        refundOfId: `${prefix}_e0`,
        refundedTotal: 0,
      });
      expect(byId.get(`${prefix}_e7`)).toMatchObject({
        refundOfId: null,
        refundedTotal: 0,
      });

      const pageEvents = await prisma.businessEvent.findMany({
        where: { tripId: small.tripId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
      });
      const spy = jest.spyOn(prisma.businessEvent, 'groupBy');
      try {
        const attached = await attachRefundedTotals(prisma, pageEvents);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(attached).toHaveLength(10);
        expect(
          attached.find((event) => event.id === `${prefix}_e0`)
            ?.refundedTotal,
        ).toBe(5000);
        expect(
          attached.find((event) => event.id === `${prefix}_e2`)
            ?.refundedTotal,
        ).toBe(2000);
      } finally {
        spy.mockRestore();
      }
    });

    it('attaches refunded totals across a full 50-event page with tied timestamps using one grouped query', async () => {
      const representative = contexts.representative;
      const res = await getAs(
        representative.token,
        `/trips/${representative.tripId}/events?page=1`,
      );
      expect(res.status).toBe(200);
      expect(queryCountOf(res.headers)).toBe(4);
      expect(res.body.total).toBe(5000);

      const items = res.body.items as Array<{
        id: string;
        type: string;
        refundOfId: string | null;
        refundedTotal: number;
        createdAt: string;
      }>;
      expect(items).toHaveLength(50);
      // 50 events sit on 10 tied timestamps (five events each).
      expect(new Set(items.map((item) => item.createdAt)).size).toBe(10);

      const prefix = representative.tripId;
      const eventId = (index: number) =>
        `${prefix}_e${String(index).padStart(5, '0')}`;
      const byId = new Map(items.map((item) => [item.id, item]));

      expect(byId.get(eventId(4950))).toMatchObject({
        type: 'SHARED_EXPENSE',
        refundedTotal: 4674,
      });
      expect(byId.get(eventId(4951))).toMatchObject({
        type: 'SHARED_EXPENSE',
        refundedTotal: 3150,
      });
      expect(byId.get(eventId(4971))).toMatchObject({
        type: 'LOAN',
        refundedTotal: 1150,
      });
      expect(byId.get(eventId(4982))).toMatchObject({
        type: 'REFUND',
        refundOfId: eventId(4950),
        refundedTotal: 0,
      });
      expect(byId.get(eventId(4984))).toMatchObject({
        type: 'REFUND',
        refundOfId: eventId(4951),
        refundedTotal: 0,
      });
      expect(byId.get(eventId(4986))).toMatchObject({
        type: 'REFUND',
        refundOfId: eventId(4971),
        refundedTotal: 0,
      });

      const nonZero = items.filter((item) => item.refundedTotal !== 0);
      expect(nonZero.map((item) => [item.id, item.refundedTotal]).sort()).toEqual(
        [
          [eventId(4950), 4674],
          [eventId(4951), 3150],
          [eventId(4971), 1150],
        ].sort(),
      );
      expect(
        items.every((item) => typeof item.refundedTotal === 'number'),
      ).toBe(true);

      const pageEvents = await prisma.businessEvent.findMany({
        where: { tripId: representative.tripId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
      });
      const spy = jest.spyOn(prisma.businessEvent, 'groupBy');
      try {
        const attached = await attachRefundedTotals(prisma, pageEvents);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(attached).toHaveLength(50);
        expect(
          attached.find((event) => event.id === eventId(4950))
            ?.refundedTotal,
        ).toBe(4674);
        expect(
          attached.find((event) => event.id === eventId(4951))
            ?.refundedTotal,
        ).toBe(3150);
        expect(
          attached.find((event) => event.id === eventId(4971))
            ?.refundedTotal,
        ).toBe(1150);
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe('compact view contract (WP3)', () => {
    it('rejects unknown view values and accepts opt-in view=compact on trip and event lists', async () => {
      const small = contexts.small;
      await getAs(small.token, '/trips?view=full').expect(400);
      await getAs(small.token, '/trips?view=verbose').expect(400);
      await getAs(small.token, '/trips?view=COMPACT').expect(400);
      await getAs(
        small.token,
        `/trips/${small.tripId}/events?page=1&view=full`,
      ).expect(400);
      await getAs(
        small.token,
        `/trips/${small.tripId}/events?page=1&view=COMPACT`,
      ).expect(400);
      await getAs(small.token, '/trips?view=compact').expect(200);
      await getAs(
        small.token,
        `/trips/${small.tripId}/events?page=1&view=compact`,
      ).expect(200);
    });

    it('keeps default full payloads unchanged while compact rows match ids and refunded totals', async () => {
      const small = contexts.small;
      const trips = await getAs(small.token, '/trips').expect(200);
      expect(Array.isArray(trips.body)).toBe(true);
      for (const trip of trips.body as Array<Record<string, unknown>>) {
        expect(Array.isArray(trip.members)).toBe(true);
        expect(trip).not.toHaveProperty('memberCount');
        expect(trip).not.toHaveProperty('activityCount');
      }

      const fullEvents = await getAs(
        small.token,
        `/trips/${small.tripId}/events?page=1`,
      ).expect(200);
      const compactEvents = await getAs(
        small.token,
        `/trips/${small.tripId}/events?page=1&view=compact`,
      ).expect(200);
      expect(compactEvents.body.items.map((item: { id: string }) => item.id)).toEqual(
        fullEvents.body.items.map((item: { id: string }) => item.id),
      );
      const fullTotals = new Map(
        (
          fullEvents.body.items as Array<{
            id: string;
            refundedTotal: number;
          }>
        ).map((item) => [item.id, item.refundedTotal]),
      );
      for (const item of compactEvents.body.items as Array<{
        id: string;
        refundedTotal: number;
        postings?: unknown;
        metadata?: unknown;
      }>) {
        expect(item.refundedTotal).toBe(fullTotals.get(item.id));
        expect(item).not.toHaveProperty('postings');
        expect(item).not.toHaveProperty('metadata');
      }
      for (const item of fullEvents.body.items as Array<
        Record<string, unknown>
      >) {
        expect(Array.isArray(item.postings)).toBe(true);
        expect(item).toHaveProperty('createdBy');
        expect(item).toHaveProperty('refundedTotal');
      }

      const detail = await getAs(
        small.token,
        `/trips/${small.tripId}/events/${small.eventId}`,
      ).expect(200);
      expect(Array.isArray(detail.body.postings)).toBe(true);
      expect(detail.body).toHaveProperty('refundedTotal');
    });
  });

  describe('trip.findUnique candidate — authorization contract proof', () => {
    const candidateRoutes: { label: string; path: (tripId: string) => string }[] =
      [
        {
          label: 'GET /trips/:tripId/ledger/balances',
          path: (tripId) => `/trips/${tripId}/ledger/balances`,
        },
        {
          label: 'GET /trips/:tripId/settlements/suggestions',
          path: (tripId) => `/trips/${tripId}/settlements/suggestions`,
        },
        {
          label: 'GET /trips/:tripId/ledger',
          path: (tripId) => `/trips/${tripId}/ledger`,
        },
      ];

    const forbiddenTripFields = [
      'tripId',
      'name',
      'currency',
      'balances',
      'totalSum',
      'suggestedSettlements',
      'items',
      'total',
      'postings',
      'members',
      'status',
    ];

    it('keeps unknown trips, cross-team trips, departed members, and non-members on the identical 404 with no trip data', async () => {
      for (const route of candidateRoutes) {
        // Active owner reads the trip normally.
        await getAs(authTokens.owner, route.path(AUTH_TRIP_ID)).expect(200);

        const denialBodies: Record<string, unknown>[] = [];
        const readers = [
          { label: 'non-member', token: authTokens.nonMember },
          { label: 'departed member', token: authTokens.departed },
          { label: 'cross-team member', token: authTokens.crossTeam },
        ];
        for (const reader of readers) {
          const res = await getAs(reader.token, route.path(AUTH_TRIP_ID));
          expect(res.status).toBe(404);
          expect(res.body.message).toBe('Trip not found');
          expect(res.body.statusCode).toBe(404);
          expect(res.body.error).toBe('Not Found');
          for (const field of forbiddenTripFields) {
            expect(res.body).not.toHaveProperty(field);
          }
          denialBodies.push(res.body as Record<string, unknown>);
        }

        const unknown = await getAs(
          authTokens.owner,
          route.path(MISSING_TRIP_ID),
        );
        expect(unknown.status).toBe(404);
        expect(unknown.body.message).toBe('Trip not found');
        expect(unknown.body.statusCode).toBe(404);
        expect(unknown.body.error).toBe('Not Found');
        for (const field of forbiddenTripFields) {
          expect(unknown.body).not.toHaveProperty(field);
        }
        denialBodies.push(unknown.body as Record<string, unknown>);

        for (const body of denialBodies) {
          expect({
            message: body.message,
            statusCode: body.statusCode,
            error: body.error,
          }).toEqual({
            message: 'Trip not found',
            statusCode: 404,
            error: 'Not Found',
          });
        }

        // Unauthenticated callers still stop at 401 before any trip check.
        await request().get(route.path(AUTH_TRIP_ID)).expect(401);
      }
    });
  });
});

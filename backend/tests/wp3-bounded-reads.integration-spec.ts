import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { INestApplication } from '@nestjs/common';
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
import { EventsService } from '../src/events/events.service';
import { LedgerService } from '../src/ledger/ledger.service';
import { TripsService } from '../src/trips/trips.service';
import {
  DEFAULT_FIXTURE_PASSWORD,
  FIXTURE_DATASETS,
  FIXTURE_PASSWORD_ENV,
  WP3_DIFFERENTIAL_FIXTURE,
} from '../scripts/fixture-contract';
import {
  assertLocalDatabaseUrl,
  seedDataset,
  seedDifferentialDataset,
} from '../scripts/seed-fixture';

/**
 * WP3 — differential read-model suite.
 *
 * Compares the current summary, member-ledger, and default (non-compact)
 * trip/event payloads against JSON goldens captured from the pre-WP3
 * implementation (backend/tests/fixtures/wp3/). Every fixture dataset is
 * seeded fresh in beforeAll (local Compose database only).
 *
 * Also asserts HTTP raw-JSON identity for default trip-list and event-list
 * fixture requests, proving the untagged default API responses stay
 * byte-compatible.
 */

const GOLDENS_DIR = resolve(__dirname, 'fixtures/wp3');

interface SummaryGoldens {
  [bucket: string]: { [tripId: string]: unknown };
}

interface LedgerGoldenCase {
  tripId: string;
  memberId: string;
  query: { page?: number; pageSize?: number };
  result: unknown;
}

interface DefaultResponsesGoldens {
  tripsByUser: Record<string, unknown>;
  eventsPage: Record<string, unknown>;
}

function readGolden<T>(fileName: string): T {
  return JSON.parse(
    readFileSync(resolve(GOLDENS_DIR, fileName), 'utf8'),
  ) as T;
}

function normalizeJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * The pre-existing full trip-list payload includes each trip's active members
 * without an explicit member ORDER BY, so PostgreSQL may return that array in
 * either index order across plan/statistics changes. Canonicalize only that
 * already-unordered members array for the compatibility comparison; every
 * other field, order, and byte of the deterministic event page is compared
 * as-is.
 */
function canonicalizeTripList(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((trip) => {
    if (!trip || typeof trip !== 'object') return trip;
    const record = trip as Record<string, unknown>;
    const members = Array.isArray(record.members)
      ? [...(record.members as Array<{ id?: string }>)].sort((a, b) =>
          String(a.id ?? '').localeCompare(String(b.id ?? '')),
        )
      : record.members;
    return { ...record, members };
  });
}

describe('WP3 — differential read models against pre-WP3 goldens', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tripsService: TripsService;
  let ledgerService: LedgerService;
  let eventsService: EventsService;
  const tokens: Record<string, string> = {};

  const summaryGoldens = readGolden<SummaryGoldens>(
    'summary-goldens.json',
  );
  const ledgerGoldens = readGolden<Record<string, LedgerGoldenCase>>(
    'member-ledger-goldens.json',
  );
  const defaultGoldens = readGolden<DefaultResponsesGoldens>(
    'default-responses-goldens.json',
  );

  const request = () => supertest(app.getHttpServer());

  const getAs = (token: string, path: string) =>
    request().get(path).set('Authorization', `Bearer ${token}`);

  const login = async (email: string, password: string) => {
    const res = await request()
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.accessToken as string;
  };

  beforeAll(async () => {
    const dbUrl =
      process.env.DATABASE_URL || process.env.TEST_DATABASE_URL || '';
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
    const differentialReport = await seedDifferentialDataset(
      prisma,
      passwordHash,
    );
    expect(smallReport.action).toBe('seeded');
    expect(representativeReport.action).toBe('seeded');
    expect(differentialReport.action).toBe('seeded');

    tripsService = new TripsService(prisma);
    ledgerService = new LedgerService(prisma);
    eventsService = new EventsService(prisma, {} as never);

    tokens.small = await login(FIXTURE_DATASETS.small.email, password);
    tokens.representative = await login(
      FIXTURE_DATASETS.representative.email,
      password,
    );
    tokens.differential = await login(
      WP3_DIFFERENTIAL_FIXTURE.email,
      password,
    );
  }, 180_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('trip summary golden parity (small, representative, differential)', () => {
    for (const [bucket, trips] of Object.entries(summaryGoldens)) {
      for (const [tripId, golden] of Object.entries(trips)) {
        it(`${bucket} ${tripId} reproduces the pre-WP3 golden exactly`, async () => {
          const actual = normalizeJson(
            await tripsService.getTripSummary(tripId),
          );
          expect(actual).toEqual(golden);
          expect(JSON.stringify(actual)).toBe(JSON.stringify(golden));
        });
      }
    }
  });

  describe('member ledger golden parity (representative and differential)', () => {
    for (const [caseKey, goldenCase] of Object.entries(ledgerGoldens)) {
      it(`${caseKey} reproduces the pre-WP3 golden exactly`, async () => {
        const actual = normalizeJson(
          await ledgerService.getMemberLedger(
            goldenCase.tripId,
            goldenCase.memberId,
            goldenCase.query,
          ),
        );
        expect(actual).toEqual(goldenCase.result);
        expect(JSON.stringify(actual)).toBe(
          JSON.stringify(goldenCase.result),
        );
      });
    }
  });

  describe('default (non-compact) API response compatibility', () => {
    it('GET /trips keeps the pre-WP3 full trip-list contract for every fixture user', async () => {
      const buckets = [
        ['small', 'v12perf_small_owner'],
        ['representative', 'v12perf_rep_owner'],
        ['differential', 'v12wp3_owner'],
      ] as const;
      for (const [bucket, userId] of buckets) {
        const serviceResult = canonicalizeTripList(
          normalizeJson(await tripsService.findUserTrips(userId)),
        );
        expect(serviceResult).toEqual(
          canonicalizeTripList(defaultGoldens.tripsByUser[bucket]),
        );
        const res = await getAs(tokens[bucket], '/trips').expect(200);
        expect(canonicalizeTripList(res.body)).toEqual(serviceResult);
        expect(res.text).toBe(JSON.stringify(res.body));
        for (const trip of res.body as Array<Record<string, unknown>>) {
          expect(Array.isArray(trip.members)).toBe(true);
          expect(trip).not.toHaveProperty('memberCount');
          expect(trip).not.toHaveProperty('activityCount');
        }
      }
    });

    it('GET /trips/:tripId/events matches the pre-WP3 full event-page golden byte-for-byte', async () => {
      const targets = [
        ['small', 'small_hot', 'v12perf_small_hot'],
        ['representative', 'representative_hot', 'v12perf_rep_hot'],
        ['differential', 'differential_main', 'v12wp3_main'],
      ] as const;
      for (const [bucket, key, tripId] of targets) {
        const serviceResult = normalizeJson(
          await eventsService.findTripEvents(tripId, {
            page: 1,
            pageSize: 50,
          }),
        );
        expect(serviceResult).toEqual(defaultGoldens.eventsPage[key]);
        const res = await getAs(
          tokens[bucket],
          `/trips/${tripId}/events?page=1&pageSize=50`,
        ).expect(200);
        expect(res.text).toBe(
          JSON.stringify(defaultGoldens.eventsPage[key]),
        );
      }
    });
  });
});

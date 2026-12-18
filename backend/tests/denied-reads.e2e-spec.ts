import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const supertest = require('supertest') as (
  app: unknown,
) => import('supertest').SuperTest<import('supertest').Test>;
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

/**
 * V111-05 — denied trip reads are indistinguishable.
 *
 * Unknown trips, cross-team access, non-members, and departed members
 * receive the same 404 "Trip not found" (same body, no trip data) on every
 * trip-scoped read route, while:
 *  - unauthenticated callers still receive 401 (auth precedes the check),
 *  - active members (including VIEWER) still read normally,
 *  - write routes keep RolesGuard semantics (403 for non-members and for
 *    active members denied a privileged operation).
 *
 * Runs against the real tally_test PostgreSQL database.
 */
describe('V111-05 — uniform denied trip reads', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const getTestDbUrl = () =>
    process.env.DATABASE_URL ||
    process.env.TEST_DATABASE_URL ||
    'postgresql://hirushikanth@127.0.0.1:5432/tally_test';

  let ownerToken: string;
  let viewerToken: string;
  let strangerToken: string;
  let departedToken: string;
  let otherTripOwnerToken: string;

  let tripId: string;
  let otherTripId: string;
  let ownerMemberId: string;
  let eventId: string;

  const READ_ROUTES: { label: string; path: (t: string) => string }[] = [
    { label: 'trip details', path: (t) => `/trips/${t}` },
    { label: 'summary', path: (t) => `/trips/${t}/summary` },
    { label: 'events list', path: (t) => `/trips/${t}/events` },
    {
      label: 'single event',
      path: (t) => `/trips/${t}/events/${eventId}`,
    },
    { label: 'balances', path: (t) => `/trips/${t}/ledger/balances` },
    { label: 'trip ledger', path: (t) => `/trips/${t}/ledger` },
    {
      label: 'member ledger',
      path: (t) => `/trips/${t}/ledger/members/${ownerMemberId}`,
    },
    { label: 'settlement suggestions', path: (t) => `/trips/${t}/settlements/suggestions` },
    { label: 'members list', path: (t) => `/trips/${t}/members` },
  ];

  // Trip-data fields that must never appear on a denied read. The filter
  // adds path/timestamp/requestId per request, so bodies are compared on the
  // stable fields (message, error, statusCode) instead of byte-equality.
  const FORBIDDEN_BODY_FIELDS = [
    'tripId',
    'name',
    'currency',
    'totalSpent',
    'categories',
    'recentEvents',
    'items',
    'total',
    'balances',
    'totalSum',
    'suggestedSettlements',
    'postings',
    'amount',
    'members',
    'role',
    'status',
  ];

  beforeAll(async () => {
    process.env.DATABASE_URL = getTestDbUrl();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = moduleFixture.get<PrismaService>(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  const register = async (name: string, email: string) => {
    await supertest(app.getHttpServer())
      .post('/auth/register')
      .send({
        name,
        email,
        password: 'password123',
        securityQuestions: [
          { question: 'First pet?', answer: 'Fluffy' },
          { question: 'Birth city?', answer: 'Kandy' },
        ],
      })
      .expect(201);
    const login = await supertest(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'password123' })
      .expect(200);
    return login.body.accessToken as string;
  };

  const addMember = async (token: string, tId: string, email: string, role = 'MEMBER') => {
    const res = await supertest(app.getHttpServer())
      .post(`/trips/${tId}/members`)
      .set('Authorization', `Bearer ${token}`)
      .send({ email, role })
      .expect(201);
    return res.body.id as string;
  };

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "Posting", "Attachment", "BusinessEvent", "Member", "Trip", "User" CASCADE;`,
    );

    ownerToken = await register('Owner One', 'v11105.owner@example.com');
    strangerToken = await register('Stranger', 'v11105.stranger@example.com');
    const departedEmail = 'v11105.departed@example.com';
    departedToken = await register('Departed', departedEmail);
    otherTripOwnerToken = await register('Other Owner', 'v11105.other@example.com');
    await register('Viewer', 'v11105.viewer@example.com');

    const tripRes = await supertest(app.getHttpServer())
      .post('/trips')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Denied Reads Trip', currency: 'LKR' })
      .expect(201);
    tripId = tripRes.body.id as string;
    ownerMemberId = tripRes.body.members[0].id as string;

    await addMember(ownerToken, tripId, departedEmail);
    await addMember(ownerToken, tripId, 'v11105.viewer@example.com', 'VIEWER');
    const viewerLogin = await supertest(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'v11105.viewer@example.com', password: 'password123' })
      .expect(200);
    viewerToken = viewerLogin.body.accessToken as string;

    const otherTripRes = await supertest(app.getHttpServer())
      .post('/trips')
      .set('Authorization', `Bearer ${otherTripOwnerToken}`)
      .send({ name: 'Other Team Trip', currency: 'USD' })
      .expect(201);
    otherTripId = otherTripRes.body.id as string;

    // Depart the member only after all setup writes are done (zero balance,
    // so leave is allowed).
    await supertest(app.getHttpServer())
      .post(`/trips/${tripId}/members/leave`)
      .set('Authorization', `Bearer ${departedToken}`)
      .expect(200);

    // One event in the target trip so the single-event read has a real ID.
    const eventRes = await supertest(app.getHttpServer())
      .post(`/trips/${tripId}/events/shared-expense`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        amount: 1000,
        payers: [{ memberId: ownerMemberId, amountPaid: 1000 }],
        split: { method: 'EQUAL', participantIds: [ownerMemberId] },
      })
      .expect(201);
    eventId = eventRes.body.id as string;
  });

  it('returns 404 with the same denial shape for every denied reader on every read route', async () => {
    for (const route of READ_ROUTES) {
      const bodies: Record<string, unknown>[] = [];

      for (const reader of [
        { label: 'a non-member', token: strangerToken },
        { label: 'a departed member', token: departedToken },
        { label: 'a member of another trip', token: otherTripOwnerToken },
      ]) {
        const res = await supertest(app.getHttpServer())
          .get(route.path(tripId))
          .set('Authorization', `Bearer ${reader.token}`)
          .expect(404);
        expect(res.body.message).toBe('Trip not found');
        expect(res.body.statusCode).toBe(404);
        expect(res.body.error).toBe('Not Found');
        bodies.push(res.body);
      }

      // Unknown trip id: same denial again.
      const unknown = await supertest(app.getHttpServer())
        .get(route.path('no-such-trip-id'))
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(404);
      expect(unknown.body.message).toBe('Trip not found');
      expect(unknown.body.statusCode).toBe(404);
      bodies.push(unknown.body);

      // Indistinguishable on the stable fields, and never any trip data.
      for (const body of bodies) {
        for (const field of FORBIDDEN_BODY_FIELDS) {
          expect(body).not.toHaveProperty(field);
        }
      }
    }
  });

  it('keeps unauthenticated reads at 401 on every read route', async () => {
    for (const route of READ_ROUTES) {
      await supertest(app.getHttpServer())
        .get(route.path(tripId))
        .expect(401);
    }
  });

  it('keeps reads working for active members, including VIEWER', async () => {
    for (const route of READ_ROUTES) {
      await supertest(app.getHttpServer())
        .get(route.path(tripId))
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      await supertest(app.getHttpServer())
        .get(route.path(tripId))
        .set('Authorization', `Bearer ${viewerToken}`)
        .expect(200);
    }

    // Control: the cross-team reader can read their own trip — their 404s
    // above are access denials, not broken credentials.
    await supertest(app.getHttpServer())
      .get(`/trips/${otherTripId}/summary`)
      .set('Authorization', `Bearer ${otherTripOwnerToken}`)
      .expect(200);
  });

  it('preserves write-route denials: non-members and cross-team still get 403', async () => {
    for (const token of [strangerToken, departedToken, otherTripOwnerToken]) {
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/shared-expense`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          amount: 1000,
          payers: [{ memberId: ownerMemberId, amountPaid: 1000 }],
          split: { method: 'EQUAL', participantIds: [ownerMemberId] },
        })
        .expect(403);
    }

    // VIEWER is an active member but lacks the role for writes → 403.
    await supertest(app.getHttpServer())
      .post(`/trips/${tripId}/events/shared-expense`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        amount: 1000,
        payers: [{ memberId: ownerMemberId, amountPaid: 1000 }],
        split: { method: 'EQUAL', participantIds: [ownerMemberId] },
      })
      .expect(403);
  });

  it('keeps archived writes at 409 and archived reads at 200/404 semantics', async () => {
    await supertest(app.getHttpServer())
      .post(`/trips/${tripId}/archive`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    // Archived trips stay readable for members.
    await supertest(app.getHttpServer())
      .get(`/trips/${tripId}/summary`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    // And stay unwritable with the domain 409.
    await supertest(app.getHttpServer())
      .post(`/trips/${tripId}/events/shared-expense`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        amount: 1000,
        payers: [{ memberId: ownerMemberId, amountPaid: 1000 }],
        split: { method: 'EQUAL', participantIds: [ownerMemberId] },
      })
      .expect(409);

    // Denied readers still see 404 on archived trips — the archive status
    // does not leak through the read denial.
    await supertest(app.getHttpServer())
      .get(`/trips/${tripId}/summary`)
      .set('Authorization', `Bearer ${strangerToken}`)
      .expect(404);
  });
});

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { BusinessEventType } from '@prisma/client';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const supertest = require('supertest') as (
  app: unknown,
) => import('supertest').SuperTest<import('supertest').Test>;
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

/**
 * Phase 9 E2E: full user journey + read path (balances, ledger, settlements)
 * + additional rejection paths, per docs/archive/planning/DEVELOPMENT_TIMELINE.md
 * Phase 9 and docs/architecture/PROJECT_CONTEXT.md §14 (Definition of Done).
 * Runs against the real tally_test PostgreSQL database.
 */
describe('Phase 9 — Full Journey & Read Path E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const getTestDbUrl = () =>
    process.env.DATABASE_URL ||
    process.env.TEST_DATABASE_URL ||
    'postgresql://hirushikanth@127.0.0.1:5432/tally_test';

  let ownerToken: string;
  let memberToken: string;
  let strangerToken: string;

  let tripId: string;
  let hirushiMemberId: string;
  let kasunMemberId: string;
  let amalMemberId: string;
  let sahanMemberId: string;
  let nimalMemberId: string;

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

  const addMember = async (email: string, role = 'MEMBER') => {
    const res = await supertest(app.getHttpServer())
      .post(`/trips/${tripId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email, role })
      .expect(201);
    return res.body.id as string;
  };

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "Posting", "Attachment", "BusinessEvent", "Member", "Trip", "User" CASCADE;`,
    );

    ownerToken = await register('Hirushi', 'hirushi@example.com');
    memberToken = await register('Kasun', 'kasun@example.com');
    await register('Amal', 'amal@example.com');
    await register('Sahan', 'sahan@example.com');
    await register('Nimal', 'nimal@example.com');
    strangerToken = await register('Stranger', 'stranger@example.com');

    const tripRes = await supertest(app.getHttpServer())
      .post('/trips')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Sri Lanka Trip', currency: 'LKR' })
      .expect(201);
    tripId = tripRes.body.id as string;
    hirushiMemberId = tripRes.body.members[0].id as string;

    kasunMemberId = await addMember('kasun@example.com');
    amalMemberId = await addMember('amal@example.com');
    sahanMemberId = await addMember('sahan@example.com');
    nimalMemberId = await addMember('nimal@example.com');
  });

  // ─── 1. Full user journey (DoD §14.6) ─────────────────────────────────────

  describe('Full user journey: trip → members → expense → loan → settlement → balances', () => {
    it('completes the walkthrough with provably correct final balances', async () => {
      // 1. Shared expense: $100 hotel, Hirushi $60 + Kasun $40, split 5 ways
      const expense = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/shared-expense`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          amount: 10000,
          payers: [
            { memberId: hirushiMemberId, amountPaid: 6000 },
            { memberId: kasunMemberId, amountPaid: 4000 },
          ],
          split: {
            method: 'EQUAL',
            participantIds: [
              hirushiMemberId,
              kasunMemberId,
              amalMemberId,
              sahanMemberId,
              nimalMemberId,
            ],
          },
          category: 'Hotel',
          notes: 'Beach resort stay',
        })
        .expect(201);
      expect(expense.body.type).toBe('SHARED_EXPENSE');

      // 2. Loan: Kasun lends Amal $50
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/loan`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          lenderMemberId: kasunMemberId,
          borrowerMemberId: amalMemberId,
          amount: 5000,
          notes: 'Cash lent for entrance fee',
        })
        .expect(201);

      // 3. Settlement: Amal pays Hirushi $30 to true up
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/cash-movement`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          cashPayerMemberId: amalMemberId,
          cashReceiverMemberId: hirushiMemberId,
          amount: 3000,
          type: 'SETTLEMENT',
          notes: 'Bank transfer',
        })
        .expect(201);

      // 4. Balances must equal the derived sums
      //    Expense:  H +4000 K +2000 A -2000 S -2000 N -2000
      //    Loan:     K +5000 A -5000
      //    Settlement: A +3000 H -3000
      //    Final:    H +1000 K +7000 A -4000 S -2000 N -2000  (sum = 0)
      const balancesRes = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger/balances`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      const balanceMap = new Map<string, number>(
        balancesRes.body.balances.map(
          (b: { memberId: string; balance: number }) => [b.memberId, b.balance],
        ),
      );

      expect(balanceMap.get(hirushiMemberId)).toBe(1000);
      expect(balanceMap.get(kasunMemberId)).toBe(7000);
      expect(balanceMap.get(amalMemberId)).toBe(-4000);
      expect(balanceMap.get(sahanMemberId)).toBe(-2000);
      expect(balanceMap.get(nimalMemberId)).toBe(-2000);
      expect(balancesRes.body.totalSum).toBe(0);

      // 5. Member ledger for Kasun: 2 entries, newest first, running balance = 7000
      const kasunLedger = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger/members/${kasunMemberId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(kasunLedger.body.currentBalance).toBe(7000);
      expect(kasunLedger.body.items).toHaveLength(2);
      expect(kasunLedger.body.total).toBe(2);
      expect(kasunLedger.body.items[0].amount).toBe(5000); // loan, newest
      expect(kasunLedger.body.items[0].runningBalance).toBe(7000);
      expect(kasunLedger.body.items[1].amount).toBe(2000); // expense
      expect(kasunLedger.body.items[1].runningBalance).toBe(2000);

      // 6. Unified trip ledger: 5 + 2 + 2 = 9 postings (paginated shape)
      const tripLedger = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(tripLedger.body.items).toHaveLength(9);
      expect(tripLedger.body.total).toBe(9);

      // 7. Events listing shows all three events (paginated shape)
      const events = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/events`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(events.body.items).toHaveLength(3);
      expect(events.body.total).toBe(3);
      expect(events.body.items.map((e: { type: string }) => e.type)).toEqual(
        expect.arrayContaining(['SHARED_EXPENSE', 'LOAN', 'SETTLEMENT']),
      );
    });
  });

  // ─── 2. Pagination & input normalization (H5) ──────────────────────────────

  describe('H5 — pagination and trimming', () => {
    it('pages the member ledger with exact running balances on every page', async () => {
      // Three money movements for Kasun: +1000 (oldest), +2500, -1500 (newest)
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/loan`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          lenderMemberId: kasunMemberId,
          borrowerMemberId: amalMemberId,
          amount: 1000,
        })
        .expect(201);
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/loan`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          lenderMemberId: kasunMemberId,
          borrowerMemberId: amalMemberId,
          amount: 2500,
        })
        .expect(201);
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/cash-movement`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          cashPayerMemberId: hirushiMemberId,
          cashReceiverMemberId: kasunMemberId,
          amount: 1500,
          type: 'REPAYMENT',
        })
        .expect(201);

      // Page 1 (globally newest first): -1500 at running 2000; +2500 at running 3500
      const pageOne = await supertest(app.getHttpServer())
        .get(
          `/trips/${tripId}/ledger/members/${kasunMemberId}?page=1&pageSize=2`,
        )
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(pageOne.body.total).toBe(3);
      expect(pageOne.body.currentBalance).toBe(2000);
      expect(pageOne.body.items).toHaveLength(2);
      expect(pageOne.body.items[0].amount).toBe(-1500);
      expect(pageOne.body.items[0].runningBalance).toBe(2000);
      expect(pageOne.body.items[1].amount).toBe(2500);
      expect(pageOne.body.items[1].runningBalance).toBe(3500);

      // Page 2: oldest (and only) entry +1000 at running 1000
      const pageTwo = await supertest(app.getHttpServer())
        .get(
          `/trips/${tripId}/ledger/members/${kasunMemberId}?page=2&pageSize=2`,
        )
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(pageTwo.body.items).toHaveLength(1);
      expect(pageTwo.body.items[0].amount).toBe(1000);
      expect(pageTwo.body.items[0].runningBalance).toBe(1000);

      // Pages concatenate into the same order as the unpaginated ledger.
      const fullLedger = await supertest(app.getHttpServer())
        .get(
          `/trips/${tripId}/ledger/members/${kasunMemberId}?page=1&pageSize=50`,
        )
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(
        [...pageOne.body.items, ...pageTwo.body.items].map(
          (i: { postingId: string }) => i.postingId,
        ),
      ).toEqual(
        fullLedger.body.items.map((i: { postingId: string }) => i.postingId),
      );
    });

    it('trims trip name and description on create', async () => {
      const res = await supertest(app.getHttpServer())
        .post('/trips')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: '  Goa Getaway  ', description: '  Beach trip  ' })
        .expect(201);

      expect(res.body.name).toBe('Goa Getaway');
      expect(res.body.description).toBe('Beach trip');
    });
  });

  // ─── 2b. Deterministic ordering with tied timestamps (W4) ─────────────────

  describe('W4 — deterministic ordering for tied timestamps', () => {
    const tiedAt = new Date('2026-01-15T12:00:00.000Z');

    const seedTiedEvent = async (
      id: string,
      amount: number,
      createdById: string,
      postings: Array<{ id: string; memberId: string; amount: number }>,
    ) => {
      await prisma.$transaction(async (tx) => {
        await tx.businessEvent.create({
          data: {
            id,
            tripId,
            type: BusinessEventType.SHARED_EXPENSE,
            amount,
            createdById,
            createdAt: tiedAt,
          },
        });
        for (const posting of postings) {
          await tx.posting.create({
            data: {
              ...posting,
              businessEventId: id,
              createdAt: tiedAt,
            },
          });
        }
      });
    };

    it('breaks createdAt ties by id DESC in event list, member ledger, and trip ledger, and paginates stably', async () => {
      const owner = await prisma.user.findUnique({
        where: { email: 'hirushi@example.com' },
      });
      if (!owner) {
        throw new Error('Expected seeded owner user to exist');
      }

      // Insert lower ids first so heap/insertion order differs from id DESC.
      await seedTiedEvent('tied-event-a', 1000, owner.id, [
        { id: 'tied-posting-a', memberId: kasunMemberId, amount: 1000 },
        { id: 'tied-posting-c', memberId: amalMemberId, amount: -1000 },
      ]);
      await seedTiedEvent('tied-event-b', 2000, owner.id, [
        { id: 'tied-posting-b', memberId: kasunMemberId, amount: 2000 },
        { id: 'tied-posting-d', memberId: amalMemberId, amount: -2000 },
      ]);

      // Event list: both events share createdAt, so id DESC breaks the tie.
      const events = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/events`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(events.body.items.map((e: { id: string }) => e.id)).toEqual([
        'tied-event-b',
        'tied-event-a',
      ]);

      // Member ledger: Kasun's postings both share createdAt; id DESC wins.
      const kasunLedger = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger/members/${kasunMemberId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(
        kasunLedger.body.items.map((i: { postingId: string }) => i.postingId),
      ).toEqual(['tied-posting-b', 'tied-posting-a']);
      expect(
        kasunLedger.body.items.map(
          (i: { runningBalance: number }) => i.runningBalance,
        ),
      ).toEqual([3000, 1000]);

      // Trip ledger: all four postings share createdAt; id DESC orders them.
      const tripLedger = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(tripLedger.body.total).toBe(4);
      expect(tripLedger.body.items.map((p: { id: string }) => p.id)).toEqual([
        'tied-posting-d',
        'tied-posting-c',
        'tied-posting-b',
        'tied-posting-a',
      ]);

      // Pagination across equal timestamps is stable: no duplicates or gaps.
      const eventPage1 = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/events?page=1&pageSize=1`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      const eventPage2 = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/events?page=2&pageSize=1`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(
        [...eventPage1.body.items, ...eventPage2.body.items].map(
          (e: { id: string }) => e.id,
        ),
      ).toEqual(['tied-event-b', 'tied-event-a']);

      // Summary recent events share the same createdAt DESC, id DESC ordering.
      const summary = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/summary`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(
        summary.body.recentEvents.map((e: { id: string }) => e.id),
      ).toEqual(['tied-event-b', 'tied-event-a']);
      expect(summary.body.totalSpent).toBe(3000);

      const memberPage1 = await supertest(app.getHttpServer())
        .get(
          `/trips/${tripId}/ledger/members/${kasunMemberId}?page=1&pageSize=1`,
        )
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      const memberPage2 = await supertest(app.getHttpServer())
        .get(
          `/trips/${tripId}/ledger/members/${kasunMemberId}?page=2&pageSize=1`,
        )
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(
        [...memberPage1.body.items, ...memberPage2.body.items].map(
          (i: { postingId: string }) => i.postingId,
        ),
      ).toEqual(['tied-posting-b', 'tied-posting-a']);

      const tripPage1 = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger?page=1&pageSize=2`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      const tripPage2 = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger?page=2&pageSize=2`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(
        [...tripPage1.body.items, ...tripPage2.body.items].map(
          (p: { id: string }) => p.id,
        ),
      ).toEqual([
        'tied-posting-d',
        'tied-posting-c',
        'tied-posting-b',
        'tied-posting-a',
      ]);
    });
  });

  // ─── 3. Settlement suggestions: read-only, zero writes (DoD §14.5) ────────
  describe('GET /trips/:tripId/settlements/suggestions', () => {
    it('computes suggestions and performs ZERO writes to Posting/BusinessEvent', async () => {
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/shared-expense`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          amount: 10000,
          payers: [{ memberId: hirushiMemberId, amountPaid: 10000 }],
          split: {
            method: 'EQUAL',
            participantIds: [
              hirushiMemberId,
              kasunMemberId,
              amalMemberId,
              sahanMemberId,
              nimalMemberId,
            ],
          },
        })
        .expect(201);

      const postingsBefore = await prisma.posting.count();
      const eventsBefore = await prisma.businessEvent.count();

      const res = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/settlements/suggestions`)
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(200);

      expect(res.body.tripId).toBe(tripId);
      expect(res.body.suggestedSettlements).toHaveLength(4);

      // Total suggested = total amount owed = sum of positive balances = 8000
      const totalSuggested = res.body.suggestedSettlements.reduce(
        (sum: number, s: { amount: number }) => sum + s.amount,
        0,
      );
      expect(totalSuggested).toBe(8000);

      // Every suggestion routes money from a debtor to the only creditor
      for (const s of res.body.suggestedSettlements) {
        expect(s.toMemberId).toBe(hirushiMemberId);
      }

      // Zero-write proof: nothing was persisted by the suggestion read-model
      expect(await prisma.posting.count()).toBe(postingsBefore);
      expect(await prisma.businessEvent.count()).toBe(eventsBefore);
    });

    it('returns an empty list when everyone is settled up', async () => {
      const res = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/settlements/suggestions`)
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(200);
      expect(res.body.suggestedSettlements).toEqual([]);
    });
  });

  // ─── 3b. Trip summary endpoint (W5) ────────────────────────────────────────

  describe('GET /trips/:tripId/summary', () => {
    const postSharedExpense = (
      amount: number,
      category?: string | null,
      token = ownerToken,
    ) =>
      supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/shared-expense`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          amount,
          payers: [{ memberId: hirushiMemberId, amountPaid: amount }],
          split: {
            method: 'EQUAL',
            participantIds: [hirushiMemberId, kasunMemberId],
          },
          ...(category !== undefined ? { category } : {}),
        })
        .expect(201);

    const seedSummaryEvent = async (
      id: string,
      amount: number,
      createdAt: Date,
      category = 'Food',
    ) => {
      const owner = await prisma.user.findUnique({
        where: { email: 'hirushi@example.com' },
      });
      if (!owner) {
        throw new Error('Expected seeded owner user to exist');
      }

      await prisma.$transaction(async (tx) => {
        await tx.businessEvent.create({
          data: {
            id,
            tripId,
            type: BusinessEventType.SHARED_EXPENSE,
            amount,
            category,
            createdById: owner.id,
            createdAt,
          },
        });
        await tx.posting.create({
          data: {
            id: `${id}-posting-a`,
            businessEventId: id,
            memberId: hirushiMemberId,
            amount,
            createdAt,
          },
        });
        await tx.posting.create({
          data: {
            id: `${id}-posting-b`,
            businessEventId: id,
            memberId: kasunMemberId,
            amount: -amount,
            createdAt,
          },
        });
      });
    };

    it('returns the empty summary shape for a trip with no events', async () => {
      const res = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/summary`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(res.body).toEqual({
        tripId,
        totalSpent: 0,
        categories: [],
        recentEvents: [],
      });
    });

    it('computes spending categories with refunds and full recent event payloads', async () => {
      await postSharedExpense(10000, 'Hotel');
      const food = await postSharedExpense(6000, 'food');
      const transport = await postSharedExpense(5000, 'Transport');
      await postSharedExpense(3000, null);
      const loan = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/loan`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          lenderMemberId: hirushiMemberId,
          borrowerMemberId: kasunMemberId,
          amount: 20000,
          category: 'Food',
        })
        .expect(201);

      // Refund without its own category uses the original expense category.
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/refund`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ refundOfId: food.body.id, refundAmount: 1000 })
        .expect(201);

      // Refund of a loan is allowed by D5 but ignored for spending.
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/refund`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          refundOfId: loan.body.id,
          refundAmount: 5000,
          category: 'Food',
        })
        .expect(201);

      // Refund with its own category reduces that category.
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/refund`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          refundOfId: transport.body.id,
          refundAmount: 500,
          category: 'Food',
        })
        .expect(201);

      // Events on another trip are excluded from this trip's summary.
      const otherTrip = await supertest(app.getHttpServer())
        .post('/trips')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Other Summary Trip' })
        .expect(201);
      const otherMemberId = otherTrip.body.members[0].id as string;
      await supertest(app.getHttpServer())
        .post(`/trips/${otherTrip.body.id}/events/shared-expense`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          amount: 99999,
          payers: [{ memberId: otherMemberId, amountPaid: 99999 }],
          split: { method: 'EQUAL', participantIds: [otherMemberId] },
          category: 'Food',
        })
        .expect(201);

      const res = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/summary`)
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(200);

      expect(Object.keys(res.body).sort()).toEqual([
        'categories',
        'recentEvents',
        'totalSpent',
        'tripId',
      ]);
      expect(res.body.tripId).toBe(tripId);
      expect(res.body.totalSpent).toBe(22500);
      expect(res.body.categories).toEqual([
        { category: 'Hotel', amount: 10000 },
        { category: 'Transport', amount: 5000 },
        { category: 'Food', amount: 4500 },
        { category: 'Other', amount: 3000 },
      ]);

      // Newest five full event payloads: the three refunds, the loan, and the
      // uncategorized expense.
      expect(res.body.recentEvents).toHaveLength(5);
      const newest = res.body.recentEvents[0];
      expect(newest).toEqual(
        expect.objectContaining({
          type: 'REFUND',
          refundOfId: transport.body.id,
          refundOf: expect.objectContaining({ id: transport.body.id }),
          refundedTotal: 0,
          metadata: expect.any(Object),
          createdBy: expect.objectContaining({
            name: 'Hirushi',
            email: 'hirushi@example.com',
          }),
        }),
      );
      expect(newest.postings.length).toBeGreaterThan(0);
      expect(newest.postings[0].member.user).toEqual(
        expect.objectContaining({ email: expect.any(String) }),
      );
    });

    it('limits recentEvents to five newest ordered by createdAt DESC then id DESC', async () => {
      await seedSummaryEvent(
        'summary-e1',
        100,
        new Date('2026-01-01T00:00:00.000Z'),
      );
      await seedSummaryEvent(
        'summary-e2',
        100,
        new Date('2026-01-02T00:00:00.000Z'),
      );
      await seedSummaryEvent(
        'summary-e3',
        100,
        new Date('2026-01-03T00:00:00.000Z'),
      );
      await seedSummaryEvent(
        'summary-e4',
        100,
        new Date('2026-01-04T00:00:00.000Z'),
      );
      await seedSummaryEvent(
        'summary-e5',
        100,
        new Date('2026-01-05T00:00:00.000Z'),
      );
      const tiedAt = new Date('2026-01-06T00:00:00.000Z');
      await seedSummaryEvent('summary-tie-a', 100, tiedAt);
      await seedSummaryEvent('summary-tie-b', 100, tiedAt);

      const res = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/summary`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(
        res.body.recentEvents.map((event: { id: string }) => event.id),
      ).toEqual([
        'summary-tie-b',
        'summary-tie-a',
        'summary-e5',
        'summary-e4',
        'summary-e3',
      ]);
      expect(res.body.recentEvents).toHaveLength(5);
      expect(res.body.totalSpent).toBe(700);
      expect(
        res.body.recentEvents.every(
          (event: { refundedTotal: number }) => event.refundedTotal === 0,
        ),
      ).toBe(true);
    });

    it('returns 401 without authentication', async () => {
      await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/summary`)
        .expect(401);
    });

    it('returns the same 404 for a non-member, a left member, and an unknown trip (V111-05)', async () => {
      const stranger = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/summary`)
        .set('Authorization', `Bearer ${strangerToken}`)
        .expect(404);

      const unknownTrip = await supertest(app.getHttpServer())
        .get('/trips/unknown-trip-id/summary')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(404);

      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members/leave`)
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(200);

      const departed = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/summary`)
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(404);

      // Denied reads are indistinguishable: same message, no trip data.
      expect(stranger.body.message).toBe(unknownTrip.body.message);
      expect(departed.body.message).toBe(unknownTrip.body.message);
      expect(unknownTrip.body.message).toBe('Trip not found');
      expect(unknownTrip.body).not.toHaveProperty('tripId');
      expect(unknownTrip.body).not.toHaveProperty('totalSpent');
    });

    it('keeps archived trips readable with accurate spending', async () => {
      await postSharedExpense(4000, 'Food');

      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/archive`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      const res = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/summary`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(res.body.tripId).toBe(tripId);
      expect(res.body.totalSpent).toBe(4000);
      expect(res.body.categories).toEqual([{ category: 'Food', amount: 4000 }]);
      expect(res.body.recentEvents).toHaveLength(1);
      expect(res.body.recentEvents[0].refundedTotal).toBe(0);
    });

    it('performs zero writes to any table', async () => {
      await postSharedExpense(1000, 'Food');

      const countsBefore = await Promise.all([
        prisma.businessEvent.count(),
        prisma.posting.count(),
        prisma.member.count(),
        prisma.trip.count(),
        prisma.user.count(),
        prisma.attachment.count(),
      ]);

      await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/summary`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      const countsAfter = await Promise.all([
        prisma.businessEvent.count(),
        prisma.posting.count(),
        prisma.member.count(),
        prisma.trip.count(),
        prisma.user.count(),
        prisma.attachment.count(),
      ]);

      expect(countsAfter).toEqual(countsBefore);
    });
  });

  // ─── 4. Additional rejection paths ────────────────────────────────────────

  describe('Rejection paths', () => {
    it('returns 400 for a loan where the borrower is not in the trip', async () => {
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/loan`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          lenderMemberId: kasunMemberId,
          borrowerMemberId: 'not-a-member',
          amount: 1000,
        })
        .expect(400);
    });

    it('returns 400 for a cash movement where the receiver is not in the trip', async () => {
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/cash-movement`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          cashPayerMemberId: kasunMemberId,
          cashReceiverMemberId: 'not-a-member',
          amount: 1000,
          type: 'REPAYMENT',
        })
        .expect(400);
    });

    it('returns 400 for a refund without refundOfId (DTO validation)', async () => {
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/refund`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ refundAmount: 1000 })
        .expect(400);
    });

    it('returns 400 for a refund with an empty refundOfId', async () => {
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/refund`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ refundOfId: '', refundAmount: 1000 })
        .expect(400);
    });

    it('returns 401 for unauthenticated event creation', async () => {
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/loan`)
        .send({
          lenderMemberId: kasunMemberId,
          borrowerMemberId: amalMemberId,
          amount: 1000,
        })
        .expect(401);
    });

    it('returns 401 for unauthenticated balance reads', async () => {
      await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger/balances`)
        .expect(401);
    });

    it('returns 404 for a non-member reading balances (V111-05)', async () => {
      await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger/balances`)
        .set('Authorization', `Bearer ${strangerToken}`)
        .expect(404);
    });

    it('returns 404 for a non-member listing events (V111-05)', async () => {
      await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/events`)
        .set('Authorization', `Bearer ${strangerToken}`)
        .expect(404);
    });

    it('returns 404 for a member ledger of a member from another trip', async () => {
      // Create a second trip and grab one of its member ids
      const otherTrip = await supertest(app.getHttpServer())
        .post('/trips')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Other Trip' })
        .expect(201);
      const otherMemberId = otherTrip.body.members[0].id as string;

      await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger/members/${otherMemberId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(404);
    });
  });
});

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const supertest = require('supertest') as (
  app: unknown,
) => import('supertest').SuperTest<import('supertest').Test>;
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

/**
 * SEC-14 regression tests: oversized money values, strings, arrays, and
 * pagination bounds must return clean 400 validation errors (never 500).
 * Runs against the real test PostgreSQL database.
 */
describe('SEC-14 — Input bounds E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const INT32_MAX = 2147483647;
  const OVERSIZED_AMOUNT = 2147483648;
  const LONG_STRING = 'x'.repeat(10000);

  const SECURITY_QUESTIONS = [
    { question: 'First pet?', answer: 'Fluffy' },
    { question: 'Birth city?', answer: 'Kandy' },
  ];

  let ownerToken: string;
  let memberToken: string;
  let tripId: string;
  let ownerMemberId: string;
  let otherMemberId: string;

  const getTestDbUrl = () =>
    process.env.DATABASE_URL ||
    process.env.TEST_DATABASE_URL ||
    'postgresql://hirushikanth@127.0.0.1:5432/tally_test';

  const registerAndLogin = async (name: string, email: string) => {
    await supertest(app.getHttpServer())
      .post('/auth/register')
      .send({
        name,
        email,
        password: 'password123',
        securityQuestions: SECURITY_QUESTIONS,
      })
      .expect(201);
    const login = await supertest(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'password123' })
      .expect(200);
    return login.body.accessToken as string;
  };

  const expectValidationError = (res: {
    status: number;
    body: { message?: unknown };
  }) => {
    expect(res.status).toBe(400);
    expect(res.body.message).toBeDefined();
    expect(JSON.stringify(res.body.message)).not.toBe('""');
  };

  const postExpense = (body: Record<string, unknown>) =>
    supertest(app.getHttpServer())
      .post(`/trips/${tripId}/events/shared-expense`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send(body);

  const validExpense = () => ({
    amount: 1000,
    payers: [{ memberId: ownerMemberId, amountPaid: 1000 }],
    split: { method: 'EQUAL', participantIds: [ownerMemberId] },
  });

  const postLoan = (body: Record<string, unknown>) =>
    supertest(app.getHttpServer())
      .post(`/trips/${tripId}/events/loan`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send(body);

  const createLoan = async (amount: number) => {
    const res = await postLoan({
      lenderMemberId: ownerMemberId,
      borrowerMemberId: otherMemberId,
      amount,
    }).expect(201);
    return res.body.id as string;
  };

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

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "Posting", "Attachment", "BusinessEvent", "Member", "Trip", "User", "RefreshToken", "SecurityQuestion", "PasswordResetToken" CASCADE;`,
    );

    ownerToken = await registerAndLogin(
      'Bounds Owner',
      'owner-bounds@example.com',
    );
    memberToken = await registerAndLogin(
      'Bounds Member',
      'member-bounds@example.com',
    );

    const tripRes = await supertest(app.getHttpServer())
      .post('/trips')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Bounds Trip', currency: 'LKR' })
      .expect(201);
    tripId = tripRes.body.id as string;
    ownerMemberId = tripRes.body.members[0].id as string;

    const memberRes = await supertest(app.getHttpServer())
      .post(`/trips/${tripId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'member-bounds@example.com', role: 'MEMBER' })
      .expect(201);
    otherMemberId = memberRes.body.id as string;
  });

  // ─── Auth / account DTO bounds ─────────────────────────────────────────────

  describe('auth DTO string bounds', () => {
    it('rejects oversized email, password, token, and recovery fields with 400', async () => {
      const server = app.getHttpServer();

      expectValidationError(
        await supertest(server)
          .post('/auth/register')
          .send({
            name: 'Long Email',
            email: `${'a'.repeat(300)}@example.com`,
            password: 'password123',
            securityQuestions: SECURITY_QUESTIONS,
          }),
      );

      expectValidationError(
        await supertest(server).post('/auth/login').send({
          email: 'owner-bounds@example.com',
          password: LONG_STRING,
        }),
      );

      expectValidationError(
        await supertest(server)
          .post('/auth/forgot-password')
          .send({
            email: `${'a'.repeat(300)}@example.com`,
          }),
      );

      expectValidationError(
        await supertest(server)
          .post('/auth/verify-answers')
          .send({
            email: 'owner-bounds@example.com',
            answers: [{ questionId: 'q1', answer: LONG_STRING }],
          }),
      );

      expectValidationError(
        await supertest(server)
          .post('/auth/verify-answers')
          .send({
            email: 'owner-bounds@example.com',
            answers: [{ questionId: LONG_STRING, answer: 'Fluffy' }],
          }),
      );

      expectValidationError(
        await supertest(server).post('/auth/reset-password').send({
          token: LONG_STRING,
          password: 'newpassword123',
        }),
      );

      expectValidationError(
        await supertest(server).post('/auth/refresh').send({
          refreshToken: LONG_STRING,
        }),
      );

      expectValidationError(
        await supertest(server).post('/auth/logout').send({
          refreshToken: LONG_STRING,
        }),
      );
    });

    it('rejects oversized currentPassword values with 400', async () => {
      const server = app.getHttpServer();

      expectValidationError(
        await supertest(server)
          .post('/auth/change-password')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            currentPassword: LONG_STRING,
            newPassword: 'newpassword123',
          }),
      );

      expectValidationError(
        await supertest(server)
          .put('/auth/security-questions')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            currentPassword: LONG_STRING,
            securityQuestions: SECURITY_QUESTIONS,
          }),
      );
    });
  });

  // ─── Trip / member DTO string bounds ──────────────────────────────────────

  describe('trip and member DTO string bounds', () => {
    it('rejects oversized trip name/description/currency and member email with 400', async () => {
      const server = app.getHttpServer();

      expectValidationError(
        await supertest(server)
          .post('/trips')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'n'.repeat(101) }),
      );

      expectValidationError(
        await supertest(server)
          .post('/trips')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'Valid trip', description: 'd'.repeat(501) }),
      );

      expectValidationError(
        await supertest(server)
          .post('/trips')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'Valid trip', currency: LONG_STRING }),
      );

      expectValidationError(
        await supertest(server)
          .post(`/trips/${tripId}/members`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ email: `${'a'.repeat(246)}@example.com` }),
      );
    });

    it('accepts trip name/description at their documented max lengths', async () => {
      const res = await supertest(app.getHttpServer())
        .post('/trips')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'n'.repeat(100),
          description: 'd'.repeat(500),
          currency: 'USD',
        })
        .expect(201);

      expect(res.body.name).toHaveLength(100);
      expect(res.body.description).toHaveLength(500);
    });
  });

  // ─── Shared expense bounds ────────────────────────────────────────────────

  describe('shared-expense DTO bounds', () => {
    it('rejects amounts above INT32 max on total, payer, and exact-share entries', async () => {
      const total = await postExpense({
        ...validExpense(),
        amount: OVERSIZED_AMOUNT,
      });
      expectValidationError(total);
      expect(JSON.stringify(total.body.message)).toContain('amount');

      const payer = await postExpense({
        ...validExpense(),
        payers: [{ memberId: ownerMemberId, amountPaid: OVERSIZED_AMOUNT }],
      });
      expectValidationError(payer);
      expect(JSON.stringify(payer.body.message)).toContain('amountPaid');

      const share = await postExpense({
        ...validExpense(),
        split: {
          method: 'EXACT',
          shares: [{ memberId: ownerMemberId, shareOwed: OVERSIZED_AMOUNT }],
        },
      });
      expectValidationError(share);
      expect(JSON.stringify(share.body.message)).toContain('shareOwed');
    });

    it('accepts shared-expense values at the INT32 and string max boundaries', async () => {
      const res = await postExpense({
        amount: INT32_MAX,
        payers: [{ memberId: ownerMemberId, amountPaid: INT32_MAX }],
        split: { method: 'EQUAL', participantIds: [ownerMemberId] },
        category: 'c'.repeat(100),
        notes: 'n'.repeat(500),
      }).expect(201);

      expect(res.body.amount).toBe(INT32_MAX);
      expect(res.body.category).toHaveLength(100);
      expect(res.body.notes).toHaveLength(500);
    });

    it('rejects oversized notes, category, payer IDs, and participant IDs', async () => {
      expectValidationError(
        await postExpense({ ...validExpense(), notes: LONG_STRING }),
      );
      expectValidationError(
        await postExpense({ ...validExpense(), category: LONG_STRING }),
      );
      expectValidationError(
        await postExpense({
          ...validExpense(),
          payers: [{ memberId: LONG_STRING, amountPaid: 1000 }],
        }),
      );
      expectValidationError(
        await postExpense({
          ...validExpense(),
          split: { method: 'EQUAL', participantIds: [LONG_STRING] },
        }),
      );
    });

    it('caps payers, participantIds, and share arrays at 50 items', async () => {
      const tooManyPayers = Array.from({ length: 51 }, () => ({
        memberId: ownerMemberId,
        amountPaid: 0,
      }));
      const payersRes = await postExpense({
        ...validExpense(),
        payers: tooManyPayers,
      });
      expectValidationError(payersRes);
      expect(JSON.stringify(payersRes.body.message)).toContain(
        'no more than 50',
      );

      const participantRes = await postExpense({
        ...validExpense(),
        split: {
          method: 'EQUAL',
          participantIds: Array.from({ length: 51 }, () => ownerMemberId),
        },
      });
      expectValidationError(participantRes);
      expect(JSON.stringify(participantRes.body.message)).toContain(
        'no more than 50',
      );

      const exactShares = Array.from({ length: 51 }, () => ({
        memberId: ownerMemberId,
        shareOwed: 0,
      }));
      const exactRes = await postExpense({
        ...validExpense(),
        split: { method: 'EXACT', shares: exactShares },
      });
      expectValidationError(exactRes);
      expect(JSON.stringify(exactRes.body.message)).toContain(
        'no more than 50',
      );

      const percentageShares = Array.from({ length: 51 }, () => ({
        memberId: ownerMemberId,
        percent: 100 / 51,
      }));
      const percentageRes = await postExpense({
        ...validExpense(),
        split: { method: 'PERCENTAGE', shares: percentageShares },
      });
      expectValidationError(percentageRes);
      expect(JSON.stringify(percentageRes.body.message)).toContain(
        'no more than 50',
      );

      const weightedShares = Array.from({ length: 51 }, () => ({
        memberId: ownerMemberId,
        weight: 1,
      }));
      const weightedRes = await postExpense({
        ...validExpense(),
        split: { method: 'SHARES', shares: weightedShares },
      });
      expectValidationError(weightedRes);
      expect(JSON.stringify(weightedRes.body.message)).toContain(
        'no more than 50',
      );
    });

    it('rejects unknown properties on nested split and payer objects', async () => {
      const splitRes = await postExpense({
        ...validExpense(),
        split: {
          method: 'EQUAL',
          participantIds: [ownerMemberId],
          unexpectedSplitField: 'nope',
        },
      });
      expectValidationError(splitRes);
      expect(JSON.stringify(splitRes.body.message)).toContain(
        'unexpectedSplitField',
      );

      const shareRes = await postExpense({
        ...validExpense(),
        split: {
          method: 'PERCENTAGE',
          shares: [
            {
              memberId: ownerMemberId,
              percent: 100,
              unexpectedShareField: 'nope',
            },
          ],
        },
      });
      expectValidationError(shareRes);
      expect(JSON.stringify(shareRes.body.message)).toContain(
        'unexpectedShareField',
      );

      const payerRes = await postExpense({
        ...validExpense(),
        payers: [
          {
            memberId: ownerMemberId,
            amountPaid: 1000,
            unexpectedPayerField: 'nope',
          },
        ],
      });
      expectValidationError(payerRes);
      expect(JSON.stringify(payerRes.body.message)).toContain(
        'unexpectedPayerField',
      );
    });

    it('validates fields inside nested split items', async () => {
      expectValidationError(
        await postExpense({
          ...validExpense(),
          split: {
            method: 'PERCENTAGE',
            shares: [{ memberId: ownerMemberId, percent: 0 }],
          },
        }),
      );

      expectValidationError(
        await postExpense({
          ...validExpense(),
          split: {
            method: 'EXACT',
            shares: [{ memberId: ownerMemberId, shareOwed: -1 }],
          },
        }),
      );

      expectValidationError(
        await postExpense({
          ...validExpense(),
          split: { method: 'EQUAL', participantIds: [123] },
        }),
      );
    });
  });

  // ─── Loan / cash-movement / refund / adjustment bounds ────────────────────

  describe('loan DTO bounds', () => {
    it('rejects amount above INT32 max and accepts INT32 max', async () => {
      const oversized = await postLoan({
        lenderMemberId: ownerMemberId,
        borrowerMemberId: otherMemberId,
        amount: OVERSIZED_AMOUNT,
      });
      expectValidationError(oversized);
      expect(JSON.stringify(oversized.body.message)).toContain('amount');

      const boundary = await postLoan({
        lenderMemberId: ownerMemberId,
        borrowerMemberId: otherMemberId,
        amount: INT32_MAX,
      }).expect(201);
      expect(boundary.body.amount).toBe(INT32_MAX);
    });

    it('rejects oversized loan strings and member IDs', async () => {
      expectValidationError(
        await postLoan({
          lenderMemberId: LONG_STRING,
          borrowerMemberId: otherMemberId,
          amount: 1000,
        }),
      );
      expectValidationError(
        await postLoan({
          lenderMemberId: ownerMemberId,
          borrowerMemberId: LONG_STRING,
          amount: 1000,
        }),
      );
      expectValidationError(
        await postLoan({
          lenderMemberId: ownerMemberId,
          borrowerMemberId: otherMemberId,
          amount: 1000,
          notes: LONG_STRING,
        }),
      );
      expectValidationError(
        await postLoan({
          lenderMemberId: ownerMemberId,
          borrowerMemberId: otherMemberId,
          amount: 1000,
          category: LONG_STRING,
        }),
      );
    });
  });

  describe('cash-movement DTO bounds', () => {
    const postCashMovement = (body: Record<string, unknown>) =>
      supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/cash-movement`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send(body);

    it('rejects amount above INT32 max and accepts INT32 max', async () => {
      expectValidationError(
        await postCashMovement({
          cashPayerMemberId: ownerMemberId,
          cashReceiverMemberId: otherMemberId,
          amount: OVERSIZED_AMOUNT,
          type: 'SETTLEMENT',
        }),
      );

      const boundary = await postCashMovement({
        cashPayerMemberId: ownerMemberId,
        cashReceiverMemberId: otherMemberId,
        amount: INT32_MAX,
        type: 'SETTLEMENT',
      }).expect(201);
      expect(boundary.body.amount).toBe(INT32_MAX);
    });

    it('rejects oversized cash-movement strings and member IDs', async () => {
      expectValidationError(
        await postCashMovement({
          cashPayerMemberId: LONG_STRING,
          cashReceiverMemberId: otherMemberId,
          amount: 1000,
          type: 'REPAYMENT',
        }),
      );
      expectValidationError(
        await postCashMovement({
          cashPayerMemberId: ownerMemberId,
          cashReceiverMemberId: LONG_STRING,
          amount: 1000,
          type: 'REPAYMENT',
        }),
      );
      expectValidationError(
        await postCashMovement({
          cashPayerMemberId: ownerMemberId,
          cashReceiverMemberId: otherMemberId,
          amount: 1000,
          type: 'REPAYMENT',
          notes: LONG_STRING,
        }),
      );
      expectValidationError(
        await postCashMovement({
          cashPayerMemberId: ownerMemberId,
          cashReceiverMemberId: otherMemberId,
          amount: 1000,
          type: 'REPAYMENT',
          category: LONG_STRING,
        }),
      );
    });
  });

  describe('refund DTO bounds', () => {
    const postRefund = (body: Record<string, unknown>) =>
      supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/refund`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send(body);

    it('rejects refund amount above INT32 max and accepts INT32 max', async () => {
      const originalId = await createLoan(1000);
      const oversized = await postRefund({
        refundOfId: originalId,
        refundAmount: OVERSIZED_AMOUNT,
      });
      expectValidationError(oversized);
      expect(JSON.stringify(oversized.body.message)).toContain('refundAmount');

      const maxOriginalId = await createLoan(INT32_MAX);
      const boundary = await postRefund({
        refundOfId: maxOriginalId,
        refundAmount: INT32_MAX,
      }).expect(201);
      expect(boundary.body.amount).toBe(INT32_MAX);
    });

    it('rejects oversized refund strings and refundOfId', async () => {
      const originalId = await createLoan(1000);

      expectValidationError(
        await postRefund({
          refundOfId: LONG_STRING,
          refundAmount: 1000,
        }),
      );
      expectValidationError(
        await postRefund({
          refundOfId: originalId,
          refundAmount: 1000,
          notes: LONG_STRING,
        }),
      );
      expectValidationError(
        await postRefund({
          refundOfId: originalId,
          refundAmount: 1000,
          category: LONG_STRING,
        }),
      );
    });
  });

  describe('adjustment DTO bounds', () => {
    const postAdjustment = (body: Record<string, unknown>) =>
      supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/adjustment`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send(body);

    it('rejects posting amounts outside signed INT32 bounds and accepts the boundary', async () => {
      const above = await postAdjustment({
        postings: [
          { memberId: ownerMemberId, amount: OVERSIZED_AMOUNT },
          { memberId: otherMemberId, amount: -OVERSIZED_AMOUNT },
        ],
      });
      expectValidationError(above);
      expect(JSON.stringify(above.body.message)).toContain('amount');

      const below = await postAdjustment({
        postings: [
          { memberId: ownerMemberId, amount: -2147483649 },
          { memberId: otherMemberId, amount: 2147483649 },
        ],
      });
      expectValidationError(below);

      const boundary = await postAdjustment({
        postings: [
          { memberId: ownerMemberId, amount: INT32_MAX },
          { memberId: otherMemberId, amount: -INT32_MAX },
        ],
      }).expect(201);
      expect(boundary.body.amount).toBe(INT32_MAX);
    });

    it('rejects a derived adjustment amount above INT32 max', async () => {
      const res = await postAdjustment({
        postings: [
          { memberId: ownerMemberId, amount: INT32_MAX },
          { memberId: ownerMemberId, amount: 1 },
          { memberId: otherMemberId, amount: -2147483648 },
        ],
      });
      expectValidationError(res);
      expect(JSON.stringify(res.body.message)).toContain(
        'adjustment positive total',
      );
    });

    it('caps postings at 50 items', async () => {
      const res = await postAdjustment({
        postings: Array.from({ length: 51 }, () => ({
          memberId: ownerMemberId,
          amount: 0,
        })),
      });
      expectValidationError(res);
      expect(JSON.stringify(res.body.message)).toContain('no more than 50');
    });

    it('rejects oversized adjustment strings and member IDs', async () => {
      expectValidationError(
        await postAdjustment({
          postings: [
            { memberId: LONG_STRING, amount: 1000 },
            { memberId: otherMemberId, amount: -1000 },
          ],
        }),
      );
      expectValidationError(
        await postAdjustment({
          postings: [
            { memberId: ownerMemberId, amount: 1000 },
            { memberId: otherMemberId, amount: -1000 },
          ],
          notes: LONG_STRING,
        }),
      );
      expectValidationError(
        await postAdjustment({
          postings: [
            { memberId: ownerMemberId, amount: 1000 },
            { memberId: otherMemberId, amount: -1000 },
          ],
          category: LONG_STRING,
        }),
      );
    });
  });

  // ─── Pagination bounds ────────────────────────────────────────────────────

  describe('pagination query bounds', () => {
    it('rejects page above the max and accepts the max page without 500', async () => {
      const server = app.getHttpServer();

      const overMax = await supertest(server)
        .get(`/trips/${tripId}/events?page=1000001`)
        .set('Authorization', `Bearer ${memberToken}`);
      expectValidationError(overMax);
      expect(JSON.stringify(overMax.body.message)).toContain('page');

      expectValidationError(
        await supertest(server)
          .get(`/trips/${tripId}/events?page=1000000000000`)
          .set('Authorization', `Bearer ${memberToken}`),
      );

      expectValidationError(
        await supertest(server)
          .get(`/trips/${tripId}/events?page=0`)
          .set('Authorization', `Bearer ${memberToken}`),
      );

      await supertest(server)
        .get(`/trips/${tripId}/events?page=1000000&pageSize=1`)
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(200);
    });

    it('keeps the documented pageSize cap behavior (pageSize=10000 -> 200, never 500)', async () => {
      // pageSize is intentionally uncapped at DTO level per pagination.dto.ts;
      // resolvePagination clamps it to PAGE_SIZE_MAX (200).
      const res = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/events?pageSize=10000`)
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(200);

      expect(res.body.pageSize).toBe(200);
    });
  });

  // ─── Malformed route IDs ──────────────────────────────────────────────────

  describe('malformed route IDs', () => {
    it('never returns 500 for traversal, oversized, or empty IDs', async () => {
      const server = app.getHttpServer();
      const eventId = await createLoan(1000);

      expect(eventId).toBeDefined();

      const traversal = await supertest(server)
        .get(`/trips/${tripId}/events/${encodeURIComponent('../../etc')}`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(traversal.status).not.toBe(500);
      expect([400, 404]).toContain(traversal.status);

      const oversizedEventId = await supertest(server)
        .get(`/trips/${tripId}/events/${'x'.repeat(10000)}`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(oversizedEventId.status).toBe(404);

      const oversizedTripId = await supertest(server)
        .get(`/trips/${'x'.repeat(10000)}/summary`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(oversizedTripId.status).not.toBe(500);
      expect([400, 403, 404]).toContain(oversizedTripId.status);

      const emptyTripId = await supertest(server)
        .get('/trips//summary')
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(emptyTripId.status).not.toBe(500);
      expect([400, 404]).toContain(emptyTripId.status);
    });
  });
});

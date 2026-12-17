import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const supertest = require('supertest') as (app: unknown) => import('supertest').SuperTest<import('supertest').Test>;
import * as bcrypt from 'bcrypt';
import { AppModule } from '../src/app.module';
import { hashToken } from '../src/auth/auth.service';
import { PrismaService } from '../src/common/prisma/prisma.service';

/**
 * E2E integration tests for Phase 3: Auth, Trips, Members, Role enforcement.
 * Runs against the real tally_test PostgreSQL database.
 */

const SECURITY_QUESTIONS = [
  { question: 'What was the name of your first pet?', answer: 'Fluffy' },
  { question: 'In which city were you born?', answer: 'Kandy' },
];

function registerUser(
  server: import('supertest').SuperTest<import('supertest').Test>,
  name: string,
  email: string,
  password = 'password123',
) {
  return server
    .post('/auth/register')
    .send({ name, email, password, securityQuestions: SECURITY_QUESTIONS });
}

function loginUser(
  server: import('supertest').SuperTest<import('supertest').Test>,
  email: string,
  password = 'password123',
) {
  return server.post('/auth/login').send({ email, password });
}

describe('Phase 3 — Auth, Trips & Members E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: import('supertest').SuperTest<import('supertest').Test>;

  const getTestDbUrl = () =>
    process.env.DATABASE_URL ||
    process.env.TEST_DATABASE_URL ||
    'postgresql://hirushikanth@127.0.0.1:5432/tally_test';

  beforeAll(async () => {
    process.env.DATABASE_URL = getTestDbUrl();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }),
    );
    await app.init();
    server = supertest(app.getHttpServer());

    prisma = moduleFixture.get<PrismaService>(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "Posting", "Attachment", "BusinessEvent", "Member", "Trip", "User", "RefreshToken", "SecurityQuestion", "PasswordResetToken" CASCADE;`,
    );
  });

  // ─── Auth ──────────────────────────────────────────────────────────────────

  describe('POST /auth/register', () => {
    it('creates an account WITHOUT a session — user signs in afterwards', async () => {
      const res = await registerUser(
        server,
        'Alice',
        'alice@example.com',
      ).expect(201);

      expect(res.body.user.email).toBe('alice@example.com');
      expect(res.body.accessToken).toBeUndefined();
      expect(res.body.refreshToken).toBeUndefined();

      const login = await loginUser(server, 'alice@example.com').expect(200);
      expect(login.body.accessToken).toBeDefined();
    });

    it('returns 409 if email is already taken', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');

      await registerUser(server, 'Alice2', 'alice@example.com').expect(409);
    });

    it('returns 409 (not 500) when two concurrent registrations race on the same email', async () => {
      const attempt = () =>
        registerUser(server, 'Racer', 'racer@example.com');

      const [a, b] = await Promise.all([attempt(), attempt()]);
      const statuses = [a.status, b.status].sort();
      // P2002 unique violation surfaces as 409 via the global filter,
      // never a masked 500.
      expect(statuses).toEqual([201, 409]);
    });

    it('returns 400 for invalid email format', async () => {
      await registerUser(server, 'Alice', 'not-an-email').expect(400);
    });

    it('returns 400 for a short password', async () => {
      await registerUser(server, 'Alice', 'alice@example.com', 'short').expect(
        400,
      );
    });

    it('returns 400 for a password without a letter or number', async () => {
      await registerUser(
        server,
        'Alice',
        'alice@example.com',
        'lettersonly',
      ).expect(400);
      await registerUser(server, 'Alice', 'alice@example.com', '12345678').expect(
        400,
      );
    });

    it('returns 400 when security questions are missing or invalid', async () => {
      await supertest(app.getHttpServer())
        .post('/auth/register')
        .send({
          name: 'NoQuestions',
          email: 'noquestions@example.com',
          password: 'password123',
        })
        .expect(400);

      await supertest(app.getHttpServer())
        .post('/auth/register')
        .send({
          name: 'BadQuestions',
          email: 'badquestions@example.com',
          password: 'password123',
          securityQuestions: [
            { question: 'Only one question?', answer: 'Yes' },
          ],
        })
        .expect(400);

      await supertest(app.getHttpServer())
        .post('/auth/register')
        .send({
          name: 'ShortAnswer',
          email: 'shortanswer@example.com',
          password: 'password123',
          securityQuestions: [
            { question: 'Q1', answer: 'x' },
            { question: 'Q2', answer: 'y' },
          ],
        })
        .expect(400);
    });

    it('normalizes email to trimmed lowercase before storing', async () => {
      const res = await supertest(app.getHttpServer())
        .post('/auth/register')
        .send({
          name: 'Alice',
          email: '  Alice@Example.COM ',
          password: 'password123',
          securityQuestions: SECURITY_QUESTIONS,
        })
        .expect(201);

      expect(res.body.user.email).toBe('alice@example.com');

      // Login with the normalized email also succeeds
      const login = await loginUser(server, 'ALICE@example.com').expect(200);
      expect(login.body.user.email).toBe('alice@example.com');
    });
  });

  describe('POST /auth/login', () => {
    beforeEach(async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
    });

    it('returns a JWT for valid credentials', async () => {
      const res = await loginUser(server, 'alice@example.com').expect(200);

      expect(res.body.accessToken).toBeDefined();
      expect(res.body.refreshToken).toBeDefined();
      expect(res.body.user.email).toBe('alice@example.com');
    });

    it('returns 401 for wrong password', async () => {
      await loginUser(server, 'alice@example.com', 'wrongpassword').expect(401);
    });

    it('returns 401 for unknown email', async () => {
      await loginUser(server, 'ghost@example.com').expect(401);
    });
  });

  // ─── Forgot password (security questions) ──────────────────────────────────

  describe('POST /auth/forgot-password', () => {
    it('returns the security questions for an existing account', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');

      const res = await supertest(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ email: 'alice@example.com' })
        .expect(200);

      expect(res.body.found).toBe(true);
      expect(res.body.questions).toHaveLength(2);
      expect(res.body.questions[0].question).toBe(
        'What was the name of your first pet?',
      );
      expect(res.body.questions[0].id).toBeDefined();
      // Never leak answer hashes
      expect(res.body.questions[0].answerHash).toBeUndefined();
    });

    it('returns found:false for an unknown email (accepted D6 enumeration behaviour)', async () => {
      const res = await supertest(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ email: 'ghost@example.com' })
        .expect(200);

      expect(res.body).toEqual({ found: false, questions: [] });
    });
  });

  describe('POST /auth/verify-answers', () => {
    async function lookupQuestions(email: string) {
      const res = await supertest(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ email })
        .expect(200);
      return res.body.questions as { id: string; question: string }[];
    }

    it('returns a one-time reset token for correct answers', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const questions = await lookupQuestions('alice@example.com');

      const res = await supertest(app.getHttpServer())
        .post('/auth/verify-answers')
        .send({
          email: 'alice@example.com',
          answers: questions.map((q) => ({
            questionId: q.id,
            answer: SECURITY_QUESTIONS.find((sq) => sq.question === q.question)
              ?.answer,
          })),
        })
        .expect(200);

      expect(res.body.resetToken).toBeDefined();
    });

    it('returns 401 for incorrect answers', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const questions = await lookupQuestions('alice@example.com');

      await supertest(app.getHttpServer())
        .post('/auth/verify-answers')
        .send({
          email: 'alice@example.com',
          answers: questions.map((q) => ({
            questionId: q.id,
            answer: 'totally-wrong',
          })),
        })
        .expect(401);
    });

    it('returns 401 when only one of two stored questions is answered', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const questions = await lookupQuestions('alice@example.com');

      await supertest(app.getHttpServer())
        .post('/auth/verify-answers')
        .send({
          email: 'alice@example.com',
          answers: [
            {
              questionId: questions[0].id,
              answer: 'Fluffy',
            },
          ],
        })
        .expect(401);
    });

    it('returns 401 when question IDs are duplicated', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const questions = await lookupQuestions('alice@example.com');

      await supertest(app.getHttpServer())
        .post('/auth/verify-answers')
        .send({
          email: 'alice@example.com',
          answers: [
            { questionId: questions[0].id, answer: 'Fluffy' },
            { questionId: questions[0].id, answer: 'Fluffy' },
          ],
        })
        .expect(401);
    });

    it('returns 401 for unknown or extra question IDs', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const questions = await lookupQuestions('alice@example.com');

      // Unknown ID replacing a stored question
      await supertest(app.getHttpServer())
        .post('/auth/verify-answers')
        .send({
          email: 'alice@example.com',
          answers: [
            { questionId: questions[0].id, answer: 'Fluffy' },
            { questionId: 'unknown-question-id', answer: 'Kandy' },
          ],
        })
        .expect(401);

      // Extra unknown ID alongside the complete stored set
      await supertest(app.getHttpServer())
        .post('/auth/verify-answers')
        .send({
          email: 'alice@example.com',
          answers: [
            { questionId: questions[0].id, answer: 'Fluffy' },
            { questionId: questions[1].id, answer: 'Kandy' },
            { questionId: 'unknown-question-id', answer: 'extra' },
          ],
        })
        .expect(401);
    });

    it('returns 401 for answers on a different account', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const questions = await lookupQuestions('alice@example.com');

      // Replay Alice's question ids from Bob's account
      await registerUser(server, 'Bob', 'bob@example.com');
      await supertest(app.getHttpServer())
        .post('/auth/verify-answers')
        .send({
          email: 'bob@example.com',
          answers: questions.map((q) => ({
            questionId: q.id,
            answer: 'Fluffy',
          })),
        })
        .expect(401);
    });

    it('returns 401 for an unknown email', async () => {
      await supertest(app.getHttpServer())
        .post('/auth/verify-answers')
        .send({
          email: 'ghost@example.com',
          answers: [{ questionId: 'any-id', answer: 'any-answer' }],
        })
        .expect(401);
    });
  });

  describe('POST /auth/reset-password', () => {
    async function getResetToken(email: string) {
      const lookup = await supertest(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ email })
        .expect(200);
      const res = await supertest(app.getHttpServer())
        .post('/auth/verify-answers')
        .send({
          email,
          answers: (lookup.body.questions as {
            id: string;
            question: string;
          }[]).map((q) => ({
            questionId: q.id,
            answer:
              SECURITY_QUESTIONS.find((sq) => sq.question === q.question)
                ?.answer ?? '',
          })),
        })
        .expect(200);
      return res.body.resetToken as string;
    }

    it('resets the password and revokes existing sessions', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const login = await loginUser(server, 'alice@example.com').expect(200);
      const oldRefreshToken = login.body.refreshToken as string;

      const token = await getResetToken('alice@example.com');
      const res = await supertest(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token, password: 'newpassword456' })
        .expect(200);
      expect(res.body.success).toBe(true);

      // Old password no longer works, new one does
      await loginUser(server, 'alice@example.com', 'password123').expect(401);
      await loginUser(server, 'alice@example.com', 'newpassword456').expect(200);

      // Old session was revoked
      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: oldRefreshToken })
        .expect(401);
    });

    it('rejects a used reset token (replay)', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const token = await getResetToken('alice@example.com');

      await supertest(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token, password: 'newpassword456' })
        .expect(200);
      await supertest(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token, password: 'anotherpass123' })
        .expect(401);
    });

    it('consumes a reset token exactly once under concurrent redemption', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const token = await getResetToken('alice@example.com');
      const passwords = ['newpassword456', 'anotherpass789'];

      const responses = await Promise.all(
        passwords.map((password) =>
          supertest(app.getHttpServer())
            .post('/auth/reset-password')
            .send({ token, password }),
        ),
      );

      expect(responses.map((res) => res.status).sort()).toEqual([200, 401]);
      const winnerIndex = responses.findIndex((res) => res.status === 200);
      const loserIndex = winnerIndex === 0 ? 1 : 0;

      await loginUser(
        server,
        'alice@example.com',
        passwords[winnerIndex]!,
      ).expect(200);
      await loginUser(
        server,
        'alice@example.com',
        passwords[loserIndex]!,
      ).expect(401);
      await loginUser(server, 'alice@example.com', 'password123').expect(401);
    });

    it('rejects a bogus reset token', async () => {
      await supertest(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token: 'bogus-token', password: 'newpassword456' })
        .expect(401);
    });
  });

  // ─── Account settings (authenticated) ──────────────────────────────────────

  describe('Account settings', () => {
    const loginAs = async (email: string, password = 'password123') => {
      const res = await loginUser(server, email, password).expect(200);
      return res.body.accessToken as string;
    };

    it('GET /auth/security-questions requires authentication', async () => {
      await supertest(app.getHttpServer())
        .get('/auth/security-questions')
        .expect(401);
    });

    it('GET /auth/security-questions returns the questions (never answer hashes)', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const token = await loginAs('alice@example.com');

      const res = await supertest(app.getHttpServer())
        .get('/auth/security-questions')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body).toHaveLength(2);
      expect(res.body.map((q: { question: string }) => q.question)).toEqual([
        'What was the name of your first pet?',
        'In which city were you born?',
      ]);
      expect(res.body[0].answerHash).toBeUndefined();
    });

    it('allows legacy accounts (no questions) to set security questions', async () => {
      // Simulate an account created before security questions existed.
      await prisma.user.create({
        data: {
          name: 'Legacy',
          email: 'legacy@example.com',
          passwordHash: await bcrypt.hash('password123', 12),
        },
      });
      const token = await loginAs('legacy@example.com');
      const bearer = `Bearer ${token}`;

      const before = await supertest(app.getHttpServer())
        .get('/auth/security-questions')
        .set('Authorization', bearer)
        .expect(200);
      expect(before.body).toEqual([]);

      await supertest(app.getHttpServer())
        .put('/auth/security-questions')
        .set('Authorization', bearer)
        .send({
          currentPassword: 'password123',
          securityQuestions: [
            { question: 'First pet?', answer: 'Rex' },
            { question: 'Birth city?', answer: 'Kandy' },
          ],
        })
        .expect(200);

      const after = await supertest(app.getHttpServer())
        .get('/auth/security-questions')
        .set('Authorization', bearer)
        .expect(200);
      expect(after.body).toHaveLength(2);
      expect(after.body.map((q: { question: string }) => q.question)).toEqual([
        'First pet?',
        'Birth city?',
      ]);
    });

    it('replaces existing security questions', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const token = await loginAs('alice@example.com');
      const bearer = `Bearer ${token}`;

      await supertest(app.getHttpServer())
        .put('/auth/security-questions')
        .set('Authorization', bearer)
        .send({
          currentPassword: 'password123',
          securityQuestions: [
            { question: 'Favourite movie?', answer: 'Inception' },
            { question: 'First school?', answer: 'Hillside' },
          ],
        })
        .expect(200);

      const after = await supertest(app.getHttpServer())
        .get('/auth/security-questions')
        .set('Authorization', bearer)
        .expect(200);
      expect(after.body).toHaveLength(2);
      expect(after.body.map((q: { question: string }) => q.question)).toEqual([
        'Favourite movie?',
        'First school?',
      ]);
    });

    it('PUT /auth/security-questions rejects the wrong current password', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const token = await loginAs('alice@example.com');

      await supertest(app.getHttpServer())
        .put('/auth/security-questions')
        .set('Authorization', `Bearer ${token}`)
        .send({
          currentPassword: 'wrong-password',
          securityQuestions: SECURITY_QUESTIONS,
        })
        .expect(401);
    });

    it('PUT /auth/security-questions rejects duplicate questions', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const token = await loginAs('alice@example.com');

      await supertest(app.getHttpServer())
        .put('/auth/security-questions')
        .set('Authorization', `Bearer ${token}`)
        .send({
          currentPassword: 'password123',
          securityQuestions: [
            { question: 'First pet?', answer: 'Rex' },
            { question: 'First pet?', answer: 'Fluffy' },
          ],
        })
        .expect(400);
    });

    it('POST /auth/change-password requires authentication', async () => {
      await supertest(app.getHttpServer())
        .post('/auth/change-password')
        .send({ currentPassword: 'password123', newPassword: 'newpassword456' })
        .expect(401);
    });

    it('POST /auth/change-password rejects the wrong current password', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const token = await loginAs('alice@example.com');

      await supertest(app.getHttpServer())
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: 'nope', newPassword: 'newpassword456' })
        .expect(401);
    });

    it('POST /auth/change-password rejects a weak new password', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const token = await loginAs('alice@example.com');

      await supertest(app.getHttpServer())
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: 'password123', newPassword: 'short' })
        .expect(400);
    });

    it('POST /auth/change-password updates the password, rotates the session and signs out other devices', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const login = await loginUser(server, 'alice@example.com').expect(200);
      const oldRefreshToken = login.body.refreshToken as string;
      const token = login.body.accessToken as string;

      const res = await supertest(app.getHttpServer())
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: 'password123', newPassword: 'newpassword456' })
        .expect(200);

      // Fresh session for this device…
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.refreshToken).toBeDefined();
      expect(res.body.refreshToken).not.toBe(oldRefreshToken);

      // …old sessions are dead, old password fails, new password works.
      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: oldRefreshToken })
        .expect(401);
      await loginUser(server, 'alice@example.com', 'password123').expect(401);
      await loginUser(server, 'alice@example.com', 'newpassword456').expect(200);

      // The fresh refresh token keeps working.
      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: res.body.refreshToken })
        .expect(200);
    });

    it('issues a fresh token family on change-password, isolated from revoked families', async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      const loginA = await loginUser(server, 'alice@example.com').expect(200);
      const loginB = await loginUser(server, 'alice@example.com').expect(200);
      const oldTokenA = loginA.body.refreshToken as string;
      const oldTokenB = loginB.body.refreshToken as string;

      const oldRowA = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(oldTokenA) },
      });
      const oldRowB = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(oldTokenB) },
      });
      expect(oldRowA?.familyId).toBeTruthy();
      expect(oldRowB?.familyId).toBeTruthy();
      expect(oldRowA?.familyId).not.toBe(oldRowB?.familyId);

      const res = await supertest(app.getHttpServer())
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${loginA.body.accessToken}`)
        .send({ currentPassword: 'password123', newPassword: 'newpassword456' })
        .expect(200);
      const freshToken = res.body.refreshToken as string;
      const freshRow = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(freshToken) },
      });

      expect(freshRow?.familyId).toBeTruthy();
      expect(freshRow?.familyId).not.toBe(oldRowA?.familyId);
      expect(freshRow?.familyId).not.toBe(oldRowB?.familyId);

      // Replaying revoked sessions revokes only their own old families.
      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: oldTokenA })
        .expect(401);
      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: oldTokenB })
        .expect(401);

      // The fresh family is still valid and rotates normally.
      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: freshToken })
        .expect(200);
    });
  });

  // ─── Refresh tokens ───────────────────────────────────────────────────────

  describe('POST /auth/refresh', () => {
    it('rotates the refresh token and inherits the family id', async () => {
      await registerUser(server, 'Dana', 'dana@example.com');
      const login = await loginUser(server, 'dana@example.com').expect(200);
      const firstRefresh = login.body.refreshToken as string;

      const res = await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: firstRefresh })
        .expect(200);

      expect(res.body.accessToken).toBeDefined();
      expect(res.body.refreshToken).toBeDefined();
      expect(res.body.refreshToken).not.toBe(firstRefresh);
      expect(res.body.user.email).toBe('dana@example.com');

      const firstRow = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(firstRefresh) },
      });
      const rotatedRow = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(res.body.refreshToken) },
      });
      expect(firstRow?.familyId).toBeTruthy();
      expect(rotatedRow?.familyId).toBe(firstRow?.familyId);
      expect(rotatedRow?.revokedAt).toBeNull();
    });

    it('rejects a rotated (reused) refresh token and revokes its family', async () => {
      await registerUser(server, 'Eve', 'eve@example.com');
      const login = await loginUser(server, 'eve@example.com').expect(200);
      const firstRefresh = login.body.refreshToken as string;
      const firstRow = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(firstRefresh) },
      });

      const rotated = await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: firstRefresh })
        .expect(200);
      const secondRefresh = rotated.body.refreshToken as string;

      // Move the rotation timestamp outside the replay grace window so this
      // test exercises reuse detection.
      await prisma.refreshToken.update({
        where: { tokenHash: hashToken(firstRefresh) },
        data: { revokedAt: new Date(Date.now() - 60_000) },
      });

      // Replay of the presented token after rotation must fail and revoke
      // every still-active token in that family.
      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: firstRefresh })
        .expect(401);

      const familyRows = await prisma.refreshToken.findMany({
        where: {
          userId: login.body.user.id,
          familyId: firstRow?.familyId,
        },
      });
      expect(familyRows).toHaveLength(2);
      expect(familyRows.every((row) => row.revokedAt !== null)).toBe(true);

      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: secondRefresh })
        .expect(401);
    });

    it('leaves other login families valid when one family is replayed', async () => {
      await registerUser(server, 'Eve', 'eve@example.com');
      const sessionA = await loginUser(server, 'eve@example.com').expect(200);
      const sessionB = await loginUser(server, 'eve@example.com').expect(200);
      const tokenA1 = sessionA.body.refreshToken as string;
      const tokenB1 = sessionB.body.refreshToken as string;
      const rowA1 = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(tokenA1) },
      });
      const rowB1 = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(tokenB1) },
      });
      expect(rowA1?.familyId).not.toBe(rowB1?.familyId);

      const rotatedA = await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: tokenA1 })
        .expect(200);
      const tokenA2 = rotatedA.body.refreshToken as string;

      // Move rotation outside the replay grace window to exercise reuse
      // detection.
      await prisma.refreshToken.update({
        where: { tokenHash: hashToken(tokenA1) },
        data: { revokedAt: new Date(Date.now() - 60_000) },
      });

      // Replay in family A must revoke A's active child but not family B.
      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: tokenA1 })
        .expect(401);

      const rowA2 = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(tokenA2) },
      });
      const rowB1After = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(tokenB1) },
      });
      expect(rowA2?.revokedAt).not.toBeNull();
      expect(rowB1After?.revokedAt).toBeNull();

      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: tokenA2 })
        .expect(401);
      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: tokenB1 })
        .expect(200);
    });

    it('allows at most one of two concurrent refreshes of the same token to succeed', async () => {
      await registerUser(server, 'Racer', 'racer@example.com');
      const login = await loginUser(server, 'racer@example.com').expect(200);
      const firstRefresh = login.body.refreshToken as string;
      const firstRow = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(firstRefresh) },
      });

      const responses = await Promise.all([
        supertest(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: firstRefresh }),
        supertest(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: firstRefresh }),
      ]);

      expect(responses.map((res) => res.status).sort()).toEqual([200, 401]);
      const winner = responses.find((res) => res.status === 200);
      const loser = responses.find((res) => res.status === 401);
      expect(winner?.body.refreshToken).toBeDefined();
      expect(loser?.body.refreshToken).toBeUndefined();

      const familyRows = await prisma.refreshToken.findMany({
        where: {
          userId: login.body.user.id,
          familyId: firstRow?.familyId,
        },
      });
      // Original row + exactly one child; the loser never persists a child
      // and must not revoke the winning child's family.
      expect(familyRows).toHaveLength(2);
      const activeChildren = familyRows.filter(
        (row) => row.id !== firstRow?.id && row.revokedAt === null,
      );
      expect(activeChildren).toHaveLength(1);

      // The winning child token remains usable after the race.
      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: winner?.body.refreshToken })
        .expect(200);
    });

    it('keeps the winning child valid when a duplicate refresh arrives inside the replay grace window', async () => {
      await registerUser(server, 'Racer', 'racer@example.com');
      const login = await loginUser(server, 'racer@example.com').expect(200);
      const firstRefresh = login.body.refreshToken as string;

      const rotated = await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: firstRefresh })
        .expect(200);
      const secondRefresh = rotated.body.refreshToken as string;

      // Duplicate of the just-rotated token within the grace window: rejected
      // without revoking the family, so the winning child stays usable.
      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: firstRefresh })
        .expect(401);

      const secondRow = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(secondRefresh) },
      });
      expect(secondRow?.revokedAt).toBeNull();

      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: secondRefresh })
        .expect(200);
    });

    it('returns 401 for an unknown token', async () => {
      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: 'totally-bogus-token' })
        .expect(401);
    });
  });

  describe('POST /auth/logout', () => {
    it('revokes the refresh token so it can no longer be used', async () => {
      await registerUser(server, 'Frank', 'frank@example.com');
      const login = await loginUser(server, 'frank@example.com').expect(200);
      const refreshToken = login.body.refreshToken as string;

      await supertest(app.getHttpServer())
        .post('/auth/logout')
        .send({ refreshToken })
        .expect(200);

      await supertest(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken })
        .expect(401);
    });

    it('is idempotent — logging out twice still succeeds', async () => {
      await registerUser(server, 'Grace', 'grace@example.com');
      const login = await loginUser(server, 'grace@example.com').expect(200);
      const refreshToken = login.body.refreshToken as string;

      await supertest(app.getHttpServer())
        .post('/auth/logout')
        .send({ refreshToken })
        .expect(200);
      await supertest(app.getHttpServer())
        .post('/auth/logout')
        .send({ refreshToken })
        .expect(200);
    });
  });

  // ─── Trips ─────────────────────────────────────────────────────────────────

  describe('Trips API', () => {
    let aliceToken: string;
    let bobToken: string;

    beforeEach(async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      await registerUser(server, 'Bob', 'bob@example.com');
      const aliceLogin = await loginUser(server, 'alice@example.com').expect(200);
      const bobLogin = await loginUser(server, 'bob@example.com').expect(200);
      aliceToken = aliceLogin.body.accessToken as string;
      bobToken = bobLogin.body.accessToken as string;
    });

    it('POST /trips — creates a trip and assigns creator as OWNER', async () => {
      const res = await supertest(app.getHttpServer())
        .post('/trips')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'Thailand Trip', currency: 'THB' })
        .expect(201);

      expect(res.body.name).toBe('Thailand Trip');
      expect(res.body.members).toHaveLength(1);
      expect(res.body.members[0].role).toBe('OWNER');
    });

    it('GET /trips — returns only trips where user is a member', async () => {
      await supertest(app.getHttpServer())
        .post('/trips')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'Alice Trip' });

      const res = await supertest(app.getHttpServer())
        .get('/trips')
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);

      expect(res.body).toHaveLength(1);
      expect(res.body[0].name).toBe('Alice Trip');

      // Bob has no trips
      const bobRes = await supertest(app.getHttpServer())
        .get('/trips')
        .set('Authorization', `Bearer ${bobToken}`)
        .expect(200);
      expect(bobRes.body).toHaveLength(0);
    });

    it('GET /trips/:id — returns trip for a member', async () => {
      const createRes = await supertest(app.getHttpServer())
        .post('/trips')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'Alice Trip' });
      const tripId = createRes.body.id as string;

      const res = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);

      expect(res.body.id).toBe(tripId);
    });

    it('GET /trips/:id — returns 404 for non-member', async () => {
      const createRes = await supertest(app.getHttpServer())
        .post('/trips')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'Alice Trip' });
      const tripId = createRes.body.id as string;

      await supertest(app.getHttpServer())
        .get(`/trips/${tripId}`)
        .set('Authorization', `Bearer ${bobToken}`)
        .expect(404);
    });

    it('POST /trips/:id/archive — OWNER can archive trip', async () => {
      const createRes = await supertest(app.getHttpServer())
        .post('/trips')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'Alice Trip' });
      const tripId = createRes.body.id as string;

      const res = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/archive`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);

      expect(res.body.status).toBe('ARCHIVED');
    });

    it('POST /trips/:id/archive — returns 401 without a token', async () => {
      const createRes = await supertest(app.getHttpServer())
        .post('/trips')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'Alice Trip' });
      const tripId = createRes.body.id as string;

      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/archive`)
        .expect(401);
    });
  });

  // ─── Members ───────────────────────────────────────────────────────────────

  describe('Members API', () => {
    let aliceToken: string;
    let bobToken: string;
    let viewerToken: string;
    let tripId: string;

    beforeEach(async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      await registerUser(server, 'Bob', 'bob@example.com');
      await registerUser(server, 'Viewer', 'viewer@example.com');

      const aliceLogin = await loginUser(server, 'alice@example.com').expect(200);
      const bobLogin = await loginUser(server, 'bob@example.com').expect(200);
      const viewerLogin = await loginUser(server, 'viewer@example.com').expect(200);
      aliceToken = aliceLogin.body.accessToken as string;
      bobToken = bobLogin.body.accessToken as string;
      viewerToken = viewerLogin.body.accessToken as string;

      const createRes = await supertest(app.getHttpServer())
        .post('/trips')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'Group Trip' });
      tripId = createRes.body.id as string;
    });

    it('GET /trips/:tripId/members — OWNER can list members', async () => {
      const res = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);

      expect(res.body).toHaveLength(1);
      expect(res.body[0].role).toBe('OWNER');
    });

    it('POST /trips/:tripId/members — OWNER can add a MEMBER', async () => {
      const res = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'bob@example.com', role: 'MEMBER' })
        .expect(201);

      expect(res.body.role).toBe('MEMBER');
      expect(res.body.user.email).toBe('bob@example.com');
    });

    it('POST /trips/:tripId/members — OWNER can add a VIEWER', async () => {
      const res = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'viewer@example.com', role: 'VIEWER' })
        .expect(201);

      expect(res.body.role).toBe('VIEWER');
    });

    it('GET /trips/:tripId/members — VIEWER can read members (role = VIEWER allowed)', async () => {
      // Add viewer to trip
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'viewer@example.com', role: 'VIEWER' });

      const res = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .expect(200);

      expect(res.body.length).toBeGreaterThanOrEqual(1);
    });

    it('POST /trips/:tripId/members — uses a uniform failure for unknown accounts and active members', async () => {
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'bob@example.com', role: 'MEMBER' })
        .expect(201);

      const activeMember = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'bob@example.com', role: 'MEMBER' })
        .expect(409);
      const unknownAccount = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'ghost@example.com', role: 'MEMBER' })
        .expect(409);

      expect(activeMember.body.message).toBe(
        'User could not be added to this trip',
      );
      expect(unknownAccount.body.message).toBe(activeMember.body.message);
    });

    it('POST /trips/:tripId/members — VIEWER cannot add members (403 Forbidden)', async () => {
      // Add viewer to trip
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'viewer@example.com', role: 'VIEWER' });

      // Viewer tries to add Bob — should be 403
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({ email: 'bob@example.com', role: 'MEMBER' })
        .expect(403);
    });

    it('POST /trips/:tripId/members — non-member cannot add members (403 Forbidden)', async () => {
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ email: 'viewer@example.com', role: 'MEMBER' })
        .expect(403);
    });

    it('POST /trips/:tripId/members/leave — MEMBER with zero balance can leave trip', async () => {
      // Add Bob as MEMBER
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'bob@example.com', role: 'MEMBER' });

      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members/leave`)
        .set('Authorization', `Bearer ${bobToken}`)
        .expect(200);

      // Bob is no longer in the list
      const members = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`);
      const bobMember = (members.body as { user: { email: string } }[]).find(
        (m) => m.user.email === 'bob@example.com',
      );
      expect(bobMember).toBeUndefined();
    });

    it('POST /trips/:tripId/members/leave — rejects leaving with a non-zero balance and keeps membership active', async () => {
      const addBob = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'bob@example.com', role: 'MEMBER' })
        .expect(201);
      const bobMemberId = addBob.body.id as string;

      const trip = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      const aliceMemberId = (
        trip.body.members as { id: string; role: string }[]
      ).find((m) => m.role === 'OWNER')!.id;

      // Bob lends to Alice, giving Bob +1000 and Alice -1000.
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/loan`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          lenderMemberId: bobMemberId,
          borrowerMemberId: aliceMemberId,
          amount: 1000,
        })
        .expect(201);

      const leave = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members/leave`)
        .set('Authorization', `Bearer ${bobToken}`)
        .expect(400);
      expect(leave.body.message).toContain('non-zero balance');

      const members = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      expect(
        (members.body as { user: { email: string } }[]).some(
          (m) => m.user.email === 'bob@example.com',
        ),
      ).toBe(true);
    });

    it('POST /trips/:tripId/members/leave — leaving at zero keeps active trip totalSum at zero', async () => {
      const addBob = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'bob@example.com', role: 'MEMBER' })
        .expect(201);
      const addViewer = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'viewer@example.com', role: 'VIEWER' })
        .expect(201);
      const bobMemberId = addBob.body.id as string;
      const viewerMemberId = addViewer.body.id as string;

      const trip = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      const aliceMemberId = (
        trip.body.members as { id: string; role: string }[]
      ).find((m) => m.role === 'OWNER')!.id;

      // Alice pays 3000 for three equal shares: Alice +2000, Bob -1000, Viewer -1000.
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/shared-expense`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          amount: 3000,
          payers: [{ memberId: aliceMemberId, amountPaid: 3000 }],
          split: {
            method: 'EQUAL',
            participantIds: [aliceMemberId, bobMemberId, viewerMemberId],
          },
        })
        .expect(201);

      // Bob settles up to zero: Alice +1000, Bob 0, Viewer -1000.
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/cash-movement`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          cashPayerMemberId: bobMemberId,
          cashReceiverMemberId: aliceMemberId,
          amount: 1000,
          type: 'SETTLEMENT',
        })
        .expect(201);

      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members/leave`)
        .set('Authorization', `Bearer ${bobToken}`)
        .expect(200);

      const balances = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger/balances`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      expect(balances.body.totalSum).toBe(0);
      const balanceByMember = new Map<string, number>(
        (
          balances.body.balances as { memberId: string; balance: number }[]
        ).map((b) => [b.memberId, b.balance]),
      );
      expect(balanceByMember.has(bobMemberId)).toBe(false);
      expect(balanceByMember.get(aliceMemberId)).toBe(1000);
      expect(balanceByMember.get(viewerMemberId)).toBe(-1000);
    });

    it('POST /trips/:tripId/members/leave — OWNER cannot leave trip (400 Bad Request)', async () => {
      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members/leave`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(400);
    });
  });

  // ─── Archived trip write policy (D4) ──────────────────────────────────────

  describe('Archived trip read-only policy (D4)', () => {
    let aliceToken: string;
    let bobToken: string;
    let tripId: string;
    let aliceMemberId: string;
    let bobMemberId: string;
    let expenseId: string;

    beforeEach(async () => {
      await registerUser(server, 'Alice', 'alice@example.com');
      await registerUser(server, 'Bob', 'bob@example.com');
      await registerUser(server, 'Charlie', 'charlie@example.com');
      const aliceLogin = await loginUser(server, 'alice@example.com').expect(
        200,
      );
      const bobLogin = await loginUser(server, 'bob@example.com').expect(200);
      aliceToken = aliceLogin.body.accessToken as string;
      bobToken = bobLogin.body.accessToken as string;

      const createRes = await supertest(app.getHttpServer())
        .post('/trips')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'Archived Trip' })
        .expect(201);
      tripId = createRes.body.id as string;
      aliceMemberId = createRes.body.members[0].id as string;

      const addBob = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'bob@example.com', role: 'MEMBER' })
        .expect(201);
      bobMemberId = addBob.body.id as string;

      const expense = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/shared-expense`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          amount: 1000,
          payers: [{ memberId: aliceMemberId, amountPaid: 1000 }],
          split: {
            method: 'EQUAL',
            participantIds: [aliceMemberId, bobMemberId],
          },
        })
        .expect(201);
      expenseId = expense.body.id as string;

      await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/archive`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
    });

    it('rejects all event write routes on an archived trip with a consistent 409', async () => {
      const expectedMessage = 'Trip is archived and read-only';

      const sharedExpense = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/shared-expense`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          amount: 500,
          payers: [{ memberId: aliceMemberId, amountPaid: 500 }],
          split: {
            method: 'EQUAL',
            participantIds: [aliceMemberId, bobMemberId],
          },
        })
        .expect(409);
      expect(sharedExpense.body.message).toBe(expectedMessage);

      const loan = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/loan`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          lenderMemberId: aliceMemberId,
          borrowerMemberId: bobMemberId,
          amount: 500,
        })
        .expect(409);
      expect(loan.body.message).toBe(expectedMessage);

      const cashMovement = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/cash-movement`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          cashPayerMemberId: bobMemberId,
          cashReceiverMemberId: aliceMemberId,
          amount: 500,
          type: 'SETTLEMENT',
        })
        .expect(409);
      expect(cashMovement.body.message).toBe(expectedMessage);

      const refund = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/refund`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ refundOfId: expenseId, refundAmount: 500 })
        .expect(409);
      expect(refund.body.message).toBe(expectedMessage);

      const adjustment = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/events/adjustment`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          postings: [
            { memberId: aliceMemberId, amount: 100 },
            { memberId: bobMemberId, amount: -100 },
          ],
        })
        .expect(409);
      expect(adjustment.body.message).toBe(expectedMessage);

      // No extra event or posting rows were written.
      expect(await prisma.businessEvent.count()).toBe(1);
      expect(await prisma.posting.count()).toBe(2);
    });

    it('rejects member add and leave on an archived trip', async () => {
      const addMember = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ email: 'charlie@example.com', role: 'MEMBER' })
        .expect(409);
      expect(addMember.body.message).toBe('Trip is archived and read-only');

      const leave = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/members/leave`)
        .set('Authorization', `Bearer ${bobToken}`)
        .expect(409);
      expect(leave.body.message).toBe('Trip is archived and read-only');

      const members = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      expect(members.body).toHaveLength(2);
    });

    it('archives idempotently and keeps read routes available', async () => {
      const archiveAgain = await supertest(app.getHttpServer())
        .post(`/trips/${tripId}/archive`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      expect(archiveAgain.body.status).toBe('ARCHIVED');

      const trip = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      expect(trip.body.status).toBe('ARCHIVED');

      await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);

      const events = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/events`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      expect(events.body.total).toBe(1);

      const balances = await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger/balances`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      expect(balances.body.totalSum).toBe(0);

      await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/ledger`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);

      await supertest(app.getHttpServer())
        .get(`/trips/${tripId}/settlements/suggestions`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
    });
  });
});

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const supertest = require('supertest') as (
  app: unknown,
) => import('supertest').SuperTest<import('supertest').Test>;
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

/**
 * V111 hardening: JWT verification is pinned to HS256 and every invalid-token
 * class (missing, malformed, wrong secret, alg:none, tampered, expired) is
 * rejected with a clean 401 error body — never a 500.
 * Runs against the real test PostgreSQL database.
 */
describe('Token hardening — JWT algorithm pin and negative tokens', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let server: import('supertest').SuperTest<import('supertest').Test>;

  const getTestDbUrl = () =>
    process.env.DATABASE_URL ||
    process.env.TEST_DATABASE_URL ||
    'postgresql://hirushikanth@127.0.0.1:5432/tally_test';

  interface SessionUser {
    id: string;
    name: string;
    email: string;
  }

  let user: SessionUser;
  let validAccessToken: string;

  const encodeSegment = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');

  const expectStandardUnauthorized = (res: {
    status: number;
    body: { message?: unknown; statusCode?: unknown };
  }) => {
    expect(res.status).toBe(401);
    expect(res.status).not.toBe(500);
    expect(res.body.statusCode).toBe(401);
    expect(res.body.message).toBeDefined();
    expect(
      typeof res.body.message === 'string'
        ? res.body.message.length > 0
        : Array.isArray(res.body.message) && res.body.message.length > 0,
    ).toBe(true);
  };

  const callProtected = (token?: string) => {
    const req = server.get('/auth/security-questions');
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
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
    server = supertest(app.getHttpServer());

    prisma = moduleFixture.get<PrismaService>(PrismaService);
    jwtService = moduleFixture.get<JwtService>(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "Posting", "Attachment", "BusinessEvent", "Member", "Trip", "User", "RefreshToken", "SecurityQuestion", "PasswordResetToken" CASCADE;`,
    );

    await server
      .post('/auth/register')
      .send({
        name: 'Token Tester',
        email: 'token-tester@example.com',
        password: 'password123',
        securityQuestions: [
          { question: 'First pet?', answer: 'Fluffy' },
          { question: 'Birth city?', answer: 'Kandy' },
        ],
      })
      .expect(201);

    const login = await server
      .post('/auth/login')
      .send({ email: 'token-tester@example.com', password: 'password123' })
      .expect(200);

    validAccessToken = login.body.accessToken as string;
    user = login.body.user as SessionUser;
  });

  it('accepts a valid token as a control', async () => {
    await callProtected(validAccessToken).expect(200);
  });

  it('rejects a request with no Authorization header with 401', async () => {
    const res = await callProtected();
    expectStandardUnauthorized(res);
  });

  it('rejects a malformed non-JWT bearer string with 401', async () => {
    const res = await callProtected('not-a-valid-jwt');
    expectStandardUnauthorized(res);
  });

  it('rejects a token signed with a different secret with 401', async () => {
    const foreignToken = jwtService.sign(
      { sub: user.id, email: user.email },
      {
        secret: 'a-completely-different-secret-that-is-not-configured',
        expiresIn: '15m',
      },
    );

    const res = await callProtected(foreignToken);
    expectStandardUnauthorized(res);
  });

  it('rejects an alg:none token carrying a valid payload with 401', async () => {
    const header = encodeSegment({ alg: 'none', typ: 'JWT' });
    const payload = encodeSegment({
      sub: user.id,
      email: user.email,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const algNoneToken = `${header}.${payload}.`;

    const res = await callProtected(algNoneToken);
    expectStandardUnauthorized(res);
  });

  it('rejects a token with a tampered payload segment with 401', async () => {
    const [header, payload, signature] = validAccessToken.split('.');
    if (!header || !payload || !signature) {
      throw new Error('Expected a three-segment access token');
    }
    const index = Math.floor(payload.length / 2);
    const replacement = payload[index] === 'A' ? 'B' : 'A';
    const tamperedPayload =
      payload.slice(0, index) + replacement + payload.slice(index + 1);
    expect(tamperedPayload).not.toBe(payload);

    const res = await callProtected(
      `${header}.${tamperedPayload}.${signature}`,
    );
    expectStandardUnauthorized(res);
  });

  it('rejects an expired token with 401', async () => {
    const expiredToken = jwtService.sign(
      { sub: user.id, email: user.email },
      { expiresIn: -1 },
    );

    const res = await callProtected(expiredToken);
    expectStandardUnauthorized(res);
  });
});

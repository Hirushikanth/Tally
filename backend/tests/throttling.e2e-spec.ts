import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const supertest = require('supertest') as (app: unknown) => import('supertest').SuperTest<import('supertest').Test>;
import { AppModule } from '../src/app.module';

/**
 * P1.3B — rate limiting behavior under different NODE_ENV values.
 * Runs against the real tally_test PostgreSQL database.
 */
describe('Rate limiting behavior (P1.3B)', () => {
  let app: INestApplication;
  let originalNodeEnv: string | undefined;

  const getTestDbUrl = () =>
    process.env.DATABASE_URL ||
    process.env.TEST_DATABASE_URL ||
    'postgresql://hirushikanth@127.0.0.1:5432/tally_test';

  beforeAll(async () => {
    process.env.DATABASE_URL = getTestDbUrl();
    originalNodeEnv = process.env.NODE_ENV;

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
  });

  afterAll(async () => {
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
    if (app) {
      await app.close();
    }
  });

  afterEach(() => {
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it('enforces the auth-specific limit in production but not in development', async () => {
    const postLogin = () =>
      supertest(app.getHttpServer()).post('/auth/login').send({});

    process.env.NODE_ENV = 'development';
    for (let i = 0; i < 6; i++) {
      const res = await postLogin();
      expect(res.status).toBe(400);
    }

    process.env.NODE_ENV = 'production';
    for (let i = 0; i < 5; i++) {
      const res = await postLogin();
      expect(res.status).toBe(400);
      expect(res.headers['x-ratelimit-limit-auth']).toBe('5');
    }
    const limited = await postLogin();
    expect(limited.status).toBe(429);
  });

  it('enforces the global limit outside test and skips it in test', async () => {
    const getTrip = () =>
      supertest(app.getHttpServer()).get('/trips/nonexistent');

    process.env.NODE_ENV = 'test';
    for (let i = 0; i < 105; i++) {
      const res = await getTrip();
      expect(res.status).toBe(401);
    }

    process.env.NODE_ENV = 'production';
    for (let i = 0; i < 100; i++) {
      const res = await getTrip();
      expect(res.status).toBe(401);
      expect(res.headers['x-ratelimit-limit']).toBe('100');
    }
    const limited = await getTrip();
    expect(limited.status).toBe(429);
  });
});

import { Test, TestingModule } from '@nestjs/testing';
import { Body, Controller, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString } from 'class-validator';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const supertest = require('supertest') as (
  app: unknown,
) => import('supertest').SuperTest<import('supertest').Test>;
import { configureApp } from '../src/main';

class DummyDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsInt()
  @Type(() => Number)
  count!: number;
}

@Controller()
class DummyController {
  @Get()
  getRoot() {
    return { ok: true };
  }

  @Post()
  postDummy(@Body() dto: DummyDto) {
    return { ...dto, countType: typeof dto.count };
  }
}

/**
 * Verifies the real bootstrap wiring exported from main.ts (configureApp)
 * without importing AppModule or touching any database.
 */
describe('Bootstrap wiring — configureApp', () => {
  const ALLOWED_ORIGIN = 'https://allowed.example';
  const SECOND_ORIGIN = 'https://second.example';
  const DISALLOWED_ORIGIN = 'https://evil.example';

  const originalNodeEnv = process.env.NODE_ENV;
  const originalCorsOrigins = process.env.CORS_ORIGINS;

  let app: NestExpressApplication;
  let server: import('supertest').SuperTest<import('supertest').Test>;

  beforeAll(async () => {
    process.env.NODE_ENV = 'production';
    process.env.CORS_ORIGINS = `${ALLOWED_ORIGIN}, ${SECOND_ORIGIN}`;

    const noopLogger = {
      log: () => undefined,
      error: () => undefined,
      warn: () => undefined,
      debug: () => undefined,
      verbose: () => undefined,
      fatal: () => undefined,
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [DummyController],
      providers: [
        ConfigService,
        { provide: Logger, useValue: noopLogger },
      ],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    server = supertest(app.getHttpServer());
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
    if (originalCorsOrigins === undefined) {
      delete process.env.CORS_ORIGINS;
    } else {
      process.env.CORS_ORIGINS = originalCorsOrigins;
    }
  });

  it('applies Helmet security headers (including HSTS in production) and echoes request-id', async () => {
    const res = await server
      .get('/')
      .set('x-request-id', 'bootstrap-test-id')
      .expect(200);

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['strict-transport-security']).toContain('max-age=');
    const csp = res.headers['content-security-policy'];
    expect(typeof csp).toBe('string');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(res.headers['x-request-id']).toBe('bootstrap-test-id');
  });

  it('rejects a JSON body over the 100kb configured limit without accepting it', async () => {
    const res = await server.post('/').send({
      name: 'a'.repeat(110 * 1024),
      count: 1,
    });

    expect(res.status).not.toBe(201);
    expect(res.status).toBe(413);
  });

  it('enforces the global ValidationPipe: rejects unknown properties and transforms types', async () => {
    const unknown = await server
      .post('/')
      .send({ name: 'Valid', count: 2, extra: 'not-allowed' });
    expect(unknown.status).toBe(400);
    expect(JSON.stringify(unknown.body)).toContain('extra');

    const valid = await server
      .post('/')
      .send({ name: 'Valid', count: '7' })
      .expect(201);
    expect(valid.body).toEqual({
      name: 'Valid',
      count: 7,
      countType: 'number',
    });
  });

  it('reflects allowed CORS origins and never reflects disallowed origins', async () => {
    const allowed = await server
      .get('/')
      .set('Origin', ALLOWED_ORIGIN)
      .expect(200);
    expect(allowed.headers['access-control-allow-origin']).toBe(
      ALLOWED_ORIGIN,
    );

    const preflight = await server
      .options('/')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(
      ALLOWED_ORIGIN,
    );

    const disallowed = await server
      .get('/')
      .set('Origin', DISALLOWED_ORIGIN)
      .expect(200);
    expect(disallowed.headers['access-control-allow-origin']).toBeUndefined();
    expect(disallowed.headers['access-control-allow-origin']).not.toBe(
      DISALLOWED_ORIGIN,
    );

    const disallowedPreflight = await server
      .options('/')
      .set('Origin', DISALLOWED_ORIGIN)
      .set('Access-Control-Request-Method', 'POST');
    expect(
      disallowedPreflight.headers['access-control-allow-origin'],
    ).toBeUndefined();
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaModule } from '../src/common/prisma/prisma.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

const MIGRATION_PATH = join(
  __dirname,
  '../prisma/migrations/20261216160000_conditional_revoke_append_only_privileges/migration.sql',
);
const MIGRATION_SQL = readFileSync(MIGRATION_PATH, 'utf8');
const APPEND_ONLY_TABLES = ['Posting', 'BusinessEvent'] as const;

describe('Conditional append-only REVOKE migration (D1)', () => {
  let testingModule: TestingModule;
  let prisma: PrismaService;

  const getTestDbUrl = () =>
    process.env.DATABASE_URL ||
    process.env.TEST_DATABASE_URL ||
    'postgresql://hirushikanth@127.0.0.1:5432/tally_test';

  beforeAll(async () => {
    process.env.DATABASE_URL = getTestDbUrl();

    testingModule = await Test.createTestingModule({
      imports: [PrismaModule],
    }).compile();

    prisma = testingModule.get<PrismaService>(PrismaService);
  });

  afterAll(async () => {
    await dropAppRuntimeRoleIfExists();
    if (testingModule) {
      await testingModule.close();
    }
  });

  async function roleExists(): Promise<boolean> {
    const rows = await prisma.$queryRawUnsafe<{ present: boolean }[]>(
      `SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') AS present`,
    );
    return rows[0]?.present === true;
  }

  async function dropAppRuntimeRoleIfExists(): Promise<void> {
    if (!(await roleExists())) {
      return;
    }
    await prisma.$executeRawUnsafe(
      `REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM app_runtime;`,
    );
    await prisma.$executeRawUnsafe(
      `REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM app_runtime;`,
    );
    await prisma.$executeRawUnsafe(
      `REVOKE ALL PRIVILEGES ON SCHEMA public FROM app_runtime;`,
    );
    await prisma.$executeRawUnsafe(`DROP ROLE app_runtime;`);
  }

  async function hasTablePrivilege(
    table: (typeof APPEND_ONLY_TABLES)[number],
    privilege: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE',
  ): Promise<boolean> {
    const rows = await prisma.$queryRawUnsafe<{ allowed: boolean }[]>(
      `SELECT has_table_privilege('app_runtime', '"${table}"', '${privilege}') AS allowed`,
    );
    return rows[0]?.allowed === true;
  }

  it('no-ops cleanly when app_runtime role is absent', async () => {
    await dropAppRuntimeRoleIfExists();
    expect(await roleExists()).toBe(false);

    await expect(
      prisma.$executeRawUnsafe(MIGRATION_SQL),
    ).resolves.toBeDefined();

    expect(await roleExists()).toBe(false);
  });

  it('revokes UPDATE/DELETE on Posting and BusinessEvent when app_runtime exists', async () => {
    await dropAppRuntimeRoleIfExists();
    await prisma.$executeRawUnsafe(`CREATE ROLE app_runtime;`);

    try {
      await prisma.$executeRawUnsafe(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Posting", "BusinessEvent" TO app_runtime;`,
      );

      for (const table of APPEND_ONLY_TABLES) {
        expect(await hasTablePrivilege(table, 'SELECT')).toBe(true);
        expect(await hasTablePrivilege(table, 'INSERT')).toBe(true);
        expect(await hasTablePrivilege(table, 'UPDATE')).toBe(true);
        expect(await hasTablePrivilege(table, 'DELETE')).toBe(true);
      }

      await prisma.$executeRawUnsafe(MIGRATION_SQL);

      for (const table of APPEND_ONLY_TABLES) {
        expect(await hasTablePrivilege(table, 'SELECT')).toBe(true);
        expect(await hasTablePrivilege(table, 'INSERT')).toBe(true);
        expect(await hasTablePrivilege(table, 'UPDATE')).toBe(false);
        expect(await hasTablePrivilege(table, 'DELETE')).toBe(false);
      }

      // Idempotent: a second run stays successful and leaves privileges revoked.
      await prisma.$executeRawUnsafe(MIGRATION_SQL);
      for (const table of APPEND_ONLY_TABLES) {
        expect(await hasTablePrivilege(table, 'UPDATE')).toBe(false);
        expect(await hasTablePrivilege(table, 'DELETE')).toBe(false);
      }
    } finally {
      await dropAppRuntimeRoleIfExists();
    }
  });
});

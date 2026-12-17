import { randomUUID } from 'crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { BusinessEventType, Prisma } from '@prisma/client';
import { PrismaModule } from '../src/common/prisma/prisma.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

type RawEventInput = {
  id?: string;
  tripId: string;
  type: BusinessEventType;
  amount: number;
  refundOfId?: string | null;
  postings: { memberId: string; amount: number }[];
};

const RESTRICTED_ROLE = 'tally_restricted_runtime';
const APPEND_ONLY_TABLES = ['Posting', 'BusinessEvent'] as const;

describe('Restricted runtime role refund writes (D1 + D5)', () => {
  let testingModule: TestingModule;
  let prisma: PrismaService;

  let testUserId: string;
  let tripId: string;
  let member1Id: string;
  let member2Id: string;

  const getTestDbUrl = () =>
    process.env.DATABASE_URL ||
    process.env.TEST_DATABASE_URL ||
    'postgresql://hirushikanth@127.0.0.1:5432/tally_test';

  const dropRestrictedRoleIfExists = async (): Promise<void> => {
    const rows = await prisma.$queryRawUnsafe<{ present: boolean }[]>(
      `SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${RESTRICTED_ROLE}') AS present`,
    );
    if (rows[0]?.present !== true) {
      return;
    }
    await prisma.$executeRawUnsafe(
      `REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM ${RESTRICTED_ROLE};`,
    );
    await prisma.$executeRawUnsafe(
      `REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM ${RESTRICTED_ROLE};`,
    );
    await prisma.$executeRawUnsafe(
      `REVOKE ALL PRIVILEGES ON SCHEMA public FROM ${RESTRICTED_ROLE};`,
    );
    await prisma.$executeRawUnsafe(`DROP ROLE ${RESTRICTED_ROLE};`);
  };

  const createRestrictedRole = async (): Promise<void> => {
    await dropRestrictedRoleIfExists();
    await prisma.$executeRawUnsafe(`CREATE ROLE ${RESTRICTED_ROLE};`);
    await prisma.$executeRawUnsafe(
      `GRANT USAGE ON SCHEMA public TO ${RESTRICTED_ROLE};`,
    );
    // Mirrors the production app_runtime posture: SELECT + INSERT only.
    // UPDATE/DELETE on the append-only ledger tables are intentionally absent.
    await prisma.$executeRawUnsafe(
      `GRANT SELECT, INSERT ON TABLE "BusinessEvent", "Posting", "Member" TO ${RESTRICTED_ROLE};`,
    );
  };

  const hasTablePrivilege = async (
    table: (typeof APPEND_ONLY_TABLES)[number],
    privilege: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE',
  ): Promise<boolean> => {
    const rows = await prisma.$queryRawUnsafe<{ allowed: boolean }[]>(
      `SELECT has_table_privilege('${RESTRICTED_ROLE}', '"${table}"', '${privilege}') AS allowed`,
    );
    return rows[0]?.allowed === true;
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = getTestDbUrl();

    testingModule = await Test.createTestingModule({
      imports: [PrismaModule],
    }).compile();

    prisma = testingModule.get<PrismaService>(PrismaService);
    await createRestrictedRole();
  });

  afterAll(async () => {
    if (prisma) {
      await dropRestrictedRoleIfExists();
    }
    if (testingModule) {
      await testingModule.close();
    }
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "Posting", "Attachment", "BusinessEvent", "Member", "Trip", "User" CASCADE;`,
    );

    const stamp = Date.now();
    const user1 = await prisma.user.create({
      data: {
        name: 'Restricted Role User 1',
        email: `restricted-user-1-${stamp}@example.com`,
        passwordHash: 'hash',
      },
    });
    const user2 = await prisma.user.create({
      data: {
        name: 'Restricted Role User 2',
        email: `restricted-user-2-${stamp}@example.com`,
        passwordHash: 'hash',
      },
    });
    testUserId = user1.id;

    const trip = await prisma.trip.create({
      data: { name: 'Restricted Role Trip', createdById: user1.id },
    });
    tripId = trip.id;

    member1Id = (
      await prisma.member.create({
        data: { tripId, userId: user1.id },
      })
    ).id;
    member2Id = (
      await prisma.member.create({
        data: { tripId, userId: user2.id },
      })
    ).id;
  });

  const balancedPostings = (amount: number) => [
    { memberId: member1Id, amount },
    { memberId: member2Id, amount: -amount },
  ];

  const rawInsertEventWithPostings = async (
    tx: Prisma.TransactionClient,
    input: RawEventInput,
  ): Promise<string> => {
    const id = input.id ?? randomUUID();
    await tx.$executeRawUnsafe(
      `INSERT INTO "BusinessEvent" ("id", "tripId", "type", "amount", "createdById", "refundOfId")
       VALUES ($1, $2, $3::"BusinessEventType", $4, $5, $6)`,
      id,
      input.tripId,
      input.type,
      input.amount,
      testUserId,
      input.refundOfId ?? null,
    );

    for (const posting of input.postings) {
      await tx.$executeRawUnsafe(
        `INSERT INTO "Posting" ("id", "businessEventId", "memberId", "amount")
         VALUES ($1, $2, $3, $4)`,
        randomUUID(),
        id,
        posting.memberId,
        posting.amount,
      );
    }

    return id;
  };

  const seedSourceEventAsOwner = async (
    type: BusinessEventType,
    amount: number,
  ): Promise<string> => {
    const id = randomUUID();
    await prisma.$transaction(async (tx) => {
      await rawInsertEventWithPostings(tx, {
        id,
        tripId,
        type,
        amount,
        postings: balancedPostings(amount),
      });
    });
    return id;
  };

  const insertAsRestrictedRole = (
    input: RawEventInput,
    holdOpenMs = 0,
  ): Promise<string> =>
    prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE ${RESTRICTED_ROLE};`);
        const id = await rawInsertEventWithPostings(tx, input);
        if (holdOpenMs > 0) {
          await tx.$queryRawUnsafe(
            `SELECT now() FROM pg_sleep(${holdOpenMs / 1000})`,
          );
        }
        return id;
      },
      { timeout: 10000 },
    );

  it('lets the restricted role insert a REFUND event through the trigger', async () => {
    for (const table of APPEND_ONLY_TABLES) {
      expect(await hasTablePrivilege(table, 'SELECT')).toBe(true);
      expect(await hasTablePrivilege(table, 'INSERT')).toBe(true);
      expect(await hasTablePrivilege(table, 'UPDATE')).toBe(false);
      expect(await hasTablePrivilege(table, 'DELETE')).toBe(false);
    }

    const sourceId = await seedSourceEventAsOwner(
      BusinessEventType.SHARED_EXPENSE,
      1000,
    );

    const refundId = await insertAsRestrictedRole({
      tripId,
      type: BusinessEventType.REFUND,
      amount: 400,
      refundOfId: sourceId,
      postings: balancedPostings(400),
    });

    const refund = await prisma.businessEvent.findUnique({
      where: { id: refundId },
    });
    expect(refund).not.toBeNull();
    expect(refund?.type).toBe(BusinessEventType.REFUND);
    expect(refund?.amount).toBe(400);
    expect(refund?.refundOfId).toBe(sourceId);
  });

  it('serializes concurrent restricted-role refunds so the cumulative cap cannot be raced', async () => {
    const sourceId = await seedSourceEventAsOwner(
      BusinessEventType.SHARED_EXPENSE,
      1000,
    );

    const attemptRefund = (amount: number, holdOpenMs: number) =>
      insertAsRestrictedRole(
        {
          tripId,
          type: BusinessEventType.REFUND,
          amount,
          refundOfId: sourceId,
          postings: balancedPostings(amount),
        },
        holdOpenMs,
      );

    const results = await Promise.allSettled([
      attemptRefund(600, 300),
      attemptRefund(600, 0),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(String(rejected[0].reason?.message ?? rejected[0].reason)).toMatch(
      /cumulative refunds .* exceed its amount/i,
    );

    const refunds = await prisma.businessEvent.findMany({
      where: {
        type: BusinessEventType.REFUND,
        refundOfId: sourceId,
      },
    });
    expect(refunds).toHaveLength(1);
    expect(refunds[0].amount).toBe(600);
  });

  it.each([
    ['UPDATE', 'BusinessEvent'],
    ['DELETE', 'BusinessEvent'],
    ['UPDATE', 'Posting'],
    ['DELETE', 'Posting'],
  ] as const)(
    'rejects direct %s on %s as the restricted role with a permission error',
    async (operation, table) => {
      const sourceId = await seedSourceEventAsOwner(
        BusinessEventType.SHARED_EXPENSE,
        1000,
      );
      expect(sourceId).toBeDefined();

      const statement =
        operation === 'UPDATE'
          ? `UPDATE "${table}" SET "amount" = "amount"`
          : `DELETE FROM "${table}"`;

      await expect(
        prisma.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL ROLE ${RESTRICTED_ROLE};`);
          await tx.$executeRawUnsafe(statement);
        }),
      ).rejects.toThrow(/permission denied for table/i);
    },
  );

  it('lets the restricted role insert a non-refund event', async () => {
    const eventId = await insertAsRestrictedRole({
      tripId,
      type: BusinessEventType.SHARED_EXPENSE,
      amount: 500,
      postings: balancedPostings(500),
    });

    const event = await prisma.businessEvent.findUnique({
      where: { id: eventId },
    });
    expect(event).not.toBeNull();
    expect(event?.type).toBe(BusinessEventType.SHARED_EXPENSE);
    expect(event?.amount).toBe(500);
    expect(event?.refundOfId).toBeNull();
  });
});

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

describe('Refund integrity and same-trip postings (raw SQL integration)', () => {
  let testingModule: TestingModule;
  let prisma: PrismaService;

  let testUserId: string;
  let trip1Id: string;
  let trip2Id: string;
  let trip1Member1Id: string;
  let trip1Member2Id: string;
  let trip2Member1Id: string;
  let trip2Member2Id: string;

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
    if (testingModule) {
      await testingModule.close();
    }
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "Posting", "Attachment", "BusinessEvent", "BalanceSnapshot", "Member", "Trip", "User" CASCADE;`,
    );

    const stamp = Date.now();
    const user1 = await prisma.user.create({
      data: {
        name: 'User 1',
        email: `refund-user-1-${stamp}@example.com`,
        passwordHash: 'hash',
      },
    });
    const user2 = await prisma.user.create({
      data: {
        name: 'User 2',
        email: `refund-user-2-${stamp}@example.com`,
        passwordHash: 'hash',
      },
    });
    const user3 = await prisma.user.create({
      data: {
        name: 'User 3',
        email: `refund-user-3-${stamp}@example.com`,
        passwordHash: 'hash',
      },
    });
    const user4 = await prisma.user.create({
      data: {
        name: 'User 4',
        email: `refund-user-4-${stamp}@example.com`,
        passwordHash: 'hash',
      },
    });
    testUserId = user1.id;

    const trip1 = await prisma.trip.create({
      data: { name: 'Trip 1', createdById: user1.id },
    });
    const trip2 = await prisma.trip.create({
      data: { name: 'Trip 2', createdById: user1.id },
    });
    trip1Id = trip1.id;
    trip2Id = trip2.id;

    trip1Member1Id = (
      await prisma.member.create({
        data: { tripId: trip1Id, userId: user1.id },
      })
    ).id;
    trip1Member2Id = (
      await prisma.member.create({
        data: { tripId: trip1Id, userId: user2.id },
      })
    ).id;
    trip2Member1Id = (
      await prisma.member.create({
        data: { tripId: trip2Id, userId: user3.id },
      })
    ).id;
    trip2Member2Id = (
      await prisma.member.create({
        data: { tripId: trip2Id, userId: user4.id },
      })
    ).id;
  });

  const membersForTrip = (tripId: string): [string, string] =>
    tripId === trip1Id
      ? [trip1Member1Id, trip1Member2Id]
      : [trip2Member1Id, trip2Member2Id];

  const balancedPostings = (tripId: string, amount: number) => {
    const [memberA, memberB] = membersForTrip(tripId);
    return [
      { memberId: memberA, amount },
      { memberId: memberB, amount: -amount },
    ];
  };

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

  const seedEventWithPostings = async (
    input: RawEventInput,
  ): Promise<string> => {
    const id = input.id ?? randomUUID();
    await prisma.$transaction(async (tx) => {
      await rawInsertEventWithPostings(tx, { ...input, id });
    });
    return id;
  };

  const seedSourceEvent = (
    type: BusinessEventType,
    amount: number,
    tripId = trip1Id,
  ) =>
    seedEventWithPostings({
      tripId,
      type,
      amount,
      postings: balancedPostings(tripId, amount),
    });

  const seedRefundEvent = (sourceId: string, amount: number) =>
    seedEventWithPostings({
      tripId: trip1Id,
      type: BusinessEventType.REFUND,
      amount,
      refundOfId: sourceId,
      postings: balancedPostings(trip1Id, amount),
    });

  describe('Posting.memberId same-trip guard', () => {
    it('rejects a raw Posting whose member belongs to another trip', async () => {
      await expect(
        prisma.$transaction(async (tx) => {
          await rawInsertEventWithPostings(tx, {
            tripId: trip1Id,
            type: BusinessEventType.SHARED_EXPENSE,
            amount: 1000,
            postings: [
              { memberId: trip1Member1Id, amount: 1000 },
              { memberId: trip2Member1Id, amount: -1000 },
            ],
          });
        }),
      ).rejects.toThrow(/Posting .* references member .* in trip/i);
    });

    it('rejects moving a member to another trip while they have postings', async () => {
      await seedSourceEvent(BusinessEventType.SHARED_EXPENSE, 1000);

      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE "Member" SET "tripId" = $1 WHERE "id" = $2`,
          trip2Id,
          trip1Member1Id,
        ),
      ).rejects.toThrow(/cannot move to trip/i);
    });
  });

  describe('Refund source guard', () => {
    it('rejects a raw refund whose source event belongs to another trip', async () => {
      const otherTripSourceId = await seedSourceEvent(
        BusinessEventType.SHARED_EXPENSE,
        1000,
        trip2Id,
      );

      await expect(
        prisma.$transaction(async (tx) => {
          await rawInsertEventWithPostings(tx, {
            tripId: trip1Id,
            type: BusinessEventType.REFUND,
            amount: 100,
            refundOfId: otherTripSourceId,
            postings: balancedPostings(trip1Id, 100),
          });
        }),
      ).rejects.toThrow(
        /refund .* belongs to trip .* but source BusinessEvent .* belongs to trip/i,
      );
    });

    it.each([
      BusinessEventType.REPAYMENT,
      BusinessEventType.SETTLEMENT,
      BusinessEventType.ADJUSTMENT,
    ])('rejects a raw refund whose source type is %s', async (type) => {
      const sourceId = await seedSourceEvent(type, 1000);

      await expect(
        prisma.$transaction(async (tx) => {
          await rawInsertEventWithPostings(tx, {
            tripId: trip1Id,
            type: BusinessEventType.REFUND,
            amount: 100,
            refundOfId: sourceId,
            postings: balancedPostings(trip1Id, 100),
          });
        }),
      ).rejects.toThrow(
        /refunds are only allowed for SHARED_EXPENSE or LOAN/i,
      );
    });

    it('rejects a raw refund whose source is itself a REFUND event', async () => {
      const sourceId = await seedSourceEvent(
        BusinessEventType.SHARED_EXPENSE,
        1000,
      );
      const refundId = await seedRefundEvent(sourceId, 500);

      await expect(seedRefundEvent(refundId, 100)).rejects.toThrow(
        /refunds are only allowed for SHARED_EXPENSE or LOAN/i,
      );
    });

    it('allows raw refunds of LOAN sources within the cap', async () => {
      const loanId = await seedSourceEvent(BusinessEventType.LOAN, 1000);
      await expect(seedRefundEvent(loanId, 1000)).resolves.toBeDefined();
    });
  });

  describe('Cumulative refund cap', () => {
    it('rejects raw SQL over-refunds and allows an exact full refund', async () => {
      const sourceId = await seedSourceEvent(
        BusinessEventType.SHARED_EXPENSE,
        1000,
      );

      await seedRefundEvent(sourceId, 600);

      await expect(seedRefundEvent(sourceId, 500)).rejects.toThrow(
        /cumulative refunds .* exceed its amount/i,
      );

      // 600 + 400 == 1000 is allowed.
      await seedRefundEvent(sourceId, 400);

      // No remaining room once fully refunded.
      await expect(seedRefundEvent(sourceId, 1)).rejects.toThrow(
        /cumulative refunds .* exceed its amount/i,
      );

      const total = await prisma.businessEvent.aggregate({
        where: {
          type: BusinessEventType.REFUND,
          refundOfId: sourceId,
        },
        _sum: { amount: true },
      });
      expect(total._sum.amount).toBe(1000);
    });

    it('serializes concurrent raw refunds so the cumulative cap cannot be raced', async () => {
      const sourceId = await seedSourceEvent(
        BusinessEventType.SHARED_EXPENSE,
        1000,
      );

      const attemptRefund = (amount: number, holdOpenMs: number) =>
        prisma.$transaction(
          async (tx) => {
            const id = randomUUID();
            await rawInsertEventWithPostings(tx, {
              id,
              tripId: trip1Id,
              type: BusinessEventType.REFUND,
              amount,
              refundOfId: sourceId,
              postings: balancedPostings(trip1Id, amount),
            });
            if (holdOpenMs > 0) {
              await tx.$queryRawUnsafe(
                `SELECT now() FROM pg_sleep(${holdOpenMs / 1000})`,
              );
            }
            return id;
          },
          { timeout: 10000 },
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
  });
});

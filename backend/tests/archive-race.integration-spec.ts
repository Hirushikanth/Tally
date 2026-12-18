import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException } from '@nestjs/common';
import { BusinessEventType, Prisma, PrismaClient } from '@prisma/client';
import { PrismaModule } from '../src/common/prisma/prisma.module';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { EventsRepository } from '../src/events/events.repository';
import {
  ARCHIVED_TRIP_READ_ONLY_MESSAGE,
  assertTripWritable,
} from '../src/trips/trip-writable';

/**
 * V111 hardening: archive-vs-write TOCTOU regression tests.
 *
 * 1. Repository level: pre-check passes while ACTIVE, archive lands before the
 *    write transaction, and saveEvent still rejects with 409 and persists
 *    nothing (in-transaction status re-check under FOR UPDATE).
 * 2. Database level: a transaction holding the trip row lock blocks an archive
 *    UPDATE from another connection until its lock_timeout fires, leaving the
 *    trip ACTIVE; once the lock is released the archive succeeds.
 */
describe('Archive-vs-write race hardening (repository + DB lock)', () => {
  let testingModule: TestingModule;
  let prisma: PrismaService;
  let eventsRepository: EventsRepository;
  let secondClient: PrismaClient;

  const getTestDbUrl = () =>
    process.env.DATABASE_URL ||
    process.env.TEST_DATABASE_URL ||
    'postgresql://hirushikanth@127.0.0.1:5432/tally_test';

  let ownerId: string;
  let otherUserId: string;
  let tripId: string;
  let ownerMemberId: string;
  let otherMemberId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = getTestDbUrl();

    testingModule = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [EventsRepository],
    }).compile();

    prisma = testingModule.get<PrismaService>(PrismaService);
    eventsRepository = testingModule.get<EventsRepository>(EventsRepository);
    secondClient = new PrismaClient({
      datasources: { db: { url: getTestDbUrl() } },
    });
  });

  afterAll(async () => {
    if (secondClient) {
      await secondClient.$disconnect();
    }
    if (testingModule) {
      await testingModule.close();
    }
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "Posting", "Attachment", "BusinessEvent", "Member", "Trip", "User" CASCADE;`,
    );

    const owner = await prisma.user.create({
      data: {
        name: 'Race Owner',
        email: `race-owner-${Date.now()}@example.com`,
        passwordHash: 'testhash',
      },
    });
    ownerId = owner.id;

    const otherUser = await prisma.user.create({
      data: {
        name: 'Race Member',
        email: `race-member-${Date.now()}@example.com`,
        passwordHash: 'testhash',
      },
    });
    otherUserId = otherUser.id;

    const trip = await prisma.trip.create({
      data: {
        name: 'Race Trip',
        createdById: ownerId,
        status: 'ACTIVE',
      },
    });
    tripId = trip.id;

    const ownerMember = await prisma.member.create({
      data: { tripId, userId: ownerId, role: 'OWNER' },
    });
    ownerMemberId = ownerMember.id;

    const otherMember = await prisma.member.create({
      data: { tripId, userId: otherUserId, role: 'MEMBER' },
    });
    otherMemberId = otherMember.id;
  });

  it('rejects a write when the pre-check passes on ACTIVE but the trip is archived before the transaction', async () => {
    // Step 1: pre-transaction guard sees ACTIVE and passes.
    await expect(assertTripWritable(prisma, tripId)).resolves.toBeUndefined();

    // Step 2: archive lands durably after the pre-check, before saveEvent.
    const archived = await prisma.trip.update({
      where: { id: tripId },
      data: { status: 'ARCHIVED' },
    });
    expect(archived.status).toBe('ARCHIVED');

    // Step 3: the repository's in-transaction lock + status re-check rejects.
    let caught: unknown;
    try {
      await eventsRepository.saveEvent({
        tripId,
        type: BusinessEventType.SHARED_EXPENSE,
        metadata: { amount: 1000, createdById: ownerId },
        postings: [
          { memberId: ownerMemberId, amount: 1000 },
          { memberId: otherMemberId, amount: -1000 },
        ],
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConflictException);
    expect((caught as Error).message).toBe(ARCHIVED_TRIP_READ_ONLY_MESSAGE);

    // Nothing was persisted.
    expect(await prisma.businessEvent.count()).toBe(0);
    expect(await prisma.posting.count()).toBe(0);
    const tripAfter = await prisma.trip.findUniqueOrThrow({
      where: { id: tripId },
    });
    expect(tripAfter.status).toBe('ARCHIVED');
  });

  it(
    'blocks an archive UPDATE while a write transaction holds the trip row lock until lock_timeout',
    async () => {
      let lockAcquired!: () => void;
      const acquired = new Promise<void>((resolve) => {
        lockAcquired = resolve;
      });
      let releaseLock!: () => void;
      const release = new Promise<void>((resolve) => {
        releaseLock = resolve;
      });

      // First transaction mirrors saveEvent's FOR UPDATE status check and
      // holds the row lock open until we release it.
      const holder = prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ status: string | null }[]>(
          Prisma.sql`SELECT status FROM "Trip" WHERE id = ${tripId} FOR UPDATE`,
        );
        expect(rows).toHaveLength(1);
        expect(rows[0]?.status).toBe('ACTIVE');
        lockAcquired();
        await release;
        return rows[0]?.status;
      });

      await acquired;

      let archiveError: unknown;
      try {
        // Second connection attempts the archive UPDATE with a short local
        // lock timeout while the first transaction still holds the row lock.
        await secondClient.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '600ms'`);
          await tx.trip.update({
            where: { id: tripId },
            data: { status: 'ARCHIVED' },
          });
        });
      } catch (error) {
        archiveError = error;
      } finally {
        releaseLock();
        await holder;
      }

      expect(archiveError).toBeInstanceOf(Error);
      const error = archiveError as Error & {
        code?: string;
        meta?: unknown;
      };
      expect(
        `${error.message} ${error.code ?? ''} ${JSON.stringify(error.meta ?? {})}`,
      ).toMatch(/lock timeout|lock_not_available|55P03/i);

      // The timed-out archive transaction rolled back: the trip is still ACTIVE.
      const afterFailure = await prisma.trip.findUniqueOrThrow({
        where: { id: tripId },
      });
      expect(afterFailure.status).toBe('ACTIVE');

      // Once the lock is released, a plain archive UPDATE succeeds.
      const archived = await prisma.trip.update({
        where: { id: tripId },
        data: { status: 'ARCHIVED' },
      });
      expect(archived.status).toBe('ARCHIVED');
    },
    15000,
  );
});

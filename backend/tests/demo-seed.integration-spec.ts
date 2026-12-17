import { Test, TestingModule } from '@nestjs/testing';
import { BusinessEventType, MemberRole, TripStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaModule } from '../src/common/prisma/prisma.module';
import { PrismaService } from '../src/common/prisma/prisma.service';
import {
  DEFAULT_DEMO_EMAIL,
  DEFAULT_DEMO_PASSWORD,
  DEMO_SECURITY_QUESTIONS,
  DEMO_STAND_IN_MEMBERS,
  DEMO_TRIP_NAME_PREFIX,
  normalizeDemoAnswer,
  seedDemo,
} from '../src/demo-seed/seed-demo';
import { SettlementSuggestionService } from '../src/settlements/settlement-suggestion.service';
import { summarizeSpending } from '../src/trips/trip-summary';

describe('Demo seed integration (WP2 / L-3)', () => {
  let testingModule: TestingModule;
  let prisma: PrismaService;
  const settlementService = new SettlementSuggestionService();
  const standInEmail = (key: string) =>
    DEMO_STAND_IN_MEMBERS.find((member) => member.key === key)!.email;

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
      `TRUNCATE TABLE "Posting", "Attachment", "BusinessEvent", "Member", "Trip", "User", "RefreshToken", "SecurityQuestion", "PasswordResetToken" CASCADE;`,
    );
  });

  async function assertTripInvariants(tripId: string) {
    const events = await prisma.businessEvent.findMany({
      where: { tripId },
      include: { postings: { include: { member: true } } },
    });

    expect(events.length).toBeGreaterThan(0);
    for (const event of events) {
      expect(event.postings.length).toBeGreaterThanOrEqual(1);
      const sum = event.postings.reduce((total, p) => total + p.amount, 0);
      expect(sum).toBe(0);
      for (const posting of event.postings) {
        expect(posting.member.tripId).toBe(tripId);
      }
    }

    const allPostings = await prisma.posting.findMany({
      where: { member: { tripId } },
    });
    expect(allPostings.reduce((total, p) => total + p.amount, 0)).toBe(0);

    const refunds = events.filter(
      (event) => event.type === BusinessEventType.REFUND,
    );
    for (const refund of refunds) {
      expect(refund.refundOfId).not.toBeNull();
      const source = events.find((event) => event.id === refund.refundOfId);
      expect(source).toBeDefined();
      const cumulative = refunds
        .filter((r) => r.refundOfId === refund.refundOfId)
        .reduce((total, r) => total + r.amount, 0);
      expect(cumulative).toBeLessThanOrEqual(source!.amount);
    }

    return events;
  }

  it('seeds the demo account and one richly populated archived trip with expected balances', async () => {
    const report = await seedDemo(prisma, {
      now: new Date('2026-12-17T10:00:00Z'),
    });

    expect(report.action).toBe('seeded');
    expect(report.email).toBe(DEFAULT_DEMO_EMAIL);
    expect(report.tripName).toBe(DEMO_TRIP_NAME_PREFIX);
    expect(report.tripStatus).toBe(TripStatus.ARCHIVED);
    expect(report.currency).toBe('LKR');
    expect(report.memberCount).toBe(5);
    expect(report.eventCount).toBe(9);

    // Demo user has a bcrypt password hash and recoverable security questions.
    const demoUser = await prisma.user.findUniqueOrThrow({
      where: { email: DEFAULT_DEMO_EMAIL },
      include: { securityQuestions: true },
    });
    expect(demoUser.passwordHash).not.toBe(DEFAULT_DEMO_PASSWORD);
    expect(
      await bcrypt.compare(DEFAULT_DEMO_PASSWORD, demoUser.passwordHash),
    ).toBe(true);
    expect(demoUser.securityQuestions).toHaveLength(2);
    for (const expected of DEMO_SECURITY_QUESTIONS) {
      const stored = demoUser.securityQuestions.find(
        (question) => question.question === expected.question,
      );
      expect(stored).toBeDefined();
      expect(
        await bcrypt.compare(
          normalizeDemoAnswer(expected.answer),
          stored!.answerHash,
        ),
      ).toBe(true);
    }

    // Stand-in members have unpublished random passwords (not the demo default).
    const standIns = await prisma.user.findMany({
      where: { email: { endsWith: '@demo.tally.app' } },
    });
    expect(standIns).toHaveLength(4);
    for (const standIn of standIns) {
      expect(
        await bcrypt.compare(DEFAULT_DEMO_PASSWORD, standIn.passwordHash),
      ).toBe(false);
    }

    // Mixed roles, demo user is OWNER.
    const members = await prisma.member.findMany({
      where: { tripId: report.tripId },
      include: { user: true },
    });
    const rolesByEmail = new Map(
      members.map((member) => [member.user.email, member.role]),
    );
    expect(rolesByEmail.get(DEFAULT_DEMO_EMAIL)).toBe(MemberRole.OWNER);
    expect([...rolesByEmail.values()].sort()).toEqual(
      ['ADMIN', 'MEMBER', 'MEMBER', 'OWNER', 'VIEWER'].sort(),
    );

    // Trip is ARCHIVED (read-only for everyone, including the demo user).
    const trip = await prisma.trip.findUniqueOrThrow({
      where: { id: report.tripId },
    });
    expect(trip.status).toBe(TripStatus.ARCHIVED);

    // All six event types are present.
    const events = await assertTripInvariants(report.tripId);
    const types = new Set(events.map((event) => event.type));
    expect(types).toEqual(
      new Set([
        BusinessEventType.SHARED_EXPENSE,
        BusinessEventType.LOAN,
        BusinessEventType.REPAYMENT,
        BusinessEventType.REFUND,
        BusinessEventType.SETTLEMENT,
        BusinessEventType.ADJUSTMENT,
      ]),
    );

    // Multi-payer EQUAL + PERCENTAGE expense + >=4 categories.
    const sharedExpenses = events.filter(
      (event) => event.type === BusinessEventType.SHARED_EXPENSE,
    );
    expect(sharedExpenses).toHaveLength(4);
    const categories = new Set(
      sharedExpenses.map((event) => event.category).filter(Boolean),
    );
    expect(categories.size).toBeGreaterThanOrEqual(4);
    const summary = summarizeSpending(events);
    expect(summary.categories.length).toBeGreaterThanOrEqual(4);

    // Refund is partial and within the D5 cap (450,000 <= 1,800,000).
    const refund = events.find(
      (event) => event.type === BusinessEventType.REFUND,
    );
    const source = events.find((event) => event.id === refund!.refundOfId);
    expect(source).toBeDefined();
    expect(refund!.amount).toBe(450_000);
    expect(refund!.amount).toBeLessThanOrEqual(source!.amount);

    // Expected balances: 3 non-zero members, both owes and is owed present.
    const balancesByEmail = new Map(
      report.balances.map((balance) => [balance.email, balance.balance]),
    );
    expect(balancesByEmail.size).toBe(5);
    expect(balancesByEmail.get(DEFAULT_DEMO_EMAIL)).toBe(-1_720_000);
    expect(balancesByEmail.get(standInEmail('nimal'))).toBe(480_000);
    expect(balancesByEmail.get(standInEmail('kasun'))).toBe(0);
    expect(balancesByEmail.get(standInEmail('amaya'))).toBe(1_240_000);
    expect(balancesByEmail.get(standInEmail('tharindu'))).toBe(0);

    const nonZero = report.balances.filter((balance) => balance.balance !== 0);
    expect(nonZero).toHaveLength(3);
    expect(nonZero.some((balance) => balance.balance < 0)).toBe(true);
    expect(nonZero.some((balance) => balance.balance > 0)).toBe(true);
    expect(
      report.balances.reduce((total, balance) => total + balance.balance, 0),
    ).toBe(0);

    // A settle-up suggestion exists and settles the full non-zero amount.
    const suggestions = settlementService.computeSuggestedSettlements(
      members.map((member) => ({
        memberId: member.id,
        userId: member.user.id,
        userName: member.user.name,
        userEmail: member.user.email,
        role: member.role,
        balance: balancesByEmail.get(member.user.email) ?? 0,
      })),
    );
    expect(suggestions.length).toBe(2);
    expect(
      suggestions.reduce((total, suggestion) => total + suggestion.amount, 0),
    ).toBe(1_720_000);
  });

  it('is a clean no-op on re-run (no new rows)', async () => {
    const first = await seedDemo(prisma);
    expect(first.action).toBe('seeded');

    const counts = async () => ({
      users: await prisma.user.count(),
      trips: await prisma.trip.count(),
      members: await prisma.member.count(),
      events: await prisma.businessEvent.count(),
      postings: await prisma.posting.count(),
      questions: await prisma.securityQuestion.count(),
    });
    const before = await counts();

    const second = await seedDemo(prisma);
    expect(second.action).toBe('noop');
    expect(second.tripId).toBe(first.tripId);
    expect(second.tripName).toBe(first.tripName);
    expect(second.tripStatus).toBe(TripStatus.ARCHIVED);
    expect(second.eventCount).toBe(first.eventCount);
    expect(second.balances).toEqual(first.balances);

    expect(await counts()).toEqual(before);
  });

  it('--recreate adds a second archived trip without touching the first', async () => {
    const first = await seedDemo(prisma);
    const firstEventsBefore = await prisma.businessEvent.findMany({
      where: { tripId: first.tripId },
      include: { postings: true },
      orderBy: { id: 'asc' },
    });

    const second = await seedDemo(prisma, {
      recreate: true,
      now: new Date('2026-12-17T10:00:00Z'),
    });

    expect(second.action).toBe('seeded');
    expect(second.tripId).not.toBe(first.tripId);
    expect(second.tripName).toBe(`${DEMO_TRIP_NAME_PREFIX} (Dec 2026)`);
    expect(second.tripStatus).toBe(TripStatus.ARCHIVED);
    expect(second.eventCount).toBe(9);
    expect(second.balances.map((b) => [b.email, b.balance])).toEqual(
      first.balances.map((b) => [b.email, b.balance]),
    );

    // The original trip and its journal rows are byte-for-byte untouched.
    const firstEventsAfter = await prisma.businessEvent.findMany({
      where: { tripId: first.tripId },
      include: { postings: true },
      orderBy: { id: 'asc' },
    });
    expect(firstEventsAfter).toEqual(firstEventsBefore);
    const firstTrip = await prisma.trip.findUniqueOrThrow({
      where: { id: first.tripId },
    });
    expect(firstTrip.status).toBe(TripStatus.ARCHIVED);
    expect(firstTrip.name).toBe(first.tripName);

    // Both trips are archived, demo user owns both, stand-in users were reused.
    const trips = await prisma.trip.findMany({
      orderBy: { createdAt: 'asc' },
    });
    expect(trips.map((trip) => trip.status)).toEqual([
      TripStatus.ARCHIVED,
      TripStatus.ARCHIVED,
    ]);
    const demoUser = await prisma.user.findUniqueOrThrow({
      where: { email: DEFAULT_DEMO_EMAIL },
    });
    const ownedMemberships = await prisma.member.findMany({
      where: { userId: demoUser.id, role: MemberRole.OWNER },
    });
    expect(ownedMemberships).toHaveLength(2);
    expect(await prisma.user.count()).toBe(5);

    await assertTripInvariants(second.tripId);
    await assertTripInvariants(first.tripId);

    // A subsequent plain run still no-ops (an archived demo trip exists).
    const third = await seedDemo(prisma);
    expect(third.action).toBe('noop');
    expect(await prisma.trip.count()).toBe(2);
  });
});

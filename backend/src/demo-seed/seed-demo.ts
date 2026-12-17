import { randomBytes } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import {
  BusinessEventType,
  MemberRole,
  Prisma,
  PrismaClient,
  TripStatus,
} from '@prisma/client';
import {
  computeAdjustmentPostings,
  computeCashMovementPostings,
  computeLoanPostings,
  computeRefundPostings,
  computeSharedExpensePostings,
  validateZeroSum,
} from '../posting-engine/posting-engine';
import type { PostingDraft } from '../posting-engine/posting-engine.types';

/**
 * Public demo account defaults (decision L-3).
 *
 * These are intentionally public credentials for a read-only, non-production
 * demo account. They are documented in docs/operations/DEMO.md and the README
 * as the product's public demo credential — not secrets.
 */
export const DEFAULT_DEMO_EMAIL = 'demo@tally.app';
export const DEFAULT_DEMO_PASSWORD = 'DemoOnly2026';
export const DEMO_TRIP_NAME_PREFIX = 'Kandy Weekend — demo';

/** Public recovery questions/answers for the demo account (documented in DEMO.md). */
export const DEMO_SECURITY_QUESTIONS = [
  {
    question: 'Which city is the demo trip named after?',
    answer: 'Kandy',
  },
  {
    question: 'What is this public account for?',
    answer: 'Demo',
  },
] as const;

export interface DemoStandInMember {
  key: 'nimal' | 'kasun' | 'amaya' | 'tharindu';
  name: string;
  email: string;
  role: MemberRole;
}

/** Unpublished stand-in members — random, never-logged passwords. */
export const DEMO_STAND_IN_MEMBERS: readonly DemoStandInMember[] = [
  {
    key: 'nimal',
    name: 'Nimal Perera',
    email: 'demo.nimal@demo.tally.app',
    role: MemberRole.ADMIN,
  },
  {
    key: 'kasun',
    name: 'Kasun Silva',
    email: 'demo.kasun@demo.tally.app',
    role: MemberRole.MEMBER,
  },
  {
    key: 'amaya',
    name: 'Amaya Fernando',
    email: 'demo.amaya@demo.tally.app',
    role: MemberRole.MEMBER,
  },
  {
    key: 'tharindu',
    name: 'Tharindu Jayasinghe',
    email: 'demo.tharindu@demo.tally.app',
    role: MemberRole.VIEWER,
  },
];

export interface SeedDemoOptions {
  email?: string;
  password?: string;
  /** Seed a new dated demo trip, leaving earlier demo trips untouched. */
  recreate?: boolean;
  /** Injectable clock for deterministic dated trip names in tests. */
  now?: Date;
}

export interface SeedDemoBalance {
  memberId: string;
  name: string;
  email: string;
  role: MemberRole;
  balance: number;
}

export interface SeedDemoReport {
  action: 'seeded' | 'noop';
  email: string;
  tripId: string;
  tripName: string;
  tripStatus: TripStatus;
  currency: string;
  eventCount: number;
  memberCount: number;
  balances: SeedDemoBalance[];
  message: string;
}

// Mirrors AuthService.register (bcrypt rounds and normalization). Kept local so
// this module imports only the pure posting engine, Prisma, and bcrypt — no
// Nest services.
const BCRYPT_ROUNDS = 12;

export function normalizeDemoEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeDemoAnswer(answer: string): string {
  return answer.trim().toLowerCase();
}

interface SaveDemoEventParams {
  tripId: string;
  type: BusinessEventType;
  metadata: {
    amount: number;
    createdById: string;
    notes?: string;
    category?: string;
    refundOfId?: string;
  };
  details: Prisma.InputJsonValue;
  postings: PostingDraft[];
}

/**
 * Persists a BusinessEvent and its Postings atomically, mirroring
 * EventsRepository.saveEvent: validateZeroSum pre-guard, event create,
 * postings createMany, then read back with postings in the same transaction.
 */
async function saveEvent(
  tx: Prisma.TransactionClient,
  params: SaveDemoEventParams,
) {
  const { tripId, type, metadata, details, postings } = params;

  validateZeroSum(postings);

  const event = await tx.businessEvent.create({
    data: {
      tripId,
      type,
      amount: metadata.amount,
      createdById: metadata.createdById,
      notes: metadata.notes,
      category: metadata.category,
      refundOfId: metadata.refundOfId,
      metadata: details,
    },
  });

  await tx.posting.createMany({
    data: postings.map((posting) => ({
      businessEventId: event.id,
      memberId: posting.memberId,
      amount: posting.amount,
    })),
  });

  return tx.businessEvent.findUniqueOrThrow({
    where: { id: event.id },
    include: { postings: true },
  });
}

function formatDatedTripName(now: Date): string {
  const month = now.toLocaleString('en-US', {
    month: 'short',
    timeZone: 'UTC',
  });
  const year = now.getUTCFullYear();
  return `${DEMO_TRIP_NAME_PREFIX} (${month} ${year})`;
}

async function buildTripReport(
  db: PrismaClient | Prisma.TransactionClient,
  tripId: string,
  email: string,
): Promise<SeedDemoReport> {
  const trip = await db.trip.findUniqueOrThrow({ where: { id: tripId } });
  const [eventCount, members, postingSums] = await Promise.all([
    db.businessEvent.count({ where: { tripId } }),
    db.member.findMany({
      where: { tripId },
      include: { user: { select: { id: true, name: true, email: true } } },
    }),
    db.posting.groupBy({
      by: ['memberId'],
      where: { member: { tripId } },
      _sum: { amount: true },
    }),
  ]);

  const balanceByMember = new Map(
    postingSums.map((row) => [row.memberId, row._sum.amount ?? 0]),
  );
  const roleOrder: Record<MemberRole, number> = {
    OWNER: 0,
    ADMIN: 1,
    MEMBER: 2,
    VIEWER: 3,
  };
  const balances: SeedDemoBalance[] = members
    .map((member) => ({
      memberId: member.id,
      name: member.user.name,
      email: member.user.email,
      role: member.role,
      balance: balanceByMember.get(member.id) ?? 0,
    }))
    .sort(
      (a, b) =>
        roleOrder[a.role] - roleOrder[b.role] || a.name.localeCompare(b.name),
    );

  return {
    action: 'noop',
    email,
    tripId: trip.id,
    tripName: trip.name,
    tripStatus: trip.status,
    currency: trip.currency,
    eventCount,
    memberCount: members.length,
    balances,
    message: '',
  };
}

/**
 * Seed the public read-only demo account and one archived demo trip.
 *
 * - Idempotent: if the demo user already owns an archived demo trip (matched by
 *   trip-name prefix), the call is a read-only no-op.
 * - `recreate: true` is an additive reset: it seeds a new dated demo trip and
 *   leaves every existing row untouched. Posting/BusinessEvent are never
 *   updated or deleted (append-only triggers enforce this for every role).
 * - Postings are computed exclusively by the pure posting-engine functions and
 *   persisted in the same atomic transaction shape as EventsRepository.
 */
export async function seedDemo(
  prisma: PrismaClient,
  options: SeedDemoOptions = {},
): Promise<SeedDemoReport> {
  const email = normalizeDemoEmail(options.email ?? DEFAULT_DEMO_EMAIL);
  const password = options.password ?? DEFAULT_DEMO_PASSWORD;
  const recreate = options.recreate ?? false;
  const now = options.now ?? new Date();

  const existingDemoUser = await prisma.user.findUnique({ where: { email } });
  const existingTrips = existingDemoUser
    ? await prisma.trip.findMany({
        where: {
          name: { startsWith: DEMO_TRIP_NAME_PREFIX },
          members: {
            some: { userId: existingDemoUser.id, role: MemberRole.OWNER },
          },
        },
        orderBy: { createdAt: 'desc' },
      })
    : [];

  if (!recreate) {
    const archivedTrip = existingTrips.find(
      (trip) => trip.status === TripStatus.ARCHIVED,
    );
    if (archivedTrip) {
      const report = await buildTripReport(prisma, archivedTrip.id, email);
      return {
        ...report,
        message: `Demo trip already exists (${archivedTrip.name}); no changes made. Use --recreate to seed a new dated demo trip.`,
      };
    }
    if (existingTrips.length > 0) {
      throw new Error(
        `Found an existing non-archived demo trip (${existingTrips[0].name}) for ${email}; refusing to duplicate it. Inspect it or re-run with --recreate.`,
      );
    }
  }

  // Pre-compute bcrypt hashes outside the database transaction.
  const standInUsers = await prisma.user.findMany({
    where: { email: { in: DEMO_STAND_IN_MEMBERS.map((m) => m.email) } },
  });
  const existingStandInByEmail = new Map(
    standInUsers.map((user) => [user.email, user]),
  );

  const demoQuestionHashes = await Promise.all(
    DEMO_SECURITY_QUESTIONS.map((q) =>
      bcrypt.hash(normalizeDemoAnswer(q.answer), BCRYPT_ROUNDS),
    ),
  );
  const demoPasswordHash = existingDemoUser
    ? null
    : await bcrypt.hash(password, BCRYPT_ROUNDS);
  const standInPasswordHashes = await Promise.all(
    DEMO_STAND_IN_MEMBERS.map((member) =>
      existingStandInByEmail.has(normalizeDemoEmail(member.email))
        ? Promise.resolve<string | null>(null)
        : bcrypt
            .hash(randomBytes(32).toString('base64url'), BCRYPT_ROUNDS)
            .then((hash) => hash),
    ),
  );

  const seededTripId = await prisma.$transaction(
    async (tx) => {
      const existingDemo = await tx.user.findUnique({ where: { email } });
      let demoUserId: string;
      if (!existingDemo) {
        const createdDemo = await tx.user.create({
          data: {
            name: 'Demo User',
            email,
            passwordHash: demoPasswordHash as string,
            securityQuestions: {
              create: DEMO_SECURITY_QUESTIONS.map((q, index) => ({
                question: q.question,
                answerHash: demoQuestionHashes[index],
              })),
            },
          },
        });
        demoUserId = createdDemo.id;
      } else {
        demoUserId = existingDemo.id;
        const questionCount = await tx.securityQuestion.count({
          where: { userId: demoUserId },
        });
        if (questionCount === 0) {
          await tx.securityQuestion.createMany({
            data: DEMO_SECURITY_QUESTIONS.map((q, index) => ({
              userId: demoUserId,
              question: q.question,
              answerHash: demoQuestionHashes[index],
            })),
          });
        }
      }

      const memberIdsByKey = new Map<string, string>();
      const standInMembers: {
        userId: string;
        role: MemberRole;
        key: DemoStandInMember['key'];
      }[] = [];

      for (let index = 0; index < DEMO_STAND_IN_MEMBERS.length; index++) {
        const standIn = DEMO_STAND_IN_MEMBERS[index];
        const standInEmail = normalizeDemoEmail(standIn.email);
        let standInUser = await tx.user.findUnique({
          where: { email: standInEmail },
        });
        if (!standInUser) {
          standInUser = await tx.user.create({
            data: {
              name: standIn.name,
              email: standInEmail,
              passwordHash: standInPasswordHashes[index] as string,
            },
          });
        }
        standInMembers.push({
          userId: standInUser.id,
          role: standIn.role,
          key: standIn.key,
        });
      }

      let tripName = recreate
        ? formatDatedTripName(now)
        : DEMO_TRIP_NAME_PREFIX;
      if (recreate) {
        let suffix = 2;
        const baseName = tripName;
        for (;;) {
          const collision = await tx.trip.findFirst({
            where: {
              name: tripName,
              members: { some: { userId: demoUserId } },
            },
          });
          if (!collision) break;
          tripName = `${baseName} #${suffix}`;
          suffix += 1;
        }
      }

      const trip = await tx.trip.create({
        data: {
          name: tripName,
          description:
            'Public read-only demo — non-production data, archived so nobody can write to it.',
          currency: 'LKR',
          createdById: demoUserId,
          members: {
            create: [
              { userId: demoUserId, role: MemberRole.OWNER },
              ...standInMembers.map(({ userId, role }) => ({ userId, role })),
            ],
          },
        },
        include: { members: true },
      });

      for (const member of trip.members) {
        if (member.userId === demoUserId) {
          memberIdsByKey.set('demo', member.id);
        } else {
          const standIn = standInMembers.find(
            (entry) => entry.userId === member.userId,
          );
          if (standIn) memberIdsByKey.set(standIn.key, member.id);
        }
      }

      const demoMemberId = memberIdsByKey.get('demo') as string;
      const nimalId = memberIdsByKey.get('nimal') as string;
      const kasunId = memberIdsByKey.get('kasun') as string;
      const amayaId = memberIdsByKey.get('amaya') as string;
      const tharinduId = memberIdsByKey.get('tharindu') as string;
      const allMemberIds = [
        demoMemberId,
        nimalId,
        kasunId,
        amayaId,
        tharinduId,
      ];

      const standInUserByKey = new Map(
        standInMembers.map((entry) => [entry.key, entry.userId]),
      );
      const nimalUserId = standInUserByKey.get('nimal') as string;
      const kasunUserId = standInUserByKey.get('kasun') as string;
      const amayaUserId = standInUserByKey.get('amaya') as string;

      // 1. Shared expense — multi-payer EQUAL (Food).
      const dinnerAmount = 1_800_000;
      const dinnerPayers = [
        { memberId: nimalId, amountPaid: 1_000_000 },
        { memberId: kasunId, amountPaid: 800_000 },
      ];
      const dinnerSplit = {
        method: 'EQUAL' as const,
        participantIds: allMemberIds,
      };
      const dinnerPostings = computeSharedExpensePostings({
        totalAmount: dinnerAmount,
        payers: dinnerPayers,
        split: dinnerSplit,
      });
      const dinnerEvent = await saveEvent(tx, {
        tripId: trip.id,
        type: BusinessEventType.SHARED_EXPENSE,
        metadata: {
          amount: dinnerAmount,
          createdById: demoUserId,
          notes: 'Dinner at Kandyan House',
          category: 'Food',
        },
        details: { payers: dinnerPayers, split: dinnerSplit },
        postings: dinnerPostings,
      });

      // 2. Shared expense — PERCENTAGE (Stay). Together with Food,
      // Transport and Activities this gives the category chart 4 categories.
      const stayAmount = 5_000_000;
      const stayPayers = [{ memberId: amayaId, amountPaid: stayAmount }];
      const staySplit = {
        method: 'PERCENTAGE' as const,
        shares: [
          { memberId: demoMemberId, percent: 25 },
          { memberId: nimalId, percent: 25 },
          { memberId: kasunId, percent: 20 },
          { memberId: amayaId, percent: 20 },
          { memberId: tharinduId, percent: 10 },
        ],
      };
      const stayPostings = computeSharedExpensePostings({
        totalAmount: stayAmount,
        payers: stayPayers,
        split: staySplit,
      });
      await saveEvent(tx, {
        tripId: trip.id,
        type: BusinessEventType.SHARED_EXPENSE,
        metadata: {
          amount: stayAmount,
          createdById: amayaUserId,
          notes: 'Two nights at Lake View Villa',
          category: 'Stay',
        },
        details: { payers: stayPayers, split: staySplit },
        postings: stayPostings,
      });

      // 3. Shared expense — EQUAL (Transport).
      const vanAmount = 1_000_000;
      const vanPayers = [{ memberId: nimalId, amountPaid: vanAmount }];
      const vanSplit = {
        method: 'EQUAL' as const,
        participantIds: allMemberIds,
      };
      const vanPostings = computeSharedExpensePostings({
        totalAmount: vanAmount,
        payers: vanPayers,
        split: vanSplit,
      });
      await saveEvent(tx, {
        tripId: trip.id,
        type: BusinessEventType.SHARED_EXPENSE,
        metadata: {
          amount: vanAmount,
          createdById: nimalUserId,
          notes: 'Van hire: Kandy → Nuwara Eliya',
          category: 'Transport',
        },
        details: { payers: vanPayers, split: vanSplit },
        postings: vanPostings,
      });

      // 4. Shared expense — EQUAL (Activities).
      const ticketsAmount = 750_000;
      const ticketsPayers = [
        { memberId: demoMemberId, amountPaid: ticketsAmount },
      ];
      const ticketsSplit = {
        method: 'EQUAL' as const,
        participantIds: allMemberIds,
      };
      const ticketsPostings = computeSharedExpensePostings({
        totalAmount: ticketsAmount,
        payers: ticketsPayers,
        split: ticketsSplit,
      });
      await saveEvent(tx, {
        tripId: trip.id,
        type: BusinessEventType.SHARED_EXPENSE,
        metadata: {
          amount: ticketsAmount,
          createdById: demoUserId,
          notes: 'Temple of the Tooth tickets',
          category: 'Activities',
        },
        details: { payers: ticketsPayers, split: ticketsSplit },
        postings: ticketsPostings,
      });

      // 5. Loan — Nimal lends the demo user cash.
      const loanAmount = 800_000;
      const loanPostings = computeLoanPostings({
        lenderId: nimalId,
        borrowerId: demoMemberId,
        amount: loanAmount,
      });
      await saveEvent(tx, {
        tripId: trip.id,
        type: BusinessEventType.LOAN,
        metadata: {
          amount: loanAmount,
          createdById: nimalUserId,
          notes: 'Cash lent for the Kandy market',
        },
        details: {
          lenderMemberId: nimalId,
          borrowerMemberId: demoMemberId,
        },
        postings: loanPostings,
      });

      // 6. Repayment — the demo user pays Nimal back part of the loan.
      const repaymentAmount = 200_000;
      const repaymentPostings = computeCashMovementPostings({
        cashPayerId: demoMemberId,
        cashReceiverId: nimalId,
        amount: repaymentAmount,
      });
      await saveEvent(tx, {
        tripId: trip.id,
        type: BusinessEventType.REPAYMENT,
        metadata: {
          amount: repaymentAmount,
          createdById: demoUserId,
          notes: 'Partial repayment of the market loan',
        },
        details: {
          cashPayerMemberId: demoMemberId,
          cashReceiverMemberId: nimalId,
        },
        postings: repaymentPostings,
      });

      // 7. Refund — partial refund of the dinner, within the D5 cumulative cap
      // (450k <= 1,800k source amount).
      const refundAmount = 450_000;
      const refundPostings = computeRefundPostings({
        refundAmount,
        originalAmount: dinnerEvent.amount,
        originalPostings: dinnerEvent.postings.map((posting) => ({
          memberId: posting.memberId,
          amount: posting.amount,
        })),
      });
      await saveEvent(tx, {
        tripId: trip.id,
        type: BusinessEventType.REFUND,
        metadata: {
          amount: refundAmount,
          createdById: demoUserId,
          notes: 'Waiter overcharged the rice order — partial refund',
          category: 'Food',
          refundOfId: dinnerEvent.id,
        },
        details: {
          refundedOfId: dinnerEvent.id,
          refundedAmount: dinnerEvent.amount,
        },
        postings: refundPostings,
      });

      // 8. Settlement — Kasun pays Amaya back in cash.
      const settlementAmount = 1_020_000;
      const settlementPostings = computeCashMovementPostings({
        cashPayerId: kasunId,
        cashReceiverId: amayaId,
        amount: settlementAmount,
      });
      await saveEvent(tx, {
        tripId: trip.id,
        type: BusinessEventType.SETTLEMENT,
        metadata: {
          amount: settlementAmount,
          createdById: kasunUserId,
          notes: 'Bank transfer to Amaya',
        },
        details: {
          cashPayerMemberId: kasunId,
          cashReceiverMemberId: amayaId,
        },
        postings: settlementPostings,
      });

      // 9. Adjustment (ADMIN) — reallocate Tharindu's outstanding share to
      // Amaya after cash reconciliation, leaving 3 non-zero members.
      const adjustmentPostings = computeAdjustmentPostings({
        postings: [
          { memberId: tharinduId, amount: 1_120_000 },
          { memberId: amayaId, amount: -1_120_000 },
        ],
      });
      const derivedAdjustmentAmount = adjustmentPostings.reduce(
        (total, posting) =>
          posting.amount > 0 ? total + posting.amount : total,
        0,
      );
      await saveEvent(tx, {
        tripId: trip.id,
        type: BusinessEventType.ADJUSTMENT,
        metadata: {
          amount: derivedAdjustmentAmount,
          createdById: nimalUserId,
          notes:
            'Admin correction: move Tharindu’s share to Amaya after cash reconciliation',
          category: 'Misc',
        },
        details: {
          allocations: adjustmentPostings.map((posting) => ({
            memberId: posting.memberId,
            amount: posting.amount,
          })),
        },
        postings: adjustmentPostings,
      });

      // Archive via the same rule TripsService.archiveTrip applies: status
      // ARCHIVED makes the trip read-only for everyone, including the OWNER.
      await tx.trip.update({
        where: { id: trip.id },
        data: { status: TripStatus.ARCHIVED },
      });

      return trip.id;
    },
    { timeout: 30_000 },
  );

  const report = await buildTripReport(prisma, seededTripId, email);
  return {
    ...report,
    action: 'seeded',
    message: recreate
      ? `Seeded a new dated demo trip (${report.tripName}); existing demo trips were left untouched.`
      : `Seeded demo trip ${report.tripName}.`,
  };
}

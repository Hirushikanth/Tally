import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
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
} from '../src/posting-engine/posting-engine';
import type { PostingDraft } from '../src/posting-engine/posting-engine.types';
import {
  DEFAULT_FIXTURE_PASSWORD,
  FIXTURE_DATASETS,
  FIXTURE_DATASET_KEYS,
  FIXTURE_HOT_TRIP_NAME,
  FIXTURE_PASSWORD_ENV,
  FIXTURE_USER_PREFIX,
  type FixtureDatasetContract,
  type FixtureDatasetKey,
} from './fixture-contract';

const BCRYPT_ROUNDS = 12;

type EventRow = Prisma.BusinessEventCreateManyInput;
type PostingRow = Prisma.PostingCreateManyInput;

interface DatasetRows {
  users: Prisma.UserCreateManyInput[];
  trips: Prisma.TripCreateManyInput[];
  members: Prisma.MemberCreateManyInput[];
  events: EventRow[];
  postings: PostingRow[];
}

interface DatasetReport {
  key: FixtureDatasetKey;
  action: 'seeded' | 'existing';
  durationMs: number;
  users: number;
  trips: number;
  members: number;
  events: number;
  postings: number;
  hotMembers: number;
  hotEvents: number;
  hotPostings: number;
}

const CATEGORIES = [
  'Food',
  'Transport',
  'Stay',
  'Activities',
  'Shopping',
  'Misc',
  'food',
  'Custom Tour',
] as const;

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

function categoryFor(index: number): string | null {
  if (index % 17 === 0) return null;
  return CATEGORIES[index % CATEGORIES.length];
}

function amountFor(index: number): number {
  return 1000 + ((index * 7919 + 17) % 190) * 50;
}

function notesFor(index: number): string {
  return `Fixture event ${pad(index, 5)}`;
}

function buildPostingRows(
  eventId: string,
  drafts: PostingDraft[],
  createdAt: Date,
): PostingRow[] {
  return drafts.map((draft, postingIndex) => ({
    id: `${eventId}_p${postingIndex}`,
    businessEventId: eventId,
    memberId: draft.memberId,
    amount: draft.amount,
    createdAt,
  }));
}

function makeEventRow(params: {
  id: string;
  tripId: string;
  type: BusinessEventType;
  notes: string;
  category: string | null;
  amount: number;
  createdById: string;
  createdAt: Date;
  refundOfId?: string | null;
  metadata: Prisma.InputJsonValue;
}): EventRow {
  return {
    id: params.id,
    tripId: params.tripId,
    type: params.type,
    notes: params.notes,
    category: params.category,
    amount: params.amount,
    createdById: params.createdById,
    createdAt: params.createdAt,
    refundOfId: params.refundOfId ?? null,
    metadata: params.metadata,
  };
}

function buildSmallRows(passwordHash: string): DatasetRows {
  const ownerId = 'v12perf_small_owner';
  const member1UserId = 'v12perf_small_m1';
  const member2UserId = 'v12perf_small_m2';
  const userCreatedAt = new Date('2026-01-01T00:00:00.000Z');

  const users: Prisma.UserCreateManyInput[] = [
    {
      id: ownerId,
      name: 'V12 Small Owner',
      email: FIXTURE_DATASETS.small.email,
      passwordHash,
      createdAt: userCreatedAt,
    },
    {
      id: member1UserId,
      name: 'V12 Small Member 1',
      email: 'v12perf_small_m1@example.test',
      passwordHash,
      createdAt: userCreatedAt,
    },
    {
      id: member2UserId,
      name: 'V12 Small Member 2',
      email: 'v12perf_small_m2@example.test',
      passwordHash,
      createdAt: userCreatedAt,
    },
  ];

  const hotTripId = FIXTURE_DATASETS.small.hotTripId;
  const secondTripId = 'v12perf_small_trip2';
  const hotTripCreatedAt = new Date('2026-08-01T00:00:00.000Z');
  const secondTripCreatedAt = new Date('2026-07-01T00:00:00.000Z');

  const trips: Prisma.TripCreateManyInput[] = [
    {
      id: hotTripId,
      name: FIXTURE_HOT_TRIP_NAME,
      description: 'v1.2 performance fixture (small dataset)',
      currency: 'LKR',
      status: TripStatus.ACTIVE,
      createdAt: hotTripCreatedAt,
      createdById: ownerId,
    },
    {
      id: secondTripId,
      name: 'V12 Fixture Small Secondary Trip',
      description: 'v1.2 performance fixture (small dataset)',
      currency: 'LKR',
      status: TripStatus.ACTIVE,
      createdAt: secondTripCreatedAt,
      createdById: ownerId,
    },
  ];

  const hotOwnerMemberId = 'v12perf_small_hot_mem_owner';
  const hotMember1Id = 'v12perf_small_hot_mem_m1';
  const hotMember2Id = 'v12perf_small_hot_mem_m2';
  const secondOwnerMemberId = 'v12perf_small_trip2_mem_owner';
  const secondMember1Id = 'v12perf_small_trip2_mem_m1';

  const members: Prisma.MemberCreateManyInput[] = [
    {
      id: hotOwnerMemberId,
      tripId: hotTripId,
      userId: ownerId,
      role: MemberRole.OWNER,
      joinedAt: new Date('2026-07-01T00:00:00.000Z'),
      leftAt: null,
    },
    {
      id: hotMember1Id,
      tripId: hotTripId,
      userId: member1UserId,
      role: MemberRole.ADMIN,
      joinedAt: new Date('2026-07-01T00:01:00.000Z'),
      leftAt: null,
    },
    {
      id: hotMember2Id,
      tripId: hotTripId,
      userId: member2UserId,
      role: MemberRole.MEMBER,
      joinedAt: new Date('2026-07-01T00:02:00.000Z'),
      leftAt: null,
    },
    {
      id: secondOwnerMemberId,
      tripId: secondTripId,
      userId: ownerId,
      role: MemberRole.OWNER,
      joinedAt: new Date('2026-06-01T00:00:00.000Z'),
      leftAt: null,
    },
    {
      id: secondMember1Id,
      tripId: secondTripId,
      userId: member1UserId,
      role: MemberRole.MEMBER,
      joinedAt: new Date('2026-06-01T00:01:00.000Z'),
      leftAt: null,
    },
  ];

  const events: EventRow[] = [];
  const postings: PostingRow[] = [];
  const baseMs = Date.parse('2026-08-01T00:00:00.000Z');
  const t = (minutes: number) => new Date(baseMs + minutes * 60_000);
  const hotParticipantIds = [hotOwnerMemberId, hotMember1Id, hotMember2Id];

  const addEvent = (
    suffix: string,
    row: Omit<EventRow, 'id' | 'tripId' | 'createdById'>,
    drafts: PostingDraft[],
  ) => {
    const id = `${hotTripId}_${suffix}`;
    events.push(
      makeEventRow({
        ...row,
        id,
        tripId: hotTripId,
        createdById: ownerId,
      }),
    );
    postings.push(...buildPostingRows(id, drafts, row.createdAt as Date));
  };

  const e0Postings = computeSharedExpensePostings({
    totalAmount: 12000,
    payers: [{ memberId: hotOwnerMemberId, amountPaid: 12000 }],
    split: {
      method: 'EQUAL',
      participantIds: hotParticipantIds,
    },
  });
  addEvent(
    'e0',
    {
      type: BusinessEventType.SHARED_EXPENSE,
      notes: notesFor(0),
      category: 'Food',
      amount: 12000,
      createdAt: t(0),
      metadata: {
        payers: [{ memberId: hotOwnerMemberId, amountPaid: 12000 }],
        split: {
          method: 'EQUAL',
          participantIds: hotParticipantIds,
        },
      },
    },
    e0Postings,
  );

  const e1Postings = computeSharedExpensePostings({
    totalAmount: 9000,
    payers: [{ memberId: hotMember1Id, amountPaid: 9000 }],
    split: {
      method: 'EQUAL',
      participantIds: hotParticipantIds,
    },
  });
  addEvent(
    'e1',
    {
      type: BusinessEventType.SHARED_EXPENSE,
      notes: notesFor(1),
      category: 'Transport',
      amount: 9000,
      createdAt: t(0),
      metadata: {
        payers: [{ memberId: hotMember1Id, amountPaid: 9000 }],
        split: {
          method: 'EQUAL',
          participantIds: hotParticipantIds,
        },
      },
    },
    e1Postings,
  );

  const e2Postings = computeLoanPostings({
    lenderId: hotOwnerMemberId,
    borrowerId: hotMember1Id,
    amount: 5000,
  });
  addEvent(
    'e2',
    {
      type: BusinessEventType.LOAN,
      notes: notesFor(2),
      category: null,
      amount: 5000,
      createdAt: t(1),
      metadata: {
        lenderMemberId: hotOwnerMemberId,
        borrowerMemberId: hotMember1Id,
      },
    },
    e2Postings,
  );

  addEvent(
    'e3',
    {
      type: BusinessEventType.REFUND,
      notes: notesFor(3),
      category: null,
      amount: 3000,
      createdAt: t(1),
      refundOfId: `${hotTripId}_e0`,
      metadata: {
        refundedOfId: `${hotTripId}_e0`,
        refundedAmount: 12000,
      },
    },
    computeRefundPostings({
      refundAmount: 3000,
      originalAmount: 12000,
      originalPostings: e0Postings,
    }),
  );

  addEvent(
    'e4',
    {
      type: BusinessEventType.REPAYMENT,
      notes: notesFor(4),
      category: null,
      amount: 2000,
      createdAt: t(2),
      metadata: {
        cashPayerMemberId: hotMember1Id,
        cashReceiverMemberId: hotOwnerMemberId,
      },
    },
    computeCashMovementPostings({
      cashPayerId: hotMember1Id,
      cashReceiverId: hotOwnerMemberId,
      amount: 2000,
    }),
  );

  addEvent(
    'e5',
    {
      type: BusinessEventType.SETTLEMENT,
      notes: notesFor(5),
      category: 'Misc',
      amount: 1500,
      createdAt: t(2),
      metadata: {
        cashPayerMemberId: hotMember2Id,
        cashReceiverMemberId: hotOwnerMemberId,
      },
    },
    computeCashMovementPostings({
      cashPayerId: hotMember2Id,
      cashReceiverId: hotOwnerMemberId,
      amount: 1500,
    }),
  );

  addEvent(
    'e6',
    {
      type: BusinessEventType.ADJUSTMENT,
      notes: notesFor(6),
      category: 'Misc',
      amount: 1000,
      createdAt: t(3),
      metadata: {
        allocations: [
          { memberId: hotMember2Id, amount: 1000 },
          { memberId: hotMember1Id, amount: -1000 },
        ],
      },
    },
    computeAdjustmentPostings({
      postings: [
        { memberId: hotMember2Id, amount: 1000 },
        { memberId: hotMember1Id, amount: -1000 },
      ],
    }),
  );

  const e7Postings = computeSharedExpensePostings({
    totalAmount: 6000,
    payers: [{ memberId: hotMember2Id, amountPaid: 6000 }],
    split: {
      method: 'EQUAL',
      participantIds: hotParticipantIds,
    },
  });
  addEvent(
    'e7',
    {
      type: BusinessEventType.SHARED_EXPENSE,
      notes: notesFor(7),
      category: 'Stay',
      amount: 6000,
      createdAt: t(3),
      metadata: {
        payers: [{ memberId: hotMember2Id, amountPaid: 6000 }],
        split: {
          method: 'EQUAL',
          participantIds: hotParticipantIds,
        },
      },
    },
    e7Postings,
  );

  addEvent(
    'e8',
    {
      type: BusinessEventType.REFUND,
      notes: notesFor(8),
      category: 'Transport',
      amount: 2000,
      createdAt: t(4),
      refundOfId: `${hotTripId}_e2`,
      metadata: {
        refundedOfId: `${hotTripId}_e2`,
        refundedAmount: 5000,
      },
    },
    computeRefundPostings({
      refundAmount: 2000,
      originalAmount: 5000,
      originalPostings: e2Postings,
    }),
  );

  addEvent(
    'e9',
    {
      type: BusinessEventType.REFUND,
      notes: notesFor(9),
      category: 'food',
      amount: 2000,
      createdAt: t(4),
      refundOfId: `${hotTripId}_e0`,
      metadata: {
        refundedOfId: `${hotTripId}_e0`,
        refundedAmount: 12000,
      },
    },
    computeRefundPostings({
      refundAmount: 2000,
      originalAmount: 12000,
      originalPostings: e0Postings,
    }),
  );

  const secondBaseMs = Date.parse('2026-07-02T00:00:00.000Z');
  const secondParticipants = [secondOwnerMemberId, secondMember1Id];
  const secondSharedPostings = computeSharedExpensePostings({
    totalAmount: 4000,
    payers: [{ memberId: secondOwnerMemberId, amountPaid: 4000 }],
    split: {
      method: 'EQUAL',
      participantIds: secondParticipants,
    },
  });
  const secondSharedId = `${secondTripId}_e0`;
  events.push(
    makeEventRow({
      id: secondSharedId,
      tripId: secondTripId,
      type: BusinessEventType.SHARED_EXPENSE,
      notes: notesFor(10),
      category: 'Food',
      amount: 4000,
      createdById: ownerId,
      createdAt: new Date(secondBaseMs),
      metadata: {
        payers: [{ memberId: secondOwnerMemberId, amountPaid: 4000 }],
        split: { method: 'EQUAL', participantIds: secondParticipants },
      },
    }),
  );
  postings.push(
    ...buildPostingRows(
      secondSharedId,
      secondSharedPostings,
      new Date(secondBaseMs),
    ),
  );

  const secondLoanId = `${secondTripId}_e1`;
  events.push(
    makeEventRow({
      id: secondLoanId,
      tripId: secondTripId,
      type: BusinessEventType.LOAN,
      notes: notesFor(11),
      category: null,
      amount: 1000,
      createdById: ownerId,
      createdAt: new Date(secondBaseMs),
      metadata: {
        lenderMemberId: secondOwnerMemberId,
        borrowerMemberId: secondMember1Id,
      },
    }),
  );
  postings.push(
    ...buildPostingRows(
      secondLoanId,
      computeLoanPostings({
        lenderId: secondOwnerMemberId,
        borrowerId: secondMember1Id,
        amount: 1000,
      }),
      new Date(secondBaseMs),
    ),
  );

  return { users, trips, members, events, postings };
}

function buildRepresentativeRows(passwordHash: string): DatasetRows {
  const ownerId = 'v12perf_rep_owner';
  const userCreatedAt = new Date('2026-01-01T00:00:00.000Z');
  const memberUserIds = Array.from(
    { length: 19 },
    (_, offset) => `${FIXTURE_USER_PREFIX}rep_m${pad(offset + 1, 2)}`,
  );

  const users: Prisma.UserCreateManyInput[] = [
    {
      id: ownerId,
      name: 'V12 Rep Owner',
      email: FIXTURE_DATASETS.representative.email,
      passwordHash,
      createdAt: userCreatedAt,
    },
    ...memberUserIds.map((id, offset) => ({
      id,
      name: `V12 Rep Member ${pad(offset + 1, 2)}`,
      email: `${id}@example.test`,
      passwordHash,
      createdAt: userCreatedAt,
    })),
  ];

  const hotTripId = FIXTURE_DATASETS.representative.hotTripId;
  const hotTripCreatedAt = new Date('2026-09-01T00:00:00.000Z');
  const trips: Prisma.TripCreateManyInput[] = [
    {
      id: hotTripId,
      name: FIXTURE_HOT_TRIP_NAME,
      description: 'v1.2 performance fixture (representative hot trip)',
      currency: 'LKR',
      status: TripStatus.ACTIVE,
      createdAt: hotTripCreatedAt,
      createdById: ownerId,
    },
  ];

  const hotMemberIds = Array.from(
    { length: 20 },
    (_, index) => `${hotTripId}_mem_${pad(index, 2)}`,
  );
  const hotMemberUserIds = [ownerId, ...memberUserIds];
  const members: Prisma.MemberCreateManyInput[] = hotMemberIds.map(
    (memberId, index) => ({
      id: memberId,
      tripId: hotTripId,
      userId: hotMemberUserIds[index],
      role:
        index === 0
          ? MemberRole.OWNER
          : index === 1
            ? MemberRole.ADMIN
            : index === 19
              ? MemberRole.VIEWER
              : MemberRole.MEMBER,
      joinedAt: new Date(
        Date.parse('2026-08-01T00:00:00.000Z') + index * 60_000,
      ),
      leftAt: null,
    }),
  );

  const events: EventRow[] = [];
  const postings: PostingRow[] = [];
  const hotBaseMs = Date.parse('2026-10-01T00:00:00.000Z');
  const eventCreatedAt = (index: number) =>
    new Date(hotBaseMs + Math.floor(index / 5) * 60_000);
  const hotEventId = (index: number) => `${hotTripId}_e${pad(index, 5)}`;

  interface RefundSource {
    amount: number;
    postings: PostingDraft[];
    category: string | null;
  }
  const sourcesByIndex = new Map<number, RefundSource>();

  const addHotEvent = (
    index: number,
    type: BusinessEventType,
    amount: number,
    category: string | null,
    drafts: PostingDraft[],
    metadata: Prisma.InputJsonValue,
    refundOfId?: string | null,
  ) => {
    const id = hotEventId(index);
    const createdAt = eventCreatedAt(index);
    events.push(
      makeEventRow({
        id,
        tripId: hotTripId,
        type,
        notes: notesFor(index),
        category,
        amount,
        createdById: ownerId,
        createdAt,
        refundOfId: refundOfId ?? null,
        metadata,
      }),
    );
    postings.push(...buildPostingRows(id, drafts, createdAt));
  };

  const hotEventCount = 5000;
  const blockSize = 50;
  for (let index = 0; index < hotEventCount; index++) {
    const blockStart = Math.floor(index / blockSize) * blockSize;
    const slot = index % blockSize;
    const amount = amountFor(index);
    const category = categoryFor(index);

    if (slot <= 20) {
      // 21 shared expenses per block; owner is always a participant and the
      // payer rotates so every member sees postings while the owner keeps a
      // deep ledger (> 2,500 postings) for page-20 measurements.
      const others: number[] = [];
      for (let k = 0; k < 7; k++) {
        others.push(1 + ((index * 7 + k * 2) % 19));
      }
      const participantIndices = [0, ...others];
      const participantIds = participantIndices.map(
        (memberIndex) => hotMemberIds[memberIndex],
      );
      const payerIndex = participantIndices[index % 8];
      const payerMemberId = hotMemberIds[payerIndex];
      const drafts = computeSharedExpensePostings({
        totalAmount: amount,
        payers: [{ memberId: payerMemberId, amountPaid: amount }],
        split: {
          method: 'EQUAL',
          participantIds,
        },
      });
      addHotEvent(
        index,
        BusinessEventType.SHARED_EXPENSE,
        amount,
        category,
        drafts,
        {
          payers: [{ memberId: payerMemberId, amountPaid: amount }],
          split: { method: 'EQUAL', participantIds },
        },
      );
      if (slot <= 1) {
        sourcesByIndex.set(index, { amount, postings: drafts, category });
      }
      continue;
    }

    if (slot <= 31) {
      // 11 loans per block.
      const lenderIndex = (index * 3) % 20;
      const borrowerIndex = (lenderIndex + 1 + (index % 9)) % 20;
      const lenderId = hotMemberIds[lenderIndex];
      const borrowerId = hotMemberIds[borrowerIndex];
      const drafts = computeLoanPostings({
        lenderId,
        borrowerId,
        amount,
      });
      addHotEvent(index, BusinessEventType.LOAN, amount, category, drafts, {
        lenderMemberId: lenderId,
        borrowerMemberId: borrowerId,
      });
      if (slot === 21) {
        sourcesByIndex.set(index, { amount, postings: drafts, category });
      }
      continue;
    }

    if (slot <= 36) {
      // 4 shared-expense refunds (two sources, two partial refunds each) and
      // 1 loan refund per block.
      const isLoanRefund = slot === 36;
      const sourceIndex = isLoanRefund
        ? blockStart + 21
        : slot <= 33
          ? blockStart
          : blockStart + 1;
      const source = sourcesByIndex.get(sourceIndex);
      if (!source) {
        throw new Error(
          `Fixture generation error: missing refund source at index ${sourceIndex}`,
        );
      }
      const refundAmount = Math.floor(source.amount / (isLoanRefund ? 2 : 4));
      const refundCategory = isLoanRefund
        ? category
        : slot % 2 === 0
          ? null
          : category;
      const drafts = computeRefundPostings({
        refundAmount,
        originalAmount: source.amount,
        originalPostings: source.postings,
      });
      const sourceEventId = hotEventId(sourceIndex);
      addHotEvent(
        index,
        BusinessEventType.REFUND,
        refundAmount,
        refundCategory,
        drafts,
        {
          refundedOfId: sourceEventId,
          refundedAmount: source.amount,
        },
        sourceEventId,
      );
      continue;
    }

    if (slot <= 41) {
      // 5 repayments per block.
      const payerIndex = (index * 5) % 20;
      const receiverIndex = (payerIndex + 1 + (index % 5)) % 20;
      const payerId = hotMemberIds[payerIndex];
      const receiverId = hotMemberIds[receiverIndex];
      const drafts = computeCashMovementPostings({
        cashPayerId: payerId,
        cashReceiverId: receiverId,
        amount,
      });
      addHotEvent(
        index,
        BusinessEventType.REPAYMENT,
        amount,
        category,
        drafts,
        {
          cashPayerMemberId: payerId,
          cashReceiverMemberId: receiverId,
        },
      );
      continue;
    }

    if (slot <= 45) {
      // 4 settlements per block.
      const payerIndex = (index * 7 + 3) % 20;
      const receiverIndex = (payerIndex + 1 + (index % 4)) % 20;
      const payerId = hotMemberIds[payerIndex];
      const receiverId = hotMemberIds[receiverIndex];
      const drafts = computeCashMovementPostings({
        cashPayerId: payerId,
        cashReceiverId: receiverId,
        amount,
      });
      addHotEvent(
        index,
        BusinessEventType.SETTLEMENT,
        amount,
        category,
        drafts,
        {
          cashPayerMemberId: payerId,
          cashReceiverMemberId: receiverId,
        },
      );
      continue;
    }

    // 4 adjustments per block.
    const creditIndex = index % 20;
    const debitIndex = (creditIndex + 1 + (index % 7)) % 20;
    const creditId = hotMemberIds[creditIndex];
    const debitId = hotMemberIds[debitIndex];
    const adjustmentPostings: PostingDraft[] = [
      { memberId: creditId, amount },
      { memberId: debitId, amount: -amount },
    ];
    addHotEvent(
      index,
      BusinessEventType.ADJUSTMENT,
      amount,
      category,
      computeAdjustmentPostings({ postings: adjustmentPostings }),
      {
        allocations: adjustmentPostings,
      },
    );
  }

  // 24 secondary trips so the representative user has 25 trips total.
  const secondaryTripBaseMs = Date.parse('2026-01-01T00:00:00.000Z');
  for (let tripIndex = 1; tripIndex <= 24; tripIndex++) {
    const tripId = `${FIXTURE_USER_PREFIX}rep_t${pad(tripIndex, 2)}`;
    const createdAt = new Date(
      secondaryTripBaseMs +
        Math.floor((tripIndex - 1) / 4) * 20 * 24 * 60 * 60 * 1000,
    );
    trips.push({
      id: tripId,
      name: `V12 Fixture Rep Trip ${pad(tripIndex, 2)}`,
      description: 'v1.2 performance fixture (secondary trip)',
      currency: 'LKR',
      status: TripStatus.ACTIVE,
      createdAt,
      createdById: ownerId,
    });

    const ownerMemberId = `${tripId}_mem_owner`;
    const member1MemberId = `${tripId}_mem_m01`;
    const member2MemberId = `${tripId}_mem_m02`;
    members.push(
      {
        id: ownerMemberId,
        tripId,
        userId: ownerId,
        role: MemberRole.OWNER,
        joinedAt: new Date(createdAt.getTime() + 60_000),
        leftAt: null,
      },
      {
        id: member1MemberId,
        tripId,
        userId: memberUserIds[0],
        role: MemberRole.ADMIN,
        joinedAt: new Date(createdAt.getTime() + 120_000),
        leftAt: null,
      },
      {
        id: member2MemberId,
        tripId,
        userId: memberUserIds[1],
        role: MemberRole.MEMBER,
        joinedAt: new Date(createdAt.getTime() + 180_000),
        leftAt: null,
      },
    );

    const participantIds = [ownerMemberId, member1MemberId, member2MemberId];
    const firstEventAt = new Date(createdAt.getTime() + 60 * 60_000);
    const secondEventAt = new Date(createdAt.getTime() + 2 * 60 * 60_000);

    const addSecondaryEvent = (
      suffix: string,
      type: BusinessEventType,
      amount: number,
      category: string | null,
      eventAt: Date,
      drafts: PostingDraft[],
      metadata: Prisma.InputJsonValue,
    ) => {
      const id = `${tripId}_${suffix}`;
      events.push(
        makeEventRow({
          id,
          tripId,
          type,
          notes: notesFor(events.length),
          category,
          amount,
          createdById: ownerId,
          createdAt: eventAt,
          metadata,
        }),
      );
      postings.push(...buildPostingRows(id, drafts, eventAt));
    };

    const sharedAmount0 = 3000 + tripIndex * 100;
    addSecondaryEvent(
      'e0',
      BusinessEventType.SHARED_EXPENSE,
      sharedAmount0,
      'Food',
      firstEventAt,
      computeSharedExpensePostings({
        totalAmount: sharedAmount0,
        payers: [{ memberId: ownerMemberId, amountPaid: sharedAmount0 }],
        split: { method: 'EQUAL', participantIds },
      }),
      {
        payers: [{ memberId: ownerMemberId, amountPaid: sharedAmount0 }],
        split: { method: 'EQUAL', participantIds },
      },
    );

    const sharedAmount1 = 4500;
    addSecondaryEvent(
      'e1',
      BusinessEventType.SHARED_EXPENSE,
      sharedAmount1,
      'Transport',
      firstEventAt,
      computeSharedExpensePostings({
        totalAmount: sharedAmount1,
        payers: [{ memberId: member1MemberId, amountPaid: sharedAmount1 }],
        split: { method: 'EQUAL', participantIds },
      }),
      {
        payers: [{ memberId: member1MemberId, amountPaid: sharedAmount1 }],
        split: { method: 'EQUAL', participantIds },
      },
    );

    addSecondaryEvent(
      'e2',
      BusinessEventType.LOAN,
      2000,
      null,
      secondEventAt,
      computeLoanPostings({
        lenderId: ownerMemberId,
        borrowerId: member2MemberId,
        amount: 2000,
      }),
      {
        lenderMemberId: ownerMemberId,
        borrowerMemberId: member2MemberId,
      },
    );

    addSecondaryEvent(
      'e3',
      BusinessEventType.REPAYMENT,
      1000,
      null,
      secondEventAt,
      computeCashMovementPostings({
        cashPayerId: member2MemberId,
        cashReceiverId: ownerMemberId,
        amount: 1000,
      }),
      {
        cashPayerMemberId: member2MemberId,
        cashReceiverMemberId: ownerMemberId,
      },
    );
  }

  return { users, trips, members, events, postings };
}

const EXPECTED_COUNTS: Record<
  FixtureDatasetKey,
  Omit<DatasetReport, 'key' | 'action' | 'durationMs'>
> = {
  small: {
    users: 3,
    trips: 2,
    members: 5,
    events: 12,
    postings: 29,
    hotMembers: 3,
    hotEvents: 10,
    hotPostings: 25,
  },
  representative: {
    users: 20,
    trips: 25,
    members: 92,
    events: 5096,
    postings: 25240,
    hotMembers: 20,
    hotEvents: 5000,
    hotPostings: 25000,
  },
};

function loadBackendEnvIfNeeded(): void {
  if (process.env.DATABASE_URL) return;
  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), 'backend', '.env'),
    resolve(__dirname, '..', '.env'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      return;
    }
  }
}

export function assertLocalDatabaseUrl(rawUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('DATABASE_URL is not a valid URL');
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(
      `Refusing to run fixture: DATABASE_URL protocol "${parsed.protocol}" is not postgresql`,
    );
  }
  if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error(
      `Refusing to run fixture: DATABASE_URL host "${parsed.hostname}" is not localhost or 127.0.0.1`,
    );
  }
}

function parseArgs(argv: string[]): {
  datasets: FixtureDatasetKey[];
  help: boolean;
} {
  const datasets: FixtureDatasetKey[] = [];
  let help = false;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--dataset') {
      const value = argv[index + 1];
      index += 1;
      if (!value) {
        throw new Error(
          '--dataset requires a value: small, representative, all',
        );
      }
      if (value === 'all') {
        datasets.push(...FIXTURE_DATASET_KEYS);
      } else if (value === 'small' || value === 'representative') {
        datasets.push(value);
      } else {
        throw new Error(
          `Unknown dataset "${value}" (expected small, representative, all)`,
        );
      }
      continue;
    }
    throw new Error(`Unknown argument(s): ${arg}`);
  }
  return {
    datasets:
      datasets.length > 0
        ? Array.from(new Set(datasets))
        : FIXTURE_DATASET_KEYS,
    help,
  };
}

function printUsage(): void {
  console.log(
    [
      'Usage: pnpm --filter backend exec tsx scripts/seed-fixture.ts [--dataset small|representative|all]',
      '',
      'Adds v1.2 performance fixture datasets to a LOCAL PostgreSQL database only.',
      'Hard-refuses any DATABASE_URL whose host is not localhost or 127.0.0.1.',
      'Additive: never deletes or updates existing rows.',
      `Password override: ${FIXTURE_PASSWORD_ENV} (local synthetic test user only).`,
    ].join('\n'),
  );
}

async function readDatasetCounts(
  prisma: PrismaClient,
  contract: FixtureDatasetContract,
): Promise<Omit<DatasetReport, 'key' | 'action' | 'durationMs'>> {
  const [
    users,
    trips,
    members,
    events,
    postings,
    hotMembers,
    hotEvents,
    hotPostings,
  ] = await Promise.all([
    prisma.user.count({
      where: { email: { startsWith: contract.emailPrefix } },
    }),
    prisma.trip.count({
      where: { id: { startsWith: contract.tripIdPrefix } },
    }),
    prisma.member.count({
      where: { tripId: { startsWith: contract.tripIdPrefix } },
    }),
    prisma.businessEvent.count({
      where: { tripId: { startsWith: contract.tripIdPrefix } },
    }),
    prisma.posting.count({
      where: {
        businessEvent: { tripId: { startsWith: contract.tripIdPrefix } },
      },
    }),
    prisma.member.count({
      where: { tripId: contract.hotTripId, leftAt: null },
    }),
    prisma.businessEvent.count({
      where: { tripId: contract.hotTripId },
    }),
    prisma.posting.count({
      where: { businessEvent: { tripId: contract.hotTripId } },
    }),
  ]);
  return {
    users,
    trips,
    members,
    events,
    postings,
    hotMembers,
    hotEvents,
    hotPostings,
  };
}

export async function seedDataset(
  prisma: PrismaClient,
  key: FixtureDatasetKey,
  passwordHash: string,
): Promise<DatasetReport> {
  const startedAt = performance.now();
  const contract = FIXTURE_DATASETS[key];

  const existingTrip = await prisma.trip.findUnique({
    where: { id: contract.hotTripId },
    select: { id: true },
  });
  if (existingTrip) {
    const counts = await readDatasetCounts(prisma, contract);
    return {
      key,
      action: 'existing',
      durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
      ...counts,
    };
  }

  const rows =
    key === 'small'
      ? buildSmallRows(passwordHash)
      : buildRepresentativeRows(passwordHash);

  const ownerRow = rows.users[0];
  const existingOwner = await prisma.user.findUnique({
    where: { email: ownerRow.email },
    select: { id: true },
  });
  if (existingOwner && existingOwner.id !== ownerRow.id) {
    throw new Error(
      `Refusing to seed ${key}: fixture email already belongs to a different user`,
    );
  }
  const usersToInsert = existingOwner
    ? rows.users.filter((user) => user.id !== existingOwner.id)
    : rows.users;

  await prisma.$transaction(
    async (tx) => {
      if (usersToInsert.length > 0) {
        await tx.user.createMany({ data: usersToInsert });
      }
      await tx.trip.createMany({ data: rows.trips });
      await tx.member.createMany({ data: rows.members });

      if (rows.events.length <= 100) {
        for (const event of rows.events) {
          await tx.businessEvent.createMany({ data: [event] });
        }
      } else {
        // 25-row chunks align with the 50-event block layout so refund
        // sources are always committed by an earlier statement.
        for (let index = 0; index < rows.events.length; index += 25) {
          await tx.businessEvent.createMany({
            data: rows.events.slice(index, index + 25),
          });
        }
      }

      for (let index = 0; index < rows.postings.length; index += 1000) {
        await tx.posting.createMany({
          data: rows.postings.slice(index, index + 1000),
        });
      }
    },
    { timeout: 180_000, maxWait: 10_000 },
  );

  const counts = await readDatasetCounts(prisma, contract);
  const expected = EXPECTED_COUNTS[key];
  for (const field of Object.keys(expected) as Array<keyof typeof expected>) {
    if (counts[field] !== expected[field]) {
      throw new Error(
        `Fixture verification failed for ${key}.${field}: expected ${expected[field]}, got ${counts[field]}`,
      );
    }
  }

  return {
    key,
    action: 'seeded',
    durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
    ...counts,
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  loadBackendEnvIfNeeded();
  if (!process.env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is not set (and no backend/.env was found). Point it at the local compose database.',
    );
  }
  assertLocalDatabaseUrl(process.env.DATABASE_URL);

  const password =
    process.env[FIXTURE_PASSWORD_ENV] ?? DEFAULT_FIXTURE_PASSWORD;
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const prisma = new PrismaClient();
  const startedAt = performance.now();
  try {
    for (const key of args.datasets) {
      const report = await seedDataset(prisma, key, passwordHash);
      console.log(
        [
          `[fixture] dataset=${report.key} action=${report.action}`,
          `durationMs=${report.durationMs}`,
          `users=${report.users}`,
          `trips=${report.trips}`,
          `members=${report.members}`,
          `events=${report.events}`,
          `postings=${report.postings}`,
          `hotMembers=${report.hotMembers}`,
          `hotEvents=${report.hotEvents}`,
          `hotPostings=${report.hotPostings}`,
        ].join(' '),
      );
    }
    console.log(
      `[fixture] totalDurationMs=${Math.round((performance.now() - startedAt) * 100) / 100} userPrefix=${FIXTURE_USER_PREFIX}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[fixture] FAILED: ${message}`);
    process.exitCode = 1;
  });
}

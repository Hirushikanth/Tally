import type {
  BusinessEvent,
  BusinessEventType,
  EventMetadata,
  EventPosting,
  MemberBalanceDto,
  MemberLedgerEntry,
  MemberLedgerResponse,
  MemberRole,
  Paginated,
  SecurityQuestion,
  SuggestedSettlement,
  SettlementSuggestionsResponse,
  SplitDto,
  Trip,
  TripBalancesResponse,
  TripMember,
  TripSummaryResponse,
  TripUser,
} from '../../src/api/types';

/** Frozen instant used for `page.clock.setFixedTime` and every fixture date. */
export const FIXED_NOW = new Date('2026-07-10T10:00:00.000Z');
export const FIXED_NOW_ISO = FIXED_NOW.toISOString();

export const ACTIVE_TRIP_ID = 'trip-kandy-ella';
export const SECOND_TRIP_ID = 'trip-nuwara-eliya';
export const ARCHIVED_TRIP_ID = 'trip-galle-archived';

export const CURRENT_USER: TripUser = {
  id: 'user-alice',
  name: 'Alice Perera',
  email: 'alice@example.com',
};

const BOB: TripUser = {
  id: 'user-bob',
  name: 'Bob Fernando',
  email: 'bob@example.com',
};

const CHAMARA: TripUser = {
  id: 'user-chamara',
  name: 'Chamara Silva',
  email: 'chamara@example.com',
};

const DILINI: TripUser = {
  id: 'user-dilini',
  name: 'Dilini Jayawardene',
  email: 'dilini@example.com',
};

interface MemberSeed {
  id: string;
  user: TripUser;
  role: MemberRole;
}

function buildMember(
  tripId: string,
  seed: MemberSeed,
  joinedAt = '2026-07-01T02:30:00.000Z',
): TripMember {
  return {
    id: seed.id,
    tripId,
    userId: seed.user.id,
    user: seed.user,
    role: seed.role,
    joinedAt,
    leftAt: null,
  };
}

const ACTIVE_MEMBER_SEEDS: MemberSeed[] = [
  { id: 'member-alice', user: CURRENT_USER, role: 'OWNER' },
  { id: 'member-bob', user: BOB, role: 'MEMBER' },
  { id: 'member-chamara', user: CHAMARA, role: 'ADMIN' },
  { id: 'member-dilini', user: DILINI, role: 'MEMBER' },
];

const ACTIVE_MEMBERS = ACTIVE_MEMBER_SEEDS.map((seed) =>
  buildMember(ACTIVE_TRIP_ID, seed),
);

const SECOND_MEMBER_SEEDS: MemberSeed[] = [
  { id: 'nuwara-member-alice', user: CURRENT_USER, role: 'OWNER' },
  { id: 'nuwara-member-bob', user: BOB, role: 'MEMBER' },
  { id: 'nuwara-member-chamara', user: CHAMARA, role: 'ADMIN' },
];

const SECOND_MEMBERS = SECOND_MEMBER_SEEDS.map((seed) =>
  buildMember(SECOND_TRIP_ID, seed, '2026-06-15T05:30:00.000Z'),
);

const ARCHIVED_MEMBER_SEEDS: MemberSeed[] = [
  { id: 'archived-member-alice', user: CURRENT_USER, role: 'OWNER' },
  { id: 'archived-member-bob', user: BOB, role: 'MEMBER' },
  { id: 'archived-member-chamara', user: CHAMARA, role: 'ADMIN' },
  { id: 'archived-member-dilini', user: DILINI, role: 'MEMBER' },
];

const ARCHIVED_MEMBERS = ARCHIVED_MEMBER_SEEDS.map((seed) =>
  buildMember(ARCHIVED_TRIP_ID, seed, '2026-04-18T03:00:00.000Z'),
);

interface PostingSeed {
  memberId: string;
  amount: number;
}

interface EventSeed {
  id: string;
  tripId: string;
  type: BusinessEventType;
  notes: string;
  category: string | null;
  amount: number;
  createdAt: string;
  createdBy: TripUser;
  metadata: EventMetadata;
  postings: PostingSeed[];
  refundOfId?: string | null;
  refundedTotal?: number;
  refundOf?: { id: string; type: BusinessEventType; amount: number } | null;
}

function buildEvent(seed: EventSeed): BusinessEvent {
  const postings: EventPosting[] = seed.postings.map((posting, index) => ({
    id: `${seed.id}-posting-${index + 1}`,
    businessEventId: seed.id,
    memberId: posting.memberId,
    amount: posting.amount,
    createdAt: seed.createdAt,
  }));

  return {
    id: seed.id,
    tripId: seed.tripId,
    type: seed.type,
    notes: seed.notes,
    category: seed.category,
    amount: seed.amount,
    createdById: seed.createdBy.id,
    createdAt: seed.createdAt,
    refundOfId: seed.refundOfId ?? null,
    refundedTotal: seed.refundedTotal ?? 0,
    refundOf: seed.refundOf ?? null,
    createdBy: seed.createdBy,
    metadata: seed.metadata,
    postings,
  };
}

const EQUAL_ALL: SplitDto = {
  method: 'EQUAL',
  participantIds: [
    'member-alice',
    'member-bob',
    'member-chamara',
    'member-dilini',
  ],
};

const EXACT_ALL: SplitDto = {
  method: 'EXACT',
  shares: [
    { memberId: 'member-alice', shareOwed: 180000 },
    { memberId: 'member-bob', shareOwed: 180000 },
    { memberId: 'member-chamara', shareOwed: 180000 },
    { memberId: 'member-dilini', shareOwed: 180000 },
  ],
};

const DINNER_ID = 'event-dinner';
const TRAIN_ID = 'event-train';
const STAY_ID = 'event-stay';
const LOAN_ID = 'event-loan';
const SETTLEMENT_ID = 'event-settlement';
const REFUND_ID = 'event-refund';
const ADJUSTMENT_ID = 'event-adjustment';

/**
 * Active trip history, newest first. Dates are chosen relative to FIXED_NOW so
 * `formatDate` renders Today / Yesterday / 2 days ago / 3 days ago / 4 days
 * ago / 5 days ago / 2 Jul.
 *
 * Net balances (derived from postings, sum 0):
 *   Alice +264000, Bob -288000, Chamara +392000, Dilini -368000.
 */
export const ACTIVE_EVENTS: BusinessEvent[] = [
  buildEvent({
    id: REFUND_ID,
    tripId: ACTIVE_TRIP_ID,
    type: 'REFUND',
    notes: 'Partial dinner refund',
    category: 'Food',
    amount: 48000,
    createdAt: '2026-07-10T04:00:00.000Z',
    createdBy: CURRENT_USER,
    refundOfId: DINNER_ID,
    refundOf: { id: DINNER_ID, type: 'SHARED_EXPENSE', amount: 480000 },
    metadata: { refundedOfId: DINNER_ID, refundedAmount: 480000 },
    postings: [
      { memberId: 'member-alice', amount: -36000 },
      { memberId: 'member-bob', amount: 12000 },
      { memberId: 'member-chamara', amount: 12000 },
      { memberId: 'member-dilini', amount: 12000 },
    ],
  }),
  buildEvent({
    id: DINNER_ID,
    tripId: ACTIVE_TRIP_ID,
    type: 'SHARED_EXPENSE',
    notes: 'Dinner at Slightly Chilled Lounge',
    category: 'Food',
    amount: 480000,
    createdAt: '2026-07-09T04:30:00.000Z',
    createdBy: CURRENT_USER,
    refundedTotal: 48000,
    metadata: {
      payers: [{ memberId: 'member-alice', amountPaid: 480000 }],
      split: EQUAL_ALL,
    },
    postings: [
      { memberId: 'member-alice', amount: 360000 },
      { memberId: 'member-bob', amount: -120000 },
      { memberId: 'member-chamara', amount: -120000 },
      { memberId: 'member-dilini', amount: -120000 },
    ],
  }),
  buildEvent({
    id: STAY_ID,
    tripId: ACTIVE_TRIP_ID,
    type: 'SHARED_EXPENSE',
    notes: 'Guesthouse stay in Ella',
    category: 'Stay',
    amount: 720000,
    createdAt: '2026-07-08T08:00:00.000Z',
    createdBy: CHAMARA,
    metadata: {
      payers: [{ memberId: 'member-chamara', amountPaid: 720000 }],
      split: EXACT_ALL,
    },
    postings: [
      { memberId: 'member-alice', amount: -180000 },
      { memberId: 'member-bob', amount: -180000 },
      { memberId: 'member-chamara', amount: 540000 },
      { memberId: 'member-dilini', amount: -180000 },
    ],
  }),
  buildEvent({
    id: TRAIN_ID,
    tripId: ACTIVE_TRIP_ID,
    type: 'SHARED_EXPENSE',
    notes: 'Train tickets to Ella',
    category: 'Transport',
    amount: 160000,
    createdAt: '2026-07-07T06:00:00.000Z',
    createdBy: BOB,
    metadata: {
      payers: [{ memberId: 'member-bob', amountPaid: 160000 }],
      split: EQUAL_ALL,
    },
    postings: [
      { memberId: 'member-alice', amount: -40000 },
      { memberId: 'member-bob', amount: 120000 },
      { memberId: 'member-chamara', amount: -40000 },
      { memberId: 'member-dilini', amount: -40000 },
    ],
  }),
  buildEvent({
    id: LOAN_ID,
    tripId: ACTIVE_TRIP_ID,
    type: 'LOAN',
    notes: 'Loan for river rafting deposit',
    category: 'Activities',
    amount: 200000,
    createdAt: '2026-07-06T09:00:00.000Z',
    createdBy: CURRENT_USER,
    metadata: {
      lenderMemberId: 'member-alice',
      borrowerMemberId: 'member-bob',
    },
    postings: [
      { memberId: 'member-alice', amount: 200000 },
      { memberId: 'member-bob', amount: -200000 },
    ],
  }),
  buildEvent({
    id: SETTLEMENT_ID,
    tripId: ACTIVE_TRIP_ID,
    type: 'SETTLEMENT',
    notes: 'Settlement: Bob to Alice',
    category: null,
    amount: 80000,
    createdAt: '2026-07-05T10:00:00.000Z',
    createdBy: BOB,
    metadata: {
      cashPayerMemberId: 'member-bob',
      cashReceiverMemberId: 'member-alice',
    },
    postings: [
      { memberId: 'member-alice', amount: -80000 },
      { memberId: 'member-bob', amount: 80000 },
    ],
  }),
  buildEvent({
    id: ADJUSTMENT_ID,
    tripId: ACTIVE_TRIP_ID,
    type: 'ADJUSTMENT',
    notes: 'Adjustment for shared cab',
    category: 'Transport',
    amount: 40000,
    createdAt: '2026-07-02T08:00:00.000Z',
    createdBy: CURRENT_USER,
    metadata: {
      allocations: [
        { memberId: 'member-alice', amount: 40000 },
        { memberId: 'member-dilini', amount: -40000 },
      ],
    },
    postings: [
      { memberId: 'member-alice', amount: 40000 },
      { memberId: 'member-dilini', amount: -40000 },
    ],
  }),
];

const ARCHIVED_CABANA_ID = 'archived-event-cabana';
const ARCHIVED_SEAFOOD_ID = 'archived-event-seafood';

export const ARCHIVED_EVENTS: BusinessEvent[] = [
  buildEvent({
    id: ARCHIVED_SEAFOOD_ID,
    tripId: ARCHIVED_TRIP_ID,
    type: 'SHARED_EXPENSE',
    notes: 'Seafood dinner by the fort',
    category: 'Food',
    amount: 200000,
    createdAt: '2026-04-23T12:00:00.000Z',
    createdBy: BOB,
    metadata: {
      payers: [{ memberId: 'archived-member-bob', amountPaid: 200000 }],
      split: {
        method: 'EQUAL',
        participantIds: [
          'archived-member-alice',
          'archived-member-bob',
          'archived-member-chamara',
          'archived-member-dilini',
        ],
      },
    },
    postings: [
      { memberId: 'archived-member-alice', amount: -50000 },
      { memberId: 'archived-member-bob', amount: 150000 },
      { memberId: 'archived-member-chamara', amount: -50000 },
      { memberId: 'archived-member-dilini', amount: -50000 },
    ],
  }),
  buildEvent({
    id: ARCHIVED_CABANA_ID,
    tripId: ARCHIVED_TRIP_ID,
    type: 'SHARED_EXPENSE',
    notes: 'Beach cabana',
    category: 'Stay',
    amount: 420000,
    createdAt: '2026-04-22T08:00:00.000Z',
    createdBy: CURRENT_USER,
    metadata: {
      payers: [{ memberId: 'archived-member-alice', amountPaid: 420000 }],
      split: {
        method: 'EQUAL',
        participantIds: [
          'archived-member-alice',
          'archived-member-bob',
          'archived-member-chamara',
          'archived-member-dilini',
        ],
      },
    },
    postings: [
      { memberId: 'archived-member-alice', amount: 315000 },
      { memberId: 'archived-member-bob', amount: -105000 },
      { memberId: 'archived-member-chamara', amount: -105000 },
      { memberId: 'archived-member-dilini', amount: -105000 },
    ],
  }),
];

export const ACTIVE_TRIP: Trip = {
  id: ACTIVE_TRIP_ID,
  name: 'Kandy → Ella',
  description: 'Hill country long weekend',
  currency: 'LKR',
  status: 'ACTIVE',
  createdAt: '2026-06-28T04:30:00.000Z',
  createdById: CURRENT_USER.id,
  members: ACTIVE_MEMBERS,
  _count: { businessEvents: ACTIVE_EVENTS.length },
};

export const SECOND_TRIP: Trip = {
  id: SECOND_TRIP_ID,
  name: 'Nuwara Eliya Retreat',
  description: 'Tea country escape',
  currency: 'LKR',
  status: 'ACTIVE',
  createdAt: '2026-06-15T05:00:00.000Z',
  createdById: CURRENT_USER.id,
  members: SECOND_MEMBERS,
  _count: { businessEvents: 3 },
};

export const ARCHIVED_TRIP: Trip = {
  id: ARCHIVED_TRIP_ID,
  name: 'Galle Coast Escape',
  description: 'Surf weekend by the fort',
  currency: 'LKR',
  status: 'ARCHIVED',
  createdAt: '2026-04-18T03:00:00.000Z',
  createdById: CURRENT_USER.id,
  members: ARCHIVED_MEMBERS,
  _count: { businessEvents: ARCHIVED_EVENTS.length },
};

export const TRIPS: Trip[] = [ACTIVE_TRIP, SECOND_TRIP, ARCHIVED_TRIP];

function deriveBalances(
  tripId: string,
  members: TripMember[],
  events: BusinessEvent[],
): TripBalancesResponse {
  const totals = new Map<string, number>(members.map((m) => [m.id, 0]));
  for (const event of events) {
    for (const posting of event.postings ?? []) {
      totals.set(
        posting.memberId,
        (totals.get(posting.memberId) ?? 0) + posting.amount,
      );
    }
  }

  const balances: MemberBalanceDto[] = members.map((member) => ({
    memberId: member.id,
    userId: member.userId,
    userName: member.user.name,
    userEmail: member.user.email,
    role: member.role,
    balance: totals.get(member.id) ?? 0,
  }));
  const totalSum = balances.reduce((sum, balance) => sum + balance.balance, 0);
  return { tripId, totalSum, balances };
}

export const ACTIVE_BALANCES: TripBalancesResponse = deriveBalances(
  ACTIVE_TRIP_ID,
  ACTIVE_MEMBERS,
  ACTIVE_EVENTS,
);

export const ARCHIVED_BALANCES: TripBalancesResponse = deriveBalances(
  ARCHIVED_TRIP_ID,
  ARCHIVED_MEMBERS,
  ARCHIVED_EVENTS,
);

export const ACTIVE_SUMMARY: TripSummaryResponse = {
  tripId: ACTIVE_TRIP_ID,
  totalSpent: 1312000,
  categories: [
    { category: 'Stay', amount: 720000 },
    { category: 'Food', amount: 432000 },
    { category: 'Transport', amount: 160000 },
  ],
  recentEvents: ACTIVE_EVENTS.slice(0, 5),
};

export const ARCHIVED_SUMMARY: TripSummaryResponse = {
  tripId: ARCHIVED_TRIP_ID,
  totalSpent: 620000,
  categories: [
    { category: 'Stay', amount: 420000 },
    { category: 'Food', amount: 200000 },
  ],
  recentEvents: ARCHIVED_EVENTS,
};

export const ACTIVE_SUGGESTIONS: SuggestedSettlement[] = [
  {
    fromMemberId: 'member-dilini',
    fromMemberName: 'Dilini Jayawardene',
    toMemberId: 'member-chamara',
    toMemberName: 'Chamara Silva',
    amount: 368000,
  },
  {
    fromMemberId: 'member-bob',
    fromMemberName: 'Bob Fernando',
    toMemberId: 'member-chamara',
    toMemberName: 'Chamara Silva',
    amount: 24000,
  },
  {
    fromMemberId: 'member-bob',
    fromMemberName: 'Bob Fernando',
    toMemberId: 'member-alice',
    toMemberName: 'Alice Perera',
    amount: 264000,
  },
];

export const ACTIVE_SUGGESTIONS_RESPONSE: SettlementSuggestionsResponse = {
  tripId: ACTIVE_TRIP_ID,
  suggestedSettlements: ACTIVE_SUGGESTIONS,
};

export const ARCHIVED_SUGGESTIONS_RESPONSE: SettlementSuggestionsResponse = {
  tripId: ARCHIVED_TRIP_ID,
  suggestedSettlements: [],
};

export const ACTIVE_EVENTS_PAGE: Paginated<BusinessEvent> = {
  items: ACTIVE_EVENTS,
  page: 1,
  pageSize: 50,
  total: ACTIVE_EVENTS.length,
  totalPages: 1,
};

export const ARCHIVED_EVENTS_PAGE: Paginated<BusinessEvent> = {
  items: ARCHIVED_EVENTS,
  page: 1,
  pageSize: 50,
  total: ARCHIVED_EVENTS.length,
  totalPages: 1,
};

export const SECOND_EVENTS_PAGE: Paginated<BusinessEvent> = {
  items: [],
  page: 1,
  pageSize: 50,
  total: 0,
  totalPages: 0,
};

export interface RawMemberLedgerEntry extends Omit<MemberLedgerEntry, 'entryId'> {
  postingId: string;
}

export interface RawMemberLedgerResponse
  extends Omit<MemberLedgerResponse, 'items'> {
  items: RawMemberLedgerEntry[];
}

/**
 * Mirrors the backend ledger API: newest-first postings with running balances
 * computed chronologically up to and including each posting. The client maps
 * `postingId` to its UI-neutral `entryId`.
 */
export function buildMemberLedger(
  members: TripMember[],
  events: BusinessEvent[],
  memberId: string,
): RawMemberLedgerResponse {
  const member = members.find((m) => m.id === memberId);
  if (!member) {
    throw new Error(`Unknown fixture member: ${memberId}`);
  }

  const matching: { event: BusinessEvent; posting: EventPosting }[] = [];
  for (const event of events) {
    for (const posting of event.postings ?? []) {
      if (posting.memberId === memberId) {
        matching.push({ event, posting });
      }
    }
  }

  const chronological = [...matching].sort(
    (a, b) =>
      a.event.createdAt.localeCompare(b.event.createdAt) ||
      a.posting.id.localeCompare(b.posting.id),
  );
  const runningByPosting = new Map<string, number>();
  let runningBalance = 0;
  for (const item of chronological) {
    runningBalance += item.posting.amount;
    runningByPosting.set(item.posting.id, runningBalance);
  }

  const newestFirst = [...matching].sort(
    (a, b) =>
      b.event.createdAt.localeCompare(a.event.createdAt) ||
      b.posting.id.localeCompare(a.posting.id),
  );

  const items: RawMemberLedgerEntry[] = newestFirst.map(
    ({ event, posting }) => ({
      postingId: posting.id,
      amount: posting.amount,
      createdAt: posting.createdAt,
      runningBalance: runningByPosting.get(posting.id) ?? 0,
      businessEvent: {
        id: event.id,
        type: event.type,
        notes: event.notes,
        category: event.category,
        amount: event.amount,
        createdAt: event.createdAt,
        createdById: event.createdById,
        createdBy: event.createdBy ?? CURRENT_USER,
        refundOfId: event.refundOfId,
      },
    }),
  );

  return {
    memberId: member.id,
    userName: member.user.name,
    currentBalance: runningBalance,
    page: 1,
    pageSize: 50,
    total: items.length,
    totalPages: items.length > 0 ? 1 : 0,
    items,
  };
}

export const SECURITY_QUESTIONS: SecurityQuestion[] = [
  { id: 'sq-1', question: 'In which city were you born?' },
  { id: 'sq-2', question: 'What was the name of your first pet?' },
];

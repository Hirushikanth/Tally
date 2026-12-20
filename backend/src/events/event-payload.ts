import { BusinessEventType, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';

/** Shared event payload shape used by event list/detail and trip summary recent events. */
export const EVENT_PAYLOAD_INCLUDE = {
  postings: {
    include: {
      member: {
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  },
  createdBy: { select: { id: true, name: true, email: true } },
  refundOf: { select: { id: true, type: true, amount: true } },
} satisfies Prisma.BusinessEventInclude;

export type EventPayload = Prisma.BusinessEventGetPayload<{
  include: typeof EVENT_PAYLOAD_INCLUDE;
}>;

export type EventPayloadWithRefundedTotal = EventPayload & {
  refundedTotal: number;
};

/**
 * Compact event-list row shape: every field used by list row rendering plus
 * refunded totals, omitting full postings (and their member/user duplication)
 * and large display metadata. Full detail remains on GET /events/:id.
 */
export const COMPACT_EVENT_PAYLOAD_SELECT = {
  id: true,
  tripId: true,
  type: true,
  notes: true,
  category: true,
  amount: true,
  createdById: true,
  createdAt: true,
  refundOfId: true,
  createdBy: { select: { id: true, name: true, email: true } },
  refundOf: { select: { id: true, type: true, amount: true } },
} satisfies Prisma.BusinessEventSelect;

export type CompactEventPayload = Prisma.BusinessEventGetPayload<{
  select: typeof COMPACT_EVENT_PAYLOAD_SELECT;
}>;

export type CompactEventPayloadWithRefundedTotal = CompactEventPayload & {
  refundedTotal: number;
};

/**
 * Attach the cumulative refunded amount to each returned event using a single
 * grouped query over the page's event IDs (never N+1).
 */
export async function attachRefundedTotals<T extends { id: string }>(
  prisma: PrismaService,
  events: T[],
): Promise<Array<T & { refundedTotal: number }>> {
  if (events.length === 0) return [];

  const totals = await prisma.businessEvent.groupBy({
    by: ['refundOfId'],
    where: {
      type: BusinessEventType.REFUND,
      refundOfId: { in: events.map((event) => event.id) },
    },
    _sum: { amount: true },
  });

  const refundedByEventId = new Map<string, number>();
  for (const row of totals) {
    if (row.refundOfId) {
      refundedByEventId.set(row.refundOfId, row._sum.amount ?? 0);
    }
  }

  return events.map((event) => ({
    ...event,
    refundedTotal: refundedByEventId.get(event.id) ?? 0,
  }));
}

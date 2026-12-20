import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { MemberRole, Prisma, TripStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  attachRefundedTotals,
  EVENT_PAYLOAD_INCLUDE,
} from '../events/event-payload';
import { CreateTripDto } from './trips.dto';
import { summarizeCategoryTotals } from './trip-summary';
import { COMPACT_VIEW } from '../common/constants';

const SUMMARY_RECENT_EVENTS_LIMIT = 5;

@Injectable()
export class TripsService {
  constructor(private readonly prisma: PrismaService) {}

  async createTrip(userId: string, dto: CreateTripDto) {
    const trip = await this.prisma.trip.create({
      data: {
        name: dto.name,
        description: dto.description,
        currency: dto.currency ?? 'LKR',
        createdById: userId,
        members: {
          create: {
            userId,
            role: MemberRole.OWNER,
          },
        },
      },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, email: true } } },
        },
      },
    });
    return trip;
  }

  async findUserTrips(userId: string, view?: typeof COMPACT_VIEW) {
    if (view === COMPACT_VIEW) {
      const trips = await this.prisma.trip.findMany({
        where: {
          members: {
            some: {
              userId,
              leftAt: null,
            },
          },
        },
        select: {
          id: true,
          name: true,
          description: true,
          currency: true,
          status: true,
          createdAt: true,
          createdById: true,
          _count: {
            select: {
              members: { where: { leftAt: null } },
              businessEvents: true,
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      return trips.map((trip) => ({
        id: trip.id,
        name: trip.name,
        description: trip.description,
        currency: trip.currency,
        status: trip.status,
        createdAt: trip.createdAt,
        createdById: trip.createdById,
        memberCount: trip._count.members,
        activityCount: trip._count.businessEvents,
      }));
    }

    return this.prisma.trip.findMany({
      where: {
        members: {
          some: {
            userId,
            leftAt: null,
          },
        },
      },
      include: {
        members: {
          where: { leftAt: null },
          include: { user: { select: { id: true, name: true, email: true } } },
        },
        _count: { select: { businessEvents: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async findTripById(tripId: string, userId: string) {
    const membership = await this.prisma.member.findUnique({
      where: { tripId_userId: { tripId, userId } },
    });
    if (!membership || membership.leftAt !== null) {
      throw new NotFoundException('Trip not found');
    }

    return this.prisma.trip.findUniqueOrThrow({
      where: { id: tripId },
      include: {
        members: {
          where: { leftAt: null },
          include: { user: { select: { id: true, name: true, email: true } } },
        },
        _count: { select: { businessEvents: true } },
      },
    });
  }

  async getTripSummary(tripId: string) {
    const [categoryTotals, recentEvents] = await Promise.all([
      // Set-based signed category aggregate: only SHARED_EXPENSE adds positive
      // minor units; only REFUNDs of a SHARED_EXPENSE subtract (using the
      // refund's own category first, then the original source category).
      // Non-spending event types (LOAN/REPAYMENT/SETTLEMENT/ADJUSTMENT) never
      // enter this read, and raw categories are grouped here before the
      // existing JS normalization/merge/sort/drop-then-sum finalization.
      this.prisma.$queryRaw<
        Array<{ category: string | null; amount: bigint }>
      >(Prisma.sql`
        WITH "spending" AS MATERIALIZED (
          SELECT
            e."id" AS "id",
            e."type" AS "type",
            e."amount" AS "amount",
            e."category" AS "category",
            e."refundOfId" AS "refundOfId"
          FROM "BusinessEvent" e
          WHERE e."tripId" = ${tripId}
            AND e."type" IN ('SHARED_EXPENSE', 'REFUND')
            AND e."amount" > 0
        )
        SELECT
          "category",
          SUM("amount")::bigint AS "amount"
        FROM (
          SELECT
            s."category" AS "category",
            s."amount"::bigint AS "amount"
          FROM "spending" s
          WHERE s."type" = 'SHARED_EXPENSE'
          UNION ALL
          SELECT
            COALESCE(r."category", source."category") AS "category",
            -(r."amount"::bigint) AS "amount"
          FROM "spending" r
          JOIN "BusinessEvent" source ON source."id" = r."refundOfId"
          WHERE r."type" = 'REFUND'
            AND source."type" = 'SHARED_EXPENSE'
        ) totals
        GROUP BY "category"
      `),
      this.prisma.businessEvent.findMany({
        where: { tripId },
        include: EVENT_PAYLOAD_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: SUMMARY_RECENT_EVENTS_LIMIT,
      }),
    ]);

    const { totalSpent, categories } = summarizeCategoryTotals(categoryTotals);
    const recentEventsWithRefundedTotals = await attachRefundedTotals(
      this.prisma,
      recentEvents,
    );

    return {
      tripId,
      totalSpent,
      categories,
      recentEvents: recentEventsWithRefundedTotals,
    };
  }

  async archiveTrip(tripId: string, userId: string) {
    const membership = await this.prisma.member.findUnique({
      where: { tripId_userId: { tripId, userId } },
    });

    if (!membership || membership.role !== MemberRole.OWNER) {
      throw new ForbiddenException('Only the trip OWNER can archive a trip');
    }

    return this.prisma.trip.update({
      where: { id: tripId },
      data: { status: TripStatus.ARCHIVED },
    });
  }
}

import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { MemberRole, TripStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  attachRefundedTotals,
  EVENT_PAYLOAD_INCLUDE,
} from '../events/event-payload';
import { CreateTripDto } from './trips.dto';
import { summarizeSpending } from './trip-summary';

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

  async findUserTrips(userId: string) {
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
    const [spendingEvents, recentEvents] = await Promise.all([
      this.prisma.businessEvent.findMany({
        where: { tripId },
        select: {
          id: true,
          type: true,
          amount: true,
          category: true,
          refundOfId: true,
          refundOf: {
            select: { id: true, type: true, amount: true, category: true },
          },
        },
      }),
      this.prisma.businessEvent.findMany({
        where: { tripId },
        include: EVENT_PAYLOAD_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: SUMMARY_RECENT_EVENTS_LIMIT,
      }),
    ]);

    const { totalSpent, categories } = summarizeSpending(spendingEvents);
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

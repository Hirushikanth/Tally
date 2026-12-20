import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { BusinessEventType } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { resolvePagination, paginate } from '../common/pagination/paginate';
import { EventsRepository } from './events.repository';
import {
  attachRefundedTotals,
  COMPACT_EVENT_PAYLOAD_SELECT,
  EVENT_PAYLOAD_INCLUDE,
} from './event-payload';
import { COMPACT_VIEW } from '../common/constants';
import { assertTripWritable } from '../trips/trip-writable';
import {
  computeSharedExpensePostings,
  computeLoanPostings,
  computeCashMovementPostings,
  computeRefundPostings,
  computeAdjustmentPostings,
  SharedExpenseInput,
} from '../posting-engine/posting-engine';
import {
  CreateSharedExpenseDto,
  CreateLoanDto,
  CreateCashMovementDto,
  CreateRefundDto,
  CreateAdjustmentDto,
  ListEventsQueryDto,
} from './dto/events.dto';

export const REFUNDABLE_SOURCE_TYPES: readonly BusinessEventType[] = [
  BusinessEventType.SHARED_EXPENSE,
  BusinessEventType.LOAN,
];

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsRepository: EventsRepository,
  ) {}

  private async validateMembersInTrip(tripId: string, memberIds: string[]) {
    const uniqueIds = Array.from(new Set(memberIds));
    const count = await this.prisma.member.count({
      where: {
        tripId,
        id: { in: uniqueIds },
        leftAt: null,
      },
    });

    if (count !== uniqueIds.length) {
      throw new BadRequestException(
        'One or more member IDs do not belong to active members of this trip',
      );
    }
  }

  async createSharedExpense(
    tripId: string,
    createdByUserId: string,
    dto: CreateSharedExpenseDto,
  ) {
    await assertTripWritable(this.prisma, tripId);

    // Collect member IDs from payers and split payload for membership validation
    const payerMemberIds = dto.payers.map((p) => p.memberId);
    let participantMemberIds: string[] = [];
    const splitPayload = dto.split as SharedExpenseInput['split'];

    if (splitPayload.method === 'EQUAL') {
      participantMemberIds = splitPayload.participantIds ?? [];
    } else if ('shares' in splitPayload && Array.isArray(splitPayload.shares)) {
      participantMemberIds = splitPayload.shares.map((s) => s.memberId);
    }

    await this.validateMembersInTrip(tripId, [
      ...payerMemberIds,
      ...participantMemberIds,
    ]);

    // Financial facts strictly separated from human metadata
    const input = {
      totalAmount: dto.amount,
      payers: dto.payers.map((p) => ({
        memberId: p.memberId,
        amountPaid: p.amountPaid,
      })),
      split: splitPayload,
    } as SharedExpenseInput;

    const postings = computeSharedExpensePostings(input);

    return this.eventsRepository.saveEvent({
      tripId,
      type: BusinessEventType.SHARED_EXPENSE,
      metadata: {
        amount: dto.amount,
        createdById: createdByUserId,
        notes: dto.notes,
        category: dto.category,
      },
      // Human-facing "what happened": who paid how much, and how it split.
      // Display metadata only — the Posting journal remains the accounting truth.
      details: {
        payers: dto.payers.map((p) => ({
          memberId: p.memberId,
          amountPaid: p.amountPaid,
        })),
        split: splitPayload,
      },
      postings,
    });
  }

  async createLoan(
    tripId: string,
    createdByUserId: string,
    dto: CreateLoanDto,
  ) {
    await assertTripWritable(this.prisma, tripId);

    await this.validateMembersInTrip(tripId, [
      dto.lenderMemberId,
      dto.borrowerMemberId,
    ]);

    const postings = computeLoanPostings({
      lenderId: dto.lenderMemberId,
      borrowerId: dto.borrowerMemberId,
      amount: dto.amount,
    });

    return this.eventsRepository.saveEvent({
      tripId,
      type: BusinessEventType.LOAN,
      metadata: {
        amount: dto.amount,
        createdById: createdByUserId,
        notes: dto.notes,
        category: dto.category,
      },
      details: {
        lenderMemberId: dto.lenderMemberId,
        borrowerMemberId: dto.borrowerMemberId,
      },
      postings,
    });
  }

  async createCashMovement(
    tripId: string,
    createdByUserId: string,
    dto: CreateCashMovementDto,
  ) {
    await assertTripWritable(this.prisma, tripId);

    await this.validateMembersInTrip(tripId, [
      dto.cashPayerMemberId,
      dto.cashReceiverMemberId,
    ]);

    const postings = computeCashMovementPostings({
      cashPayerId: dto.cashPayerMemberId,
      cashReceiverId: dto.cashReceiverMemberId,
      amount: dto.amount,
    });

    return this.eventsRepository.saveEvent({
      tripId,
      type: dto.type,
      metadata: {
        amount: dto.amount,
        createdById: createdByUserId,
        notes: dto.notes,
        category: dto.category,
      },
      details: {
        cashPayerMemberId: dto.cashPayerMemberId,
        cashReceiverMemberId: dto.cashReceiverMemberId,
      },
      postings,
    });
  }

  async createRefund(
    tripId: string,
    createdByUserId: string,
    dto: CreateRefundDto,
  ) {
    await assertTripWritable(this.prisma, tripId);

    const originalEvent =
      await this.eventsRepository.findOriginalEventForRefund(dto.refundOfId);

    if (!originalEvent || originalEvent.tripId !== tripId) {
      throw new NotFoundException(
        `Original business event ${dto.refundOfId} not found in this trip`,
      );
    }

    if (!REFUNDABLE_SOURCE_TYPES.includes(originalEvent.type)) {
      throw new BadRequestException(
        'Refunds are only allowed for SHARED_EXPENSE or LOAN events',
      );
    }

    const postings = computeRefundPostings({
      refundAmount: dto.refundAmount,
      originalAmount: originalEvent.amount,
      originalPostings: originalEvent.postings.map((p) => ({
        memberId: p.memberId,
        amount: p.amount,
      })),
    });

    const refundedTotal = await this.eventsRepository.getRefundedTotal(
      dto.refundOfId,
    );
    if (refundedTotal + dto.refundAmount > originalEvent.amount) {
      throw new BadRequestException(
        `Cumulative refunds cannot exceed the original event amount (${originalEvent.amount})`,
      );
    }

    return this.eventsRepository.saveEvent({
      tripId,
      type: BusinessEventType.REFUND,
      metadata: {
        amount: dto.refundAmount,
        createdById: createdByUserId,
        notes: dto.notes,
        category: dto.category,
        refundOfId: dto.refundOfId,
      },
      details: {
        refundedOfId: dto.refundOfId,
        refundedAmount: originalEvent.amount,
      },
      postings,
    });
  }

  async createAdjustment(
    tripId: string,
    createdByUserId: string,
    dto: CreateAdjustmentDto,
  ) {
    await assertTripWritable(this.prisma, tripId);

    const postingMemberIds = dto.postings.map((p) => p.memberId);
    await this.validateMembersInTrip(tripId, postingMemberIds);

    const postings = computeAdjustmentPostings({
      postings: dto.postings,
    });
    const derivedAmount = postings.reduce(
      (total, posting) => (posting.amount > 0 ? total + posting.amount : total),
      0,
    );

    return this.eventsRepository.saveEvent({
      tripId,
      type: BusinessEventType.ADJUSTMENT,
      metadata: {
        amount: derivedAmount,
        createdById: createdByUserId,
        notes: dto.notes,
        category: dto.category,
      },
      details: {
        allocations: dto.postings.map((p) => ({
          memberId: p.memberId,
          amount: p.amount,
        })),
      },
      postings,
    });
  }

  async findTripEvents(tripId: string, query: ListEventsQueryDto = {}) {
    const { page, pageSize, skip } = resolvePagination(query);
    if (query.view === COMPACT_VIEW) {
      const [total, compactItems] = await Promise.all([
        this.prisma.businessEvent.count({ where: { tripId } }),
        this.prisma.businessEvent.findMany({
          where: { tripId },
          select: COMPACT_EVENT_PAYLOAD_SELECT,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: pageSize,
        }),
      ]);

      const compactItemsWithRefundedTotals = await attachRefundedTotals(
        this.prisma,
        compactItems,
      );

      return paginate(
        compactItemsWithRefundedTotals,
        total,
        page,
        pageSize,
      );
    }

    const [total, items] = await Promise.all([
      this.prisma.businessEvent.count({ where: { tripId } }),
      this.prisma.businessEvent.findMany({
        where: { tripId },
        include: EVENT_PAYLOAD_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: pageSize,
      }),
    ]);

    const itemsWithRefundedTotals = await attachRefundedTotals(
      this.prisma,
      items,
    );

    return paginate(itemsWithRefundedTotals, total, page, pageSize);
  }

  async findEventById(tripId: string, eventId: string) {
    const event = await this.prisma.businessEvent.findFirst({
      where: { id: eventId, tripId },
      include: EVENT_PAYLOAD_INCLUDE,
    });

    if (!event) {
      throw new NotFoundException(`Event ${eventId} not found in this trip`);
    }

    const refundedTotal = await this.eventsRepository.getRefundedTotal(
      event.id,
    );

    return { ...event, refundedTotal };
  }
}

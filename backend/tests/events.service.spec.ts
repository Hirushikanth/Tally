import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BusinessEventType, TripStatus } from '@prisma/client';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { SplitMethod } from '../src/events/dto/events.dto';
import { EventsRepository } from '../src/events/events.repository';
import { EventsService } from '../src/events/events.service';

describe('EventsService — refund rules and same-trip validation', () => {
  let service: EventsService;
  let mockPrisma: any;
  let mockRepository: any;

  const sourceEvent = (overrides: Record<string, unknown> = {}) => ({
    id: 'source-1',
    tripId: 'trip-1',
    type: BusinessEventType.SHARED_EXPENSE,
    amount: 1000,
    postings: [
      { memberId: 'member-1', amount: 1000 },
      { memberId: 'member-2', amount: -1000 },
    ],
    ...overrides,
  });

  beforeEach(() => {
    mockPrisma = {
      trip: {
        findUnique: jest.fn().mockResolvedValue({ status: TripStatus.ACTIVE }),
      },
      member: {
        count: jest.fn().mockResolvedValue(2),
      },
    };
    mockRepository = {
      findOriginalEventForRefund: jest.fn().mockResolvedValue(sourceEvent()),
      getRefundedTotal: jest.fn().mockResolvedValue(0),
      saveEvent: jest.fn().mockImplementation(async (params) => ({
        id: 'saved-event',
        ...params,
      })),
    };

    service = new EventsService(
      mockPrisma as unknown as PrismaService,
      mockRepository as unknown as EventsRepository,
    );
  });

  describe('createRefund', () => {
    it.each([
      BusinessEventType.REPAYMENT,
      BusinessEventType.SETTLEMENT,
      BusinessEventType.ADJUSTMENT,
      BusinessEventType.REFUND,
    ])('rejects refund of disallowed source type %s', async (type) => {
      mockRepository.findOriginalEventForRefund.mockResolvedValue(
        sourceEvent({ type }),
      );

      await expect(
        service.createRefund('trip-1', 'user-1', {
          refundOfId: 'source-1',
          refundAmount: 100,
        }),
      ).rejects.toThrow(
        new BadRequestException(
          'Refunds are only allowed for SHARED_EXPENSE or LOAN events',
        ),
      );
      expect(mockRepository.saveEvent).not.toHaveBeenCalled();
    });

    it.each([BusinessEventType.SHARED_EXPENSE, BusinessEventType.LOAN])(
      'allows refund of %s source within the cumulative cap',
      async (type) => {
        mockRepository.findOriginalEventForRefund.mockResolvedValue(
          sourceEvent({ type }),
        );

        await expect(
          service.createRefund('trip-1', 'user-1', {
            refundOfId: 'source-1',
            refundAmount: 200,
          }),
        ).resolves.toBeDefined();
        expect(mockRepository.saveEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            tripId: 'trip-1',
            type: BusinessEventType.REFUND,
            metadata: expect.objectContaining({
              amount: 200,
              refundOfId: 'source-1',
            }),
          }),
        );
      },
    );

    it('rejects a missing or cross-trip refund source', async () => {
      mockRepository.findOriginalEventForRefund.mockResolvedValueOnce(null);
      await expect(
        service.createRefund('trip-1', 'user-1', {
          refundOfId: 'missing',
          refundAmount: 100,
        }),
      ).rejects.toThrow(NotFoundException);

      mockRepository.findOriginalEventForRefund.mockResolvedValueOnce(
        sourceEvent({ tripId: 'trip-2' }),
      );
      await expect(
        service.createRefund('trip-1', 'user-1', {
          refundOfId: 'source-1',
          refundAmount: 100,
        }),
      ).rejects.toThrow(NotFoundException);
      expect(mockRepository.saveEvent).not.toHaveBeenCalled();
    });

    it('rejects refunds that would exceed the cumulative source amount', async () => {
      mockRepository.getRefundedTotal.mockResolvedValue(800);

      await expect(
        service.createRefund('trip-1', 'user-1', {
          refundOfId: 'source-1',
          refundAmount: 201,
        }),
      ).rejects.toThrow(
        new BadRequestException(
          'Cumulative refunds cannot exceed the original event amount (1000)',
        ),
      );
      expect(mockRepository.getRefundedTotal).toHaveBeenCalledWith('source-1');
      expect(mockRepository.saveEvent).not.toHaveBeenCalled();
    });

    it('allows a refund that brings the cumulative total exactly to the source amount', async () => {
      mockRepository.getRefundedTotal.mockResolvedValue(800);

      await expect(
        service.createRefund('trip-1', 'user-1', {
          refundOfId: 'source-1',
          refundAmount: 200,
        }),
      ).resolves.toBeDefined();
      expect(mockRepository.saveEvent).toHaveBeenCalledTimes(1);
    });
  });

  describe('same-trip posting member validation', () => {
    it('rejects a shared-expense posting member from another trip', async () => {
      mockPrisma.member.count.mockResolvedValue(1);

      await expect(
        service.createSharedExpense('trip-1', 'user-1', {
          amount: 1000,
          payers: [{ memberId: 'member-1', amountPaid: 1000 }],
          split: {
            method: SplitMethod.EQUAL,
            participantIds: ['member-1', 'foreign-member'],
          },
        }),
      ).rejects.toThrow(BadRequestException);

      expect(mockPrisma.member.count).toHaveBeenCalledWith({
        where: {
          tripId: 'trip-1',
          id: { in: ['member-1', 'foreign-member'] },
          leftAt: null,
        },
      });
      expect(mockRepository.saveEvent).not.toHaveBeenCalled();
    });

    it('rejects a loan posting member from another trip', async () => {
      mockPrisma.member.count.mockResolvedValue(1);

      await expect(
        service.createLoan('trip-1', 'user-1', {
          lenderMemberId: 'member-1',
          borrowerMemberId: 'foreign-member',
          amount: 1000,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockRepository.saveEvent).not.toHaveBeenCalled();
    });
  });

  describe('createAdjustment amount derivation', () => {
    it('derives metadata.amount from the total positive posting movement', async () => {
      mockPrisma.member.count.mockResolvedValue(3);

      await expect(
        service.createAdjustment('trip-1', 'user-1', {
          postings: [
            { memberId: 'member-1', amount: 900 },
            { memberId: 'member-2', amount: 600 },
            { memberId: 'member-3', amount: -1500 },
          ],
          notes: 'Correction',
        }),
      ).resolves.toBeDefined();

      expect(mockRepository.saveEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          tripId: 'trip-1',
          type: BusinessEventType.ADJUSTMENT,
          metadata: expect.objectContaining({
            amount: 1500,
            createdById: 'user-1',
            notes: 'Correction',
          }),
          postings: [
            { memberId: 'member-1', amount: 900 },
            { memberId: 'member-2', amount: 600 },
            { memberId: 'member-3', amount: -1500 },
          ],
        }),
      );
    });

    it('ignores any extra caller-supplied amount and stores the derived amount', async () => {
      mockPrisma.member.count.mockResolvedValue(2);

      await expect(
        service.createAdjustment('trip-1', 'user-1', {
          amount: 9999,
          postings: [
            { memberId: 'member-1', amount: 500 },
            { memberId: 'member-2', amount: -500 },
          ],
        } as any),
      ).resolves.toBeDefined();

      expect(mockRepository.saveEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({ amount: 500 }),
        }),
      );
    });

    it('still rejects adjustment postings that do not sum to zero', async () => {
      mockPrisma.member.count.mockResolvedValue(2);

      await expect(
        service.createAdjustment('trip-1', 'user-1', {
          postings: [
            { memberId: 'member-1', amount: 500 },
            { memberId: 'member-2', amount: -400 },
          ],
        }),
      ).rejects.toThrow(/do not balance/i);
      expect(mockRepository.saveEvent).not.toHaveBeenCalled();
    });
  });

  describe('findTripEvents', () => {
    it('orders by createdAt DESC then id DESC for deterministic pagination', async () => {
      const groupBy = jest.fn().mockResolvedValue([]);
      mockPrisma.businessEvent = {
        count: jest.fn().mockResolvedValue(2),
        findMany: jest.fn().mockResolvedValue([{ id: 'event-b' }]),
        groupBy,
      };

      const result = await service.findTripEvents('trip-1', {
        page: 1,
        pageSize: 1,
      });

      expect(mockPrisma.businessEvent.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tripId: 'trip-1' },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: 0,
          take: 1,
        }),
      );
      expect(groupBy).toHaveBeenCalledTimes(1);
      expect(groupBy).toHaveBeenCalledWith({
        by: ['refundOfId'],
        where: {
          type: BusinessEventType.REFUND,
          refundOfId: { in: ['event-b'] },
        },
        _sum: { amount: true },
      });
      expect(result.total).toBe(2);
      expect(result.items).toEqual([{ id: 'event-b', refundedTotal: 0 }]);
    });

    it('attaches cumulative refunded totals in one batched query per page', async () => {
      const groupBy = jest
        .fn()
        .mockResolvedValue([{ refundOfId: 'event-a', _sum: { amount: 1500 } }]);
      mockPrisma.businessEvent = {
        count: jest.fn().mockResolvedValue(2),
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'event-a' }, { id: 'event-b' }]),
        groupBy,
      };

      const result = await service.findTripEvents('trip-1');

      expect(groupBy).toHaveBeenCalledTimes(1);
      expect(groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            type: BusinessEventType.REFUND,
            refundOfId: { in: ['event-a', 'event-b'] },
          },
        }),
      );
      expect(result.items).toEqual([
        { id: 'event-a', refundedTotal: 1500 },
        { id: 'event-b', refundedTotal: 0 },
      ]);
    });

    it('skips the refund lookup for an empty page', async () => {
      const groupBy = jest.fn();
      mockPrisma.businessEvent = {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        groupBy,
      };

      const result = await service.findTripEvents('trip-1');

      expect(groupBy).not.toHaveBeenCalled();
      expect(result.items).toEqual([]);
    });
  });

  describe('findEventById', () => {
    it('attaches the event refunded total from the aggregate query', async () => {
      mockPrisma.businessEvent = {
        findFirst: jest.fn().mockResolvedValue({ id: 'event-1' }),
      };
      mockRepository.getRefundedTotal.mockResolvedValue(400);

      const result = await service.findEventById('trip-1', 'event-1');

      expect(mockPrisma.businessEvent.findFirst).toHaveBeenCalledWith({
        where: { id: 'event-1', tripId: 'trip-1' },
        include: expect.any(Object),
      });
      expect(mockRepository.getRefundedTotal).toHaveBeenCalledWith('event-1');
      expect(result).toEqual({ id: 'event-1', refundedTotal: 400 });
    });
  });
});

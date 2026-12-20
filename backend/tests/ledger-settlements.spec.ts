import { NotFoundException } from '@nestjs/common';
import { MemberRole } from '@prisma/client';
import { PrismaService } from '../src/common/prisma/prisma.service';
import {
  LedgerService,
  MemberBalanceDto,
} from '../src/ledger/ledger.service';
import { SettlementSuggestionService } from '../src/settlements/settlement-suggestion.service';

describe('Phase 5 — Read Path & Debt Simplification', () => {
  describe('SettlementSuggestionService (Debt Simplification Engine)', () => {
    let service: SettlementSuggestionService;

    beforeEach(() => {
      service = new SettlementSuggestionService();
    });

    it('simplifies a 2-person debt (A owes B $50)', () => {
      const balances: MemberBalanceDto[] = [
        {
          memberId: 'm1',
          userId: 'u1',
          userName: 'Alice',
          userEmail: 'alice@example.com',
          role: MemberRole.MEMBER,
          balance: -5000, // Owes 50.00
        },
        {
          memberId: 'm2',
          userId: 'u2',
          userName: 'Bob',
          userEmail: 'bob@example.com',
          role: MemberRole.MEMBER,
          balance: 5000, // Should receive 50.00
        },
      ];

      const suggestions = service.computeSuggestedSettlements(balances);

      expect(suggestions).toHaveLength(1);
      expect(suggestions[0]).toEqual({
        fromMemberId: 'm1',
        fromMemberName: 'Alice',
        toMemberId: 'm2',
        toMemberName: 'Bob',
        amount: 5000,
      });
    });

    it('simplifies a 3-person chain debt (A: -30, B: -20, C: +50)', () => {
      const balances: MemberBalanceDto[] = [
        {
          memberId: 'm1',
          userId: 'u1',
          userName: 'Alice',
          userEmail: 'alice@example.com',
          role: MemberRole.MEMBER,
          balance: -3000,
        },
        {
          memberId: 'm2',
          userId: 'u2',
          userName: 'Bob',
          userEmail: 'bob@example.com',
          role: MemberRole.MEMBER,
          balance: -2000,
        },
        {
          memberId: 'm3',
          userId: 'u3',
          userName: 'Charlie',
          userEmail: 'charlie@example.com',
          role: MemberRole.MEMBER,
          balance: 5000,
        },
      ];

      const suggestions = service.computeSuggestedSettlements(balances);

      expect(suggestions).toHaveLength(2);

      const totalSuggested = suggestions.reduce((sum, s) => sum + s.amount, 0);
      expect(totalSuggested).toBe(5000);

      expect(suggestions).toContainEqual({
        fromMemberId: 'm1',
        fromMemberName: 'Alice',
        toMemberId: 'm3',
        toMemberName: 'Charlie',
        amount: 3000,
      });

      expect(suggestions).toContainEqual({
        fromMemberId: 'm2',
        fromMemberName: 'Bob',
        toMemberId: 'm3',
        toMemberName: 'Charlie',
        amount: 2000,
      });
    });

    it('handles complex 5-member debt netting in minimal transactions', () => {
      const balances: MemberBalanceDto[] = [
        {
          memberId: 'm1',
          userId: 'u1',
          userName: 'Alice',
          userEmail: 'alice@example.com',
          role: MemberRole.MEMBER,
          balance: -4000,
        },
        {
          memberId: 'm2',
          userId: 'u2',
          userName: 'Bob',
          userEmail: 'bob@example.com',
          role: MemberRole.MEMBER,
          balance: -2000,
        },
        {
          memberId: 'm3',
          userId: 'u3',
          userName: 'Charlie',
          userEmail: 'charlie@example.com',
          role: MemberRole.MEMBER,
          balance: -2000,
        },
        {
          memberId: 'm4',
          userId: 'u4',
          userName: 'David',
          userEmail: 'david@example.com',
          role: MemberRole.MEMBER,
          balance: 5000,
        },
        {
          memberId: 'm5',
          userId: 'u5',
          userName: 'Eve',
          userEmail: 'eve@example.com',
          role: MemberRole.MEMBER,
          balance: 3000,
        },
      ];

      const suggestions = service.computeSuggestedSettlements(balances);

      // Verify zero sum conservation
      const totalFrom = suggestions.reduce((acc, s) => acc + s.amount, 0);
      expect(totalFrom).toBe(8000);

      // Theoretical upper bound for 3 debtors + 2 creditors is N + M - 1 = 4
      expect(suggestions.length).toBeLessThanOrEqual(4);
    });

    it('ignores members with zero balance', () => {
      const balances: MemberBalanceDto[] = [
        {
          memberId: 'm1',
          userId: 'u1',
          userName: 'Alice',
          userEmail: 'alice@example.com',
          role: MemberRole.MEMBER,
          balance: -1000,
        },
        {
          memberId: 'm2',
          userId: 'u2',
          userName: 'Bob',
          userEmail: 'bob@example.com',
          role: MemberRole.MEMBER,
          balance: 0, // Neutral
        },
        {
          memberId: 'm3',
          userId: 'u3',
          userName: 'Charlie',
          userEmail: 'charlie@example.com',
          role: MemberRole.MEMBER,
          balance: 1000,
        },
      ];

      const suggestions = service.computeSuggestedSettlements(balances);

      expect(suggestions).toHaveLength(1);
      expect(suggestions[0].fromMemberId).toBe('m1');
      expect(suggestions[0].toMemberId).toBe('m3');
    });

    it('docs/accounting/ACCOUNTING.md §3.7 invariant: pure function with zero database access', () => {
      // SettlementSuggestionService is instantiated with zero dependencies
      const keys = Object.keys(service);
      expect(keys).toHaveLength(0);
    });
  });

  describe('LedgerService', () => {
    let service: LedgerService;
    let mockPrisma: any;

    beforeEach(() => {
      mockPrisma = {
        trip: {
          findUnique: jest.fn(),
        },
        member: {
          findMany: jest.fn(),
          findFirst: jest.fn(),
        },
        posting: {
          groupBy: jest.fn(),
          findMany: jest.fn(),
          count: jest.fn(),
          aggregate: jest.fn(),
        },
        $queryRaw: jest.fn(),
        $transaction: jest.fn((promises) => Promise.all(promises)),
      };

      service = new LedgerService(mockPrisma as unknown as PrismaService);
    });

    describe('getTripBalances', () => {
      it('calculates live balances per member correctly and verifies total sum = 0', async () => {
        mockPrisma.trip.findUnique.mockResolvedValue({ id: 'trip-1' });

        mockPrisma.member.findMany.mockResolvedValue([
          {
            id: 'm1',
            role: MemberRole.MEMBER,
            user: { id: 'u1', name: 'Alice', email: 'alice@test.com' },
          },
          {
            id: 'm2',
            role: MemberRole.MEMBER,
            user: { id: 'u2', name: 'Bob', email: 'bob@test.com' },
          },
        ]);

        mockPrisma.posting.groupBy.mockResolvedValue([
          { memberId: 'm1', _sum: { amount: 4000 } },
          { memberId: 'm2', _sum: { amount: -4000 } },
        ]);

        const result = await service.getTripBalances('trip-1');

        expect(result.tripId).toBe('trip-1');
        expect(result.totalSum).toBe(0);
        expect(result.balances).toEqual([
          {
            memberId: 'm1',
            userId: 'u1',
            userName: 'Alice',
            userEmail: 'alice@test.com',
            role: MemberRole.MEMBER,
            balance: 4000,
          },
          {
            memberId: 'm2',
            userId: 'u2',
            userName: 'Bob',
            userEmail: 'bob@test.com',
            role: MemberRole.MEMBER,
            balance: -4000,
          },
        ]);
      });

      it('throws NotFoundException when trip does not exist', async () => {
        mockPrisma.trip.findUnique.mockResolvedValue(null);

        await expect(service.getTripBalances('invalid-trip')).rejects.toThrow(
          NotFoundException,
        );
      });
    });

    describe('getMemberLedger', () => {
      const rawRow = (overrides: Record<string, unknown>) => ({
        postingId: 'p1',
        amount: 0,
        createdAt: new Date('2026-01-01T10:00:00Z'),
        runningBalance: 0n,
        eventId: 'e1',
        eventType: 'SHARED_EXPENSE',
        eventNotes: null,
        eventCategory: null,
        eventAmount: 4000,
        eventCreatedAt: new Date('2026-01-01T10:00:00Z'),
        eventCreatedById: 'u1',
        eventRefundOfId: null,
        creatorId: 'u1',
        creatorName: 'Alice',
        creatorEmail: 'a@t.com',
        ...overrides,
      });

      it('returns paginated postings newest-first with accurately computed running balances', async () => {
        mockPrisma.member.findFirst.mockResolvedValue({
          id: 'm1',
          user: { id: 'u1', name: 'Alice', email: 'alice@test.com' },
        });
        mockPrisma.posting.count.mockResolvedValue(2);
        mockPrisma.posting.aggregate.mockResolvedValue({
          _sum: { amount: 6000 },
        });

        const createdDate1 = new Date('2026-01-01T10:00:00Z');
        const createdDate2 = new Date('2026-01-02T10:00:00Z');

        const p1Row = rawRow({
          postingId: 'p1',
          amount: 8000,
          createdAt: createdDate1,
          runningBalance: 8000n,
          eventId: 'e1',
          eventNotes: 'Hotel',
          eventCategory: 'Accommodation',
          eventAmount: 10000,
          eventCreatedAt: createdDate1,
        });
        const p2Row = rawRow({
          postingId: 'p2',
          amount: -2000,
          createdAt: createdDate2,
          runningBalance: 6000n,
          eventId: 'e2',
          eventNotes: 'Dinner',
          eventCategory: 'Food',
          eventAmount: 4000,
          eventCreatedAt: createdDate2,
          eventCreatedById: 'u2',
          creatorId: 'u2',
          creatorName: 'Bob',
          creatorEmail: 'bob@test.com',
        });

        // One window query returns the page rows already carrying running
        // balances; no separate newer-postings transfer is issued.
        mockPrisma.$queryRaw.mockResolvedValueOnce([p2Row, p1Row]);

        const result = await service.getMemberLedger('trip-1', 'm1');

        expect(result.memberId).toBe('m1');
        expect(result.userName).toBe('Alice');
        expect(result.currentBalance).toBe(6000);
        expect(result.total).toBe(2);
        expect(result.page).toBe(1);
        expect(result.pageSize).toBe(50);
        expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
        expect(mockPrisma.posting.findMany).not.toHaveBeenCalled();

        expect(result.items).toHaveLength(2);
        expect(result.items[0]).toEqual({
          postingId: 'p2',
          amount: -2000,
          createdAt: createdDate2,
          runningBalance: 6000,
          businessEvent: {
            id: 'e2',
            type: 'SHARED_EXPENSE',
            notes: 'Dinner',
            category: 'Food',
            amount: 4000,
            createdAt: createdDate2,
            createdById: 'u2',
            createdBy: {
              id: 'u2',
              name: 'Bob',
              email: 'bob@test.com',
            },
            refundOfId: null,
          },
        });
        expect(result.items[1].postingId).toBe('p1');
        expect(result.items[1].runningBalance).toBe(8000);
        expect(result.items[1].businessEvent.createdBy).toEqual({
          id: 'u1',
          name: 'Alice',
          email: 'a@t.com',
        });
      });

      it('returns newest entries on page 1 and composes correctly across pages', async () => {
        mockPrisma.member.findFirst.mockResolvedValue({
          id: 'm1',
          user: { id: 'u1', name: 'Alice', email: 'alice@test.com' },
        });
        mockPrisma.posting.count.mockResolvedValue(3);
        mockPrisma.posting.aggregate.mockResolvedValue({
          _sum: { amount: 7000 },
        });

        const created = new Date('2026-01-01T10:00:00Z');
        const row = (
          postingId: string,
          amount: number,
          runningBalance: bigint,
        ) =>
          rawRow({
            postingId,
            amount,
            createdAt: created,
            runningBalance,
            eventId: postingId.replace('p', 'e'),
            eventCreatedAt: created,
          });

        // Page 1 (newest window) = [p3, p2].
        mockPrisma.$queryRaw.mockResolvedValueOnce([
          row('p3', 1000, 7000n),
          row('p2', -2000, 6000n),
        ]);
        const pageOne = await service.getMemberLedger('trip-1', 'm1', {
          page: 1,
          pageSize: 2,
        });
        expect(pageOne.items.map((i) => i.postingId)).toEqual(['p3', 'p2']);
        expect(pageOne.items.map((i) => i.runningBalance)).toEqual([
          7000, 6000,
        ]);

        // Page 2 = only p1; the window query carries its running balance
        // directly (currentBalance 7000, older posting sum 8000).
        mockPrisma.$queryRaw.mockResolvedValueOnce([
          row('p1', 8000, 8000n),
        ]);
        const pageTwo = await service.getMemberLedger('trip-1', 'm1', {
          page: 2,
          pageSize: 2,
        });
        expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(2);
        expect(pageTwo.items).toHaveLength(1);
        expect(pageTwo.items[0].postingId).toBe('p1');
        expect(pageTwo.items[0].runningBalance).toBe(8000);
        expect(pageTwo.currentBalance).toBe(7000);
      });

      it('throws NotFoundException when member does not exist in trip', async () => {
        mockPrisma.member.findFirst.mockResolvedValue(null);

        await expect(
          service.getMemberLedger('trip-1', 'invalid-member'),
        ).rejects.toThrow(NotFoundException);
      });
    });

    describe('getTripLedger', () => {
      it('orders by createdAt DESC then id DESC for deterministic pagination', async () => {
        mockPrisma.trip.findUnique.mockResolvedValue({ id: 'trip-1' });
        mockPrisma.posting.count.mockResolvedValue(2);
        mockPrisma.posting.findMany.mockResolvedValue([{ id: 'posting-b' }]);

        const result = await service.getTripLedger('trip-1', {
          page: 1,
          pageSize: 1,
        });

        expect(mockPrisma.posting.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { member: { tripId: 'trip-1' } },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: 0,
            take: 1,
          }),
        );
        expect(result.total).toBe(2);
        expect(result.items).toEqual([{ id: 'posting-b' }]);
      });

      it('throws NotFoundException when trip does not exist', async () => {
        mockPrisma.trip.findUnique.mockResolvedValue(null);

        await expect(service.getTripLedger('missing-trip')).rejects.toThrow(
          NotFoundException,
        );
      });
    });
  });
});

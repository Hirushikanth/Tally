import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  resolvePagination,
  paginate,
  Paginated,
} from '../common/pagination/paginate';
import { PaginationQueryDto } from '../common/pagination/pagination.dto';

export interface MemberBalanceDto {
  memberId: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: string;
  balance: number; // minor units (signed integer)
}

export interface TripBalancesResponse {
  tripId: string;
  totalSum: number;
  balances: MemberBalanceDto[];
}

export interface MemberLedgerEntryDto {
  postingId: string;
  amount: number;
  createdAt: Date;
  runningBalance: number;
  businessEvent: {
    id: string;
    type: string;
    notes: string | null;
    category: string | null;
    amount: number;
    createdAt: Date;
    createdById: string;
    createdBy: {
      id: string;
      name: string;
      email: string;
    };
    refundOfId: string | null;
  };
}

interface MemberLedgerPageRow {
  postingId: string;
  amount: number;
  createdAt: Date;
  runningBalance: bigint | number;
  eventId: string;
  eventType: string;
  eventNotes: string | null;
  eventCategory: string | null;
  eventAmount: number;
  eventCreatedAt: Date;
  eventCreatedById: string;
  eventRefundOfId: string | null;
  creatorId: string;
  creatorName: string;
  creatorEmail: string;
}

@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * GET /trips/:tripId/ledger/balances
   * Computes live balances per member: Balance(member) = SUM(Posting.amount) WHERE memberId = X
   */
  async getTripBalances(tripId: string): Promise<TripBalancesResponse> {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      select: { id: true },
    });

    if (!trip) {
      throw new NotFoundException('Trip not found');
    }

    const members = await this.prisma.member.findMany({
      where: { tripId, leftAt: null },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    const postingSums = await this.prisma.posting.groupBy({
      by: ['memberId'],
      where: { member: { tripId } },
      _sum: { amount: true },
    });

    const postingMap = new Map<string, number>();
    for (const ps of postingSums) {
      postingMap.set(ps.memberId, ps._sum.amount ?? 0);
    }

    const balances: MemberBalanceDto[] = members.map((member) => ({
      memberId: member.id,
      userId: member.user.id,
      userName: member.user.name,
      userEmail: member.user.email,
      role: member.role,
      balance: postingMap.get(member.id) ?? 0,
    }));

    const totalSum = balances.reduce((acc, b) => acc + b.balance, 0);

    return {
      tripId,
      totalSum,
      balances,
    };
  }

  /**
   * GET /trips/:tripId/ledger/members/:memberId
   * Returns a member's ledger: all postings where memberId = X, globally
   * newest-first, with each entry's running balance (computed chronologically
   * up to and including that posting).
   * Paginated — running balances stay exact on every page via a PostgreSQL
   * window sum (`createdAt DESC, id DESC`, current row through all older rows),
   * so no transfer of all newer postings is needed. The reported
   * currentBalance still comes from the independent SUM(Posting.amount) over
   * the whole member journal.
   */
  async getMemberLedger(
    tripId: string,
    memberId: string,
    query: PaginationQueryDto = {},
  ): Promise<
    Paginated<MemberLedgerEntryDto> & {
      memberId: string;
      userName: string;
      currentBalance: number;
    }
  > {
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, tripId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!member) {
      throw new NotFoundException('Member not found in this trip');
    }

    const { page, pageSize, skip } = resolvePagination(query);

    const [total, pageRows, finalSum] = await Promise.all([
      this.prisma.posting.count({ where: { memberId } }),
      // One set-based window read: runningBalance at each page row is the sum
      // of that posting and every chronologically older posting (equivalent
      // to currentBalance minus all strictly newer postings). The window is
      // computed on Posting only; event/creator joins happen after LIMIT/OFFSET.
      this.prisma.$queryRaw<MemberLedgerPageRow[]>(Prisma.sql`
        WITH "page" AS (
          SELECT
            p."id" AS "postingId",
            p."amount" AS "amount",
            p."createdAt" AS "createdAt",
            p."businessEventId" AS "businessEventId",
            SUM(p."amount") OVER (
              ORDER BY p."createdAt" DESC, p."id" DESC
              ROWS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING
            ) AS "runningBalance"
          FROM "Posting" p
          WHERE p."memberId" = ${memberId}
          ORDER BY p."createdAt" DESC, p."id" DESC
          LIMIT ${pageSize} OFFSET ${skip}
        )
        SELECT
          page."postingId" AS "postingId",
          page."amount" AS "amount",
          page."createdAt" AS "createdAt",
          page."runningBalance" AS "runningBalance",
          e."id" AS "eventId",
          e."type"::text AS "eventType",
          e."notes" AS "eventNotes",
          e."category" AS "eventCategory",
          e."amount" AS "eventAmount",
          e."createdAt" AS "eventCreatedAt",
          e."createdById" AS "eventCreatedById",
          e."refundOfId" AS "eventRefundOfId",
          u."id" AS "creatorId",
          u."name" AS "creatorName",
          u."email" AS "creatorEmail"
        FROM "page" page
        JOIN "BusinessEvent" e ON e."id" = page."businessEventId"
        JOIN "User" u ON u."id" = e."createdById"
        ORDER BY page."createdAt" DESC, page."postingId" DESC
      `),
      // True current position of the member — independent of the page window.
      this.prisma.posting.aggregate({
        where: { memberId },
        _sum: { amount: true },
      }),
    ]);

    const currentBalance = finalSum._sum.amount ?? 0;
    const entries: MemberLedgerEntryDto[] = pageRows.map((row) => ({
      postingId: row.postingId,
      amount: row.amount,
      createdAt: row.createdAt,
      runningBalance: Number(row.runningBalance),
      businessEvent: {
        id: row.eventId,
        type: row.eventType,
        notes: row.eventNotes,
        category: row.eventCategory,
        amount: row.eventAmount,
        createdAt: row.eventCreatedAt,
        createdById: row.eventCreatedById,
        createdBy: {
          id: row.creatorId,
          name: row.creatorName,
          email: row.creatorEmail,
        },
        refundOfId: row.eventRefundOfId,
      },
    }));

    return {
      memberId: member.id,
      userName: member.user.name,
      currentBalance,
      ...paginate(entries, total, page, pageSize),
    };
  }

  /**
   * GET /trips/:tripId/ledger
   * Returns the unified journal for a trip (all postings ordered newest first).
   */
  async getTripLedger(
    tripId: string,
    query: PaginationQueryDto = {},
  ): Promise<Paginated<unknown>> {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      select: { id: true },
    });

    if (!trip) {
      throw new NotFoundException('Trip not found');
    }

    const { page, pageSize, skip } = resolvePagination(query);

    const [total, items] = await Promise.all([
      this.prisma.posting.count({ where: { member: { tripId } } }),
      this.prisma.posting.findMany({
        where: { member: { tripId } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: pageSize,
        include: {
          member: {
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
            },
          },
          businessEvent: {
            include: {
              createdBy: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return paginate(items, total, page, pageSize);
  }
}

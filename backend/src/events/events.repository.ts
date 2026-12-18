import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BusinessEvent,
  BusinessEventType,
  Posting,
  Prisma,
  TripStatus,
} from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { validateZeroSum } from '../posting-engine/validate-zero-sum';
import { PostingDraft } from '../posting-engine/posting-engine.types';
import { ARCHIVED_TRIP_READ_ONLY_MESSAGE } from '../trips/trip-writable';

export interface SaveEventParams {
  tripId: string;
  type: BusinessEventType;
  metadata: {
    amount: number;
    createdById: string;
    notes?: string;
    category?: string;
    refundOfId?: string;
  };
  /** Human-facing detail facts (who paid, split method, etc.) — display metadata only. */
  details?: Prisma.InputJsonValue;
  postings: PostingDraft[];
}

export type BusinessEventWithPostings = BusinessEvent & {
  postings: Posting[];
};

@Injectable()
export class EventsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Atomically saves a BusinessEvent and its associated Postings inside a single transaction.
   * Runs validateZeroSum on postings prior to persistence.
   */
  async saveEvent(params: SaveEventParams): Promise<BusinessEventWithPostings> {
    const { tripId, type, metadata, details, postings } = params;

    // Application-level pre-guard
    validateZeroSum(postings);

    return this.prisma.$transaction(async (tx) => {
      // In-transaction archived-status re-check under a row lock (D4).
      // assertTripWritable already ran outside the transaction; this closes
      // the archive-vs-write race: the archive UPDATE must take this same
      // row lock, so either it commits first (this check sees ARCHIVED and
      // the whole transaction rolls back) or the write commits first while
      // the trip is verifiably still ACTIVE. Parameterized raw SQL; no
      // user-controlled SQL text is ever interpolated.
      const lockedTrip = await tx.$queryRaw<{ status: string | null }[]>(
        Prisma.sql`SELECT status FROM "Trip" WHERE id = ${tripId} FOR UPDATE`,
      );
      if (lockedTrip.length === 0 || lockedTrip[0].status === null) {
        throw new NotFoundException('Trip not found');
      }
      if (lockedTrip[0].status === TripStatus.ARCHIVED) {
        throw new ConflictException(ARCHIVED_TRIP_READ_ONLY_MESSAGE);
      }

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
        data: postings.map((p) => ({
          businessEventId: event.id,
          memberId: p.memberId,
          amount: p.amount,
        })),
      });

      return tx.businessEvent.findUniqueOrThrow({
        where: { id: event.id },
        include: { postings: true },
      });
    });
  }

  async findById(id: string): Promise<BusinessEventWithPostings | null> {
    return this.prisma.businessEvent.findUnique({
      where: { id },
      include: { postings: true },
    });
  }

  async findOriginalEventForRefund(
    id: string,
  ): Promise<BusinessEventWithPostings | null> {
    return this.prisma.businessEvent.findUnique({
      where: { id },
      include: { postings: true },
    });
  }

  async getRefundedTotal(refundOfId: string): Promise<number> {
    const result = await this.prisma.businessEvent.aggregate({
      where: { refundOfId, type: BusinessEventType.REFUND },
      _sum: { amount: true },
    });
    return result._sum.amount ?? 0;
  }
}

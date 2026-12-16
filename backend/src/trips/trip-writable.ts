import { ConflictException, NotFoundException } from '@nestjs/common';
import { TripStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';

export const ARCHIVED_TRIP_READ_ONLY_MESSAGE = 'Trip is archived and read-only';

/**
 * Archived trips are read-only (D4). Call at the start of every trip-scoped
 * write so all write routes reject with the same 409 domain error.
 */
export async function assertTripWritable(
  prisma: PrismaService,
  tripId: string,
): Promise<void> {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    select: { status: true },
  });
  if (!trip) {
    throw new NotFoundException('Trip not found');
  }
  if (trip.status === TripStatus.ARCHIVED) {
    throw new ConflictException(ARCHIVED_TRIP_READ_ONLY_MESSAGE);
  }
}

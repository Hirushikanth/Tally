import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { MemberRole } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { normalizeEmail } from '../auth/auth.service';
import { assertTripWritable } from '../trips/trip-writable';
import { AddMemberDto } from './members.dto';

@Injectable()
export class MembersService {
  constructor(private readonly prisma: PrismaService) {}

  async addMember(tripId: string, dto: AddMemberDto) {
    await assertTripWritable(this.prisma, tripId);

    // Prevent adding a user with OWNER role — only one owner is permitted.
    // Validate this before the user lookup so invalid roles fail the same way
    // regardless of whether an account exists.
    if (dto.role === MemberRole.OWNER) {
      throw new BadRequestException(
        'Cannot assign OWNER role via member invitation',
      );
    }

    // Resolve user by email (normalized the same way auth does)
    const user = await this.prisma.user.findUnique({
      where: { email: normalizeEmail(dto.email) },
    });
    if (!user) {
      // Uniform failure for unknown accounts and existing active members.
      // A successful add still proves an account exists; that is accepted
      // because this route requires trip ADMIN+ (docs/DECISIONS.md D6).
      throw new ConflictException('User could not be added to this trip');
    }

    // Prevent owner from being re-added or duplicated
    const existing = await this.prisma.member.findUnique({
      where: { tripId_userId: { tripId, userId: user.id } },
    });
    if (existing && existing.leftAt === null) {
      throw new ConflictException('User could not be added to this trip');
    }

    if (existing) {
      // Re-join: clear leftAt and update role
      return this.prisma.member.update({
        where: { id: existing.id },
        data: { leftAt: null, role: dto.role ?? MemberRole.MEMBER },
        include: { user: { select: { id: true, name: true, email: true } } },
      });
    }

    return this.prisma.member.create({
      data: {
        tripId,
        userId: user.id,
        role: dto.role ?? MemberRole.MEMBER,
      },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
  }

  async getTripMembers(tripId: string) {
    return this.prisma.member.findMany({
      where: { tripId, leftAt: null },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    });
  }

  async leaveTrip(tripId: string, userId: string) {
    await assertTripWritable(this.prisma, tripId);

    const membership = await this.prisma.member.findUnique({
      where: { tripId_userId: { tripId, userId } },
    });

    if (!membership || membership.leftAt !== null) {
      throw new NotFoundException('You are not an active member of this trip');
    }

    if (membership.role === MemberRole.OWNER) {
      throw new BadRequestException(
        'The trip OWNER cannot leave. Transfer ownership or archive the trip first.',
      );
    }

    const balance = await this.prisma.posting.aggregate({
      where: { memberId: membership.id },
      _sum: { amount: true },
    });
    if ((balance._sum.amount ?? 0) !== 0) {
      throw new BadRequestException(
        'Cannot leave this trip with a non-zero balance. Settle your balance first.',
      );
    }

    return this.prisma.member.update({
      where: { id: membership.id },
      data: { leftAt: new Date() },
    });
  }
}

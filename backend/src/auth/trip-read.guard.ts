import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuthenticatedUser } from './jwt.strategy';

/**
 * Shared read-authorization boundary for trip-scoped reads (V111-05).
 *
 * Unknown trips, cross-team access, non-members, and departed members are
 * indistinguishable: every guarded read returns the same 404 "Trip not
 * found" with no trip data. Unauthenticated callers still get 401 from
 * JwtAuthGuard, which runs first; active members pass through — role
 * restrictions on reads do not exist (VIEWER is the read floor).
 *
 * Write routes keep RolesGuard semantics (403 for active members denied a
 * privileged operation, 409 for archived writes) and are NOT guarded here.
 */
@Injectable()
export class TripReadGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
      params?: Record<string, string>;
      url?: string;
    }>();

    if (!request.user) {
      throw new ForbiddenException('User context missing');
    }

    const { userId } = request.user;
    let tripId = request.params?.tripId ?? request.params?.id;

    // Fallback: extract tripId from request URL path (/trips/:tripId/...),
    // matching RolesGuard's resolution for routes without a :tripId param.
    if (!tripId && request.url) {
      const match = request.url.match(/\/trips\/([^/?]+)/);
      if (
        match &&
        match[1] &&
        match[1] !== 'events' &&
        match[1] !== 'members'
      ) {
        tripId = match[1];
      }
    }

    if (!tripId) {
      throw new ForbiddenException('Trip context required for this action');
    }

    // A single membership lookup decides everything: if the caller has no
    // active membership row for this trip, the response is the same whether
    // the trip exists or not, so no separate existence query is needed.
    const membership = await this.prisma.member.findUnique({
      where: { tripId_userId: { tripId, userId } },
      select: { leftAt: true },
    });

    if (!membership || membership.leftAt !== null) {
      throw new NotFoundException('Trip not found');
    }

    return true;
  }
}

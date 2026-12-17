import type { MemberRole, Trip, TripMember } from '@/api/types';

/**
 * Client-side mirror of the backend role hierarchy (`backend/src/auth/roles.guard.ts`).
 * Higher number = more access. These checks only control what the UI shows;
 * the backend RolesGuard and archived-trip guards remain authoritative.
 */
export const ROLE_LEVEL: Record<MemberRole, number> = {
  VIEWER: 0,
  MEMBER: 1,
  ADMIN: 2,
  OWNER: 3,
};

type RoleMember = Pick<TripMember, 'role'> & { leftAt?: string | null };
type StatusTrip = Pick<Trip, 'status'>;

/** True when the member exists and their role is at least `minimum`. */
export function hasRole(
  member: Pick<TripMember, 'role'> | null | undefined,
  minimum: MemberRole,
): boolean {
  if (!member) return false;
  const level = ROLE_LEVEL[member.role];
  const required = ROLE_LEVEL[minimum];
  return level !== undefined && required !== undefined && level >= required;
}

export function isTripActive(
  trip: StatusTrip | null | undefined,
): boolean {
  return trip?.status === 'ACTIVE';
}

export function isTripArchived(
  trip: StatusTrip | null | undefined,
): boolean {
  return trip?.status === 'ARCHIVED';
}

function isActiveMember(
  member: RoleMember | null | undefined,
): member is RoleMember {
  return Boolean(member) && member?.leftAt == null;
}

function canActOnActiveTrip(
  trip: StatusTrip | null | undefined,
  member: RoleMember | null | undefined,
  minimum: MemberRole,
): boolean {
  return isTripActive(trip) && isActiveMember(member) && hasRole(member, minimum);
}

/** Add expenses, loans, repayments/settlements, and refunds (MEMBER+, active). */
export function canWriteEvents(
  trip: StatusTrip | null | undefined,
  member: RoleMember | null | undefined,
): boolean {
  return canActOnActiveTrip(trip, member, 'MEMBER');
}

/** Add members to the trip (ADMIN+, active). */
export function canManageMembers(
  trip: StatusTrip | null | undefined,
  member: RoleMember | null | undefined,
): boolean {
  return canActOnActiveTrip(trip, member, 'ADMIN');
}

/** Create balance adjustments (ADMIN+, active). */
export function canAdjustBalances(
  trip: StatusTrip | null | undefined,
  member: RoleMember | null | undefined,
): boolean {
  return canActOnActiveTrip(trip, member, 'ADMIN');
}

/** Archive the trip (OWNER only, active trips). */
export function canArchiveTrip(
  trip: StatusTrip | null | undefined,
  member: RoleMember | null | undefined,
): boolean {
  return canActOnActiveTrip(trip, member, 'OWNER');
}

/**
 * Leave the trip (non-OWNER member, active trips). Backend allows VIEWER+ to
 * call leave but rejects the OWNER and non-zero balances.
 */
export function canLeaveTrip(
  trip: StatusTrip | null | undefined,
  member: RoleMember | null | undefined,
): boolean {
  return (
    isTripActive(trip) &&
    isActiveMember(member) &&
    member.role !== 'OWNER'
  );
}

import { describe, expect, it } from 'vitest';
import {
  ROLE_LEVEL,
  canAdjustBalances,
  canArchiveTrip,
  canLeaveTrip,
  canManageMembers,
  canWriteEvents,
  hasRole,
  isTripActive,
  isTripArchived,
} from '@/lib/permissions';
import { mockMember, mockTrip } from '@/test/fixtures';
import type { MemberRole } from '@/api/types';

const ROLES: MemberRole[] = ['VIEWER', 'MEMBER', 'ADMIN', 'OWNER'];

const ACTIVE_TRIP = mockTrip({ status: 'ACTIVE' });
const ARCHIVED_TRIP = mockTrip({ status: 'ARCHIVED' });

const EXPECTED = {
  canWriteEvents: { VIEWER: false, MEMBER: true, ADMIN: true, OWNER: true },
  canManageMembers: { VIEWER: false, MEMBER: false, ADMIN: true, OWNER: true },
  canAdjustBalances: { VIEWER: false, MEMBER: false, ADMIN: true, OWNER: true },
  canArchiveTrip: { VIEWER: false, MEMBER: false, ADMIN: false, OWNER: true },
  canLeaveTrip: { VIEWER: true, MEMBER: true, ADMIN: true, OWNER: false },
} as const;

const PREDICATES = {
  canWriteEvents,
  canManageMembers,
  canAdjustBalances,
  canArchiveTrip,
  canLeaveTrip,
} as const;

describe('permissions', () => {
  it('mirrors the backend role hierarchy levels', () => {
    expect(ROLE_LEVEL).toEqual({ VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 });
  });

  it('hasRole compares against the minimum role and rejects missing members', () => {
    for (const role of ROLES) {
      const member = mockMember({ role });
      for (const minimum of ROLES) {
        expect(hasRole(member, minimum)).toBe(
          ROLE_LEVEL[role] >= ROLE_LEVEL[minimum],
        );
      }
    }
    expect(hasRole(null, 'VIEWER')).toBe(false);
    expect(hasRole(undefined, 'VIEWER')).toBe(false);
  });

  it('detects active and archived trips and treats unknown trips as inactive', () => {
    expect(isTripActive(ACTIVE_TRIP)).toBe(true);
    expect(isTripActive(ARCHIVED_TRIP)).toBe(false);
    expect(isTripActive(null)).toBe(false);
    expect(isTripArchived(ARCHIVED_TRIP)).toBe(true);
    expect(isTripArchived(ACTIVE_TRIP)).toBe(false);
    expect(isTripArchived(undefined)).toBe(false);
  });

  describe.each(ROLES)('active trip as %s', (role) => {
    const member = mockMember({ role });

    it('canWriteEvents', () => {
      expect(canWriteEvents(ACTIVE_TRIP, member)).toBe(EXPECTED.canWriteEvents[role]);
    });

    it('canManageMembers', () => {
      expect(canManageMembers(ACTIVE_TRIP, member)).toBe(EXPECTED.canManageMembers[role]);
    });

    it('canAdjustBalances', () => {
      expect(canAdjustBalances(ACTIVE_TRIP, member)).toBe(EXPECTED.canAdjustBalances[role]);
    });

    it('canArchiveTrip', () => {
      expect(canArchiveTrip(ACTIVE_TRIP, member)).toBe(EXPECTED.canArchiveTrip[role]);
    });

    it('canLeaveTrip', () => {
      expect(canLeaveTrip(ACTIVE_TRIP, member)).toBe(EXPECTED.canLeaveTrip[role]);
    });
  });

  it('denies every permission on archived trips, including for OWNER', () => {
    for (const role of ROLES) {
      const member = mockMember({ role });
      for (const [name, predicate] of Object.entries(PREDICATES)) {
        expect(predicate(ARCHIVED_TRIP, member), `${name} for ${role}`).toBe(false);
      }
    }
  });

  it('denies every permission when the member is missing', () => {
    for (const [name, predicate] of Object.entries(PREDICATES)) {
      expect(predicate(ACTIVE_TRIP, null), `${name} for null`).toBe(false);
      expect(predicate(ACTIVE_TRIP, undefined), `${name} for undefined`).toBe(false);
    }
  });

  it('denies every permission when the trip is missing', () => {
    const owner = mockMember({ role: 'OWNER' });
    for (const [name, predicate] of Object.entries(PREDICATES)) {
      expect(predicate(null, owner), `${name} for null`).toBe(false);
      expect(predicate(undefined, owner), `${name} for undefined`).toBe(false);
    }
  });

  it('denies permissions for a member who has left the trip', () => {
    for (const role of ROLES) {
      const member = mockMember({ role, leftAt: '2026-07-05T00:00:00.000Z' });
      for (const [name, predicate] of Object.entries(PREDICATES)) {
        expect(predicate(ACTIVE_TRIP, member), `${name} for left ${role}`).toBe(false);
      }
    }
  });
});

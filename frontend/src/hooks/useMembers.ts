import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { membersApi } from '@/api/members';
import type { AddMemberDto } from '@/api/types';
import { CACHE_TTL } from '@/lib/queryClient';
import { queryKeys } from '@/lib/queryKeys';

export const memberKeys = {
  list: queryKeys.trips.members,
};

export function useMembers(tripId: string | null) {
  return useQuery({
    queryKey: queryKeys.trips.members(tripId ?? ''),
    queryFn: () => membersApi.getMembers(tripId!),
    enabled: Boolean(tripId),
    staleTime: CACHE_TTL.memberStaleTimeMs,
    gcTime: CACHE_TTL.memberGcTimeMs,
  });
}

/**
 * Single mutation invalidation helper for member writes so the members list and
 * the enclosing trip detail representation never drift into divergent manual
 * invalidation copies. Trip detail remains the UI's members source for forms.
 */
function useInvalidateAfterMemberMutation(tripId: string) {
  const queryClient = useQueryClient();
  return (mutation: 'add' | 'leave') => {
    if (mutation === 'leave') {
      // Leaving can change the user's trip list and every representation of
      // this trip; keep the broad trip-namespace invalidation for that case.
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      return;
    }
    // Add/rejoin: update list memberCount, the members list, the exact trip
    // detail row, and balances (which lists all members). Keys are disjoint
    // (detail uses exact matching) so one server response causes one refetch
    // per affected query.
    void queryClient.invalidateQueries({ queryKey: queryKeys.trips.lists() });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.trips.members(tripId),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.trips.detail(tripId),
      exact: true,
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.ledger.balances(tripId),
    });
  };
}

export function useAddMember(tripId: string) {
  const invalidate = useInvalidateAfterMemberMutation(tripId);
  return useMutation({
    mutationFn: (dto: AddMemberDto) => membersApi.addMember(tripId, dto),
    onSuccess: () => invalidate('add'),
  });
}

export function useLeaveTrip(tripId: string) {
  const invalidate = useInvalidateAfterMemberMutation(tripId);
  return useMutation({
    mutationFn: () => membersApi.leaveTrip(tripId),
    onSuccess: () => invalidate('leave'),
  });
}

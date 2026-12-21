import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { cacheOptions, createTestQueryClient } from '@/test/testUtils';
import { mockMember } from '@/test/fixtures';
import { CACHE_TTL } from '@/lib/queryClient';
import { queryKeys } from '@/lib/queryKeys';

vi.mock('@/api/members', () => ({
  membersApi: {
    addMember: vi.fn(),
    getMembers: vi.fn(),
    leaveTrip: vi.fn(),
  },
}));

import { membersApi } from '@/api/members';
import {
  memberKeys,
  useAddMember,
  useLeaveTrip,
  useMembers,
} from '@/hooks/useMembers';

const mockedAddMember = vi.mocked(membersApi.addMember);
const mockedGetMembers = vi.mocked(membersApi.getMembers);
const mockedLeaveTrip = vi.mocked(membersApi.leaveTrip);

function setup() {
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('useMembers', () => {
  it('applies the 10 min stale / 60 min gc policy and reuses the list across remounts', async () => {
    mockedGetMembers.mockResolvedValue([mockMember()]);
    const { queryClient, wrapper } = setup();

    const first = renderHook(() => useMembers('t1'), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    expect(first.result.current.data).toEqual([mockMember()]);
    expect(memberKeys.list('t1')).toEqual(queryKeys.trips.members('t1'));

    const query = queryClient
      .getQueryCache()
      .find({ queryKey: queryKeys.trips.members('t1'), exact: true });
    expect(cacheOptions(query)?.staleTime).toBe(CACHE_TTL.memberStaleTimeMs);
    expect(cacheOptions(query)?.gcTime).toBe(CACHE_TTL.memberGcTimeMs);
    expect(CACHE_TTL.memberStaleTimeMs).toBe(10 * 60 * 1000);
    expect(CACHE_TTL.memberGcTimeMs).toBe(60 * 60 * 1000);

    first.unmount();
    const second = renderHook(() => useMembers('t1'), { wrapper });
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true));
    expect(mockedGetMembers).toHaveBeenCalledTimes(1);
  });

  it('stays disabled without a tripId', () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useMembers(null), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(mockedGetMembers).not.toHaveBeenCalled();
  });
});

describe('member mutations', () => {
  it('useAddMember invalidates the trip list root, members list, and trip detail', async () => {
    mockedAddMember.mockResolvedValue({ id: 'm2' } as never);
    const { queryClient, wrapper } = setup();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useAddMember('t1'), { wrapper });
    await result.current.mutateAsync({ email: 'bob@example.com' });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.trips.lists(),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.trips.members('t1'),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.trips.detail('t1'),
      exact: true,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.ledger.balances('t1'),
    });
  });

  it('useLeaveTrip keeps the broad trips-namespace invalidation', async () => {
    mockedLeaveTrip.mockResolvedValue(undefined);
    const { queryClient, wrapper } = setup();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useLeaveTrip('t1'), { wrapper });
    await result.current.mutateAsync();

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.trips.all,
    });
    expect(queryKeys.trips.all).not.toEqual(queryKeys.trips.lists());
  });
});

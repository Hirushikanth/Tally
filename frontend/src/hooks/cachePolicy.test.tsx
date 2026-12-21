import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { mockMember, mockTrip } from '@/test/fixtures';
import { cacheOptions } from '@/test/testUtils';
import { CACHE_TTL } from '@/lib/queryClient';
import { queryKeys } from '@/lib/queryKeys';

vi.mock('@/api/trips', () => ({
  tripsApi: {
    getTrips: vi.fn(),
    getTripById: vi.fn(),
    getSummary: vi.fn(),
    createTrip: vi.fn(),
    archiveTrip: vi.fn(),
  },
}));
vi.mock('@/api/members', () => ({
  membersApi: {
    getMembers: vi.fn(),
    addMember: vi.fn(),
    leaveTrip: vi.fn(),
  },
}));
vi.mock('@/api/events', () => ({
  eventsApi: {
    getEvents: vi.fn(),
    getEventById: vi.fn(),
    createSharedExpense: vi.fn(),
    createLoan: vi.fn(),
    createCashMovement: vi.fn(),
    createRefund: vi.fn(),
    createAdjustment: vi.fn(),
  },
}));
vi.mock('@/api/ledger', () => ({
  ledgerApi: {
    getBalances: vi.fn(),
    getMemberLedger: vi.fn(),
  },
}));
vi.mock('@/api/settlements', () => ({
  settlementsApi: {
    getSuggestions: vi.fn(),
  },
}));

import { tripsApi } from '@/api/trips';
import { membersApi } from '@/api/members';
import { eventsApi } from '@/api/events';
import { ledgerApi } from '@/api/ledger';
import { settlementsApi } from '@/api/settlements';
import { useTrip, useTripSummary, useTrips } from '@/hooks/useTrips';
import { useAddMember, useMembers } from '@/hooks/useMembers';
import { useCreateSharedExpense, useEvents } from '@/hooks/useEvents';
import { useBalances, useMemberLedger } from '@/hooks/useLedger';
import { useSuggestions } from '@/hooks/useSettlements';

function appLikeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: CACHE_TTL.defaultStaleTimeMs,
        retry: false,
        refetchOnWindowFocus: false,
      },
    },
  });
}

function setup() {
  const queryClient = appLikeClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('per-resource cache TTLs', () => {
  it('gives only stable trip/member resources longer TTLs and keeps financial reads short', async () => {
    const trip = mockTrip({
      id: 't1',
      members: [mockMember()],
      _count: { businessEvents: 7 },
    });
    vi.mocked(tripsApi.getTrips).mockResolvedValue([
      {
        id: 't1',
        name: trip.name,
        description: trip.description,
        currency: trip.currency,
        status: trip.status,
        createdAt: trip.createdAt,
        createdById: trip.createdById,
        memberCount: 1,
        activityCount: 7,
      },
    ]);
    vi.mocked(tripsApi.getTripById).mockResolvedValue(trip);
    vi.mocked(tripsApi.getSummary).mockResolvedValue({
      tripId: 't1',
      totalSpent: 0,
      categories: [],
      recentEvents: [],
    });
    vi.mocked(membersApi.getMembers).mockResolvedValue([mockMember()]);
    vi.mocked(eventsApi.getEvents).mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 50,
      total: 0,
      totalPages: 0,
    });
    vi.mocked(ledgerApi.getBalances).mockResolvedValue({
      tripId: 't1',
      totalSum: 0,
      balances: [],
    });
    vi.mocked(ledgerApi.getMemberLedger).mockResolvedValue({
      memberId: 'm1',
      userName: 'Alice',
      currentBalance: 0,
      page: 1,
      pageSize: 50,
      total: 0,
      totalPages: 0,
      items: [],
    });
    vi.mocked(settlementsApi.getSuggestions).mockResolvedValue({
      tripId: 't1',
      suggestedSettlements: [],
    });
    const { queryClient, wrapper } = setup();

    const hooks = [
      renderHook(() => useTrips(), { wrapper }),
      renderHook(() => useTrip('t1'), { wrapper }),
      renderHook(() => useTripSummary('t1'), { wrapper }),
      renderHook(() => useMembers('t1'), { wrapper }),
      renderHook(() => useEvents('t1'), { wrapper }),
      renderHook(() => useBalances('t1'), { wrapper }),
      renderHook(() => useMemberLedger('t1', 'm1'), { wrapper }),
      renderHook(() => useSuggestions('t1'), { wrapper }),
    ];
    await waitFor(() => {
      for (const hook of hooks) {
        expect(hook.result.current.isSuccess).toBe(true);
      }
    });

    const optionsFor = (key: readonly unknown[]) =>
      cacheOptions(
        queryClient.getQueryCache().find({ queryKey: key, exact: true }),
      );

    expect(optionsFor(queryKeys.trips.list('compact'))?.staleTime).toBe(
      CACHE_TTL.tripStaleTimeMs,
    );
    expect(optionsFor(queryKeys.trips.list('compact'))?.gcTime).toBe(
      CACHE_TTL.tripGcTimeMs,
    );
    expect(optionsFor(queryKeys.trips.detail('t1'))?.staleTime).toBe(
      CACHE_TTL.tripStaleTimeMs,
    );
    expect(optionsFor(queryKeys.trips.detail('t1'))?.gcTime).toBe(
      CACHE_TTL.tripGcTimeMs,
    );
    expect(optionsFor(queryKeys.trips.members('t1'))?.staleTime).toBe(
      CACHE_TTL.memberStaleTimeMs,
    );
    expect(optionsFor(queryKeys.trips.members('t1'))?.gcTime).toBe(
      CACHE_TTL.memberGcTimeMs,
    );

    for (const financialKey of [
      queryKeys.trips.summary('t1'),
      queryKeys.events.list('t1'),
      queryKeys.ledger.balances('t1'),
      queryKeys.ledger.memberLedger('t1', 'm1'),
      queryKeys.settlements.suggestions('t1'),
    ]) {
      const options = optionsFor(financialKey);
      expect(options?.staleTime).toBe(CACHE_TTL.defaultStaleTimeMs);
      // No long-lived override on gcTime either.
      expect(options?.gcTime).toBeUndefined();
    }
  });
});

describe('repeat navigation cache reuse', () => {
  it('issues zero GETs for trips list, trip detail, and members on remount inside TTL', async () => {
    vi.mocked(tripsApi.getTrips).mockResolvedValue([]);
    vi.mocked(tripsApi.getTripById).mockResolvedValue(mockTrip({ id: 't1' }));
    vi.mocked(membersApi.getMembers).mockResolvedValue([mockMember()]);
    const { wrapper } = setup();

    const first = [
      renderHook(() => useTrips(), { wrapper }),
      renderHook(() => useTrip('t1'), { wrapper }),
      renderHook(() => useMembers('t1'), { wrapper }),
    ];
    await waitFor(() => {
      for (const hook of first) expect(hook.result.current.isSuccess).toBe(true);
    });
    expect(tripsApi.getTrips).toHaveBeenCalledTimes(1);
    expect(tripsApi.getTripById).toHaveBeenCalledTimes(1);
    expect(membersApi.getMembers).toHaveBeenCalledTimes(1);
    for (const hook of first) hook.unmount();

    const second = [
      renderHook(() => useTrips(), { wrapper }),
      renderHook(() => useTrip('t1'), { wrapper }),
      renderHook(() => useMembers('t1'), { wrapper }),
    ];
    await waitFor(() => {
      for (const hook of second) {
        expect(hook.result.current.isSuccess).toBe(true);
        expect(hook.result.current.isFetching).toBe(false);
      }
    });

    expect(tripsApi.getTrips).toHaveBeenCalledTimes(1);
    expect(tripsApi.getTripById).toHaveBeenCalledTimes(1);
    expect(membersApi.getMembers).toHaveBeenCalledTimes(1);
  });
});

describe('mutation invalidation refreshes affected caches', () => {
  it('event creation refreshes trip activity counts in the list and detail', async () => {
    const tripWithCount = (count: number) =>
      mockTrip({
        id: 't1',
        name: 'Kandy → Ella',
        members: [mockMember()],
        _count: { businessEvents: count },
      });
    const compactTrip = (count: number) => ({
      id: 't1',
      name: 'Kandy → Ella',
      description: 'Hills trip',
      currency: 'LKR',
      status: 'ACTIVE' as const,
      createdAt: '2026-07-01T00:00:00.000Z',
      createdById: 'u1',
      memberCount: 1,
      activityCount: count,
    });

    vi.mocked(tripsApi.getTrips)
      .mockResolvedValueOnce([compactTrip(7)])
      .mockResolvedValueOnce([compactTrip(8)]);
    vi.mocked(tripsApi.getTripById)
      .mockResolvedValueOnce(tripWithCount(7))
      .mockResolvedValueOnce(tripWithCount(8));
    vi.mocked(eventsApi.createSharedExpense).mockResolvedValue({
      id: 'e-new',
    } as never);
    const { wrapper } = setup();

    const list = renderHook(() => useTrips(), { wrapper });
    const detail = renderHook(() => useTrip('t1'), { wrapper });
    const mutation = renderHook(() => useCreateSharedExpense('t1'), {
      wrapper,
    });
    await waitFor(() => {
      expect(list.result.current.isSuccess).toBe(true);
      expect(detail.result.current.isSuccess).toBe(true);
    });
    expect(list.result.current.data?.[0]).toMatchObject({ activityCount: 7 });
    expect(detail.result.current.data?._count?.businessEvents).toBe(7);

    await mutation.result.current.mutateAsync({} as never);

    await waitFor(() => {
      expect(list.result.current.data?.[0]).toMatchObject({ activityCount: 8 });
      expect(detail.result.current.data?._count?.businessEvents).toBe(8);
    });
    expect(tripsApi.getTrips).toHaveBeenCalledTimes(2);
    expect(tripsApi.getTripById).toHaveBeenCalledTimes(2);
  });

  it('member add refreshes trip-list memberCount, trip detail members, and members list', async () => {
    const members = (count: number) =>
      Array.from({ length: count }, (_, index) =>
        mockMember({
          id: `m${index + 1}`,
          userId: `u${index + 1}`,
          user: {
            id: `u${index + 1}`,
            name: `Member ${index + 1}`,
            email: `m${index + 1}@example.com`,
          },
        }),
      );
    const tripWithMembers = (count: number) =>
      mockTrip({ id: 't1', name: 'Kandy → Ella', members: members(count) });
    const compactTrip = (count: number) => ({
      id: 't1',
      name: 'Kandy → Ella',
      description: 'Hills trip',
      currency: 'LKR',
      status: 'ACTIVE' as const,
      createdAt: '2026-07-01T00:00:00.000Z',
      createdById: 'u1',
      memberCount: count,
      activityCount: 7,
    });

    vi.mocked(tripsApi.getTrips)
      .mockResolvedValueOnce([compactTrip(4)])
      .mockResolvedValueOnce([compactTrip(5)]);
    vi.mocked(tripsApi.getTripById)
      .mockResolvedValueOnce(tripWithMembers(4))
      .mockResolvedValueOnce(tripWithMembers(5));
    vi.mocked(membersApi.getMembers)
      .mockResolvedValueOnce(members(4))
      .mockResolvedValueOnce(members(5));
    vi.mocked(membersApi.addMember).mockResolvedValue(members(5)[4]!);
    const { wrapper } = setup();

    const list = renderHook(() => useTrips(), { wrapper });
    const detail = renderHook(() => useTrip('t1'), { wrapper });
    const memberList = renderHook(() => useMembers('t1'), { wrapper });
    const mutation = renderHook(() => useAddMember('t1'), { wrapper });
    await waitFor(() => {
      expect(list.result.current.isSuccess).toBe(true);
      expect(detail.result.current.isSuccess).toBe(true);
      expect(memberList.result.current.isSuccess).toBe(true);
    });
    expect(list.result.current.data?.[0]).toMatchObject({ memberCount: 4 });
    expect(detail.result.current.data?.members).toHaveLength(4);
    expect(memberList.result.current.data).toHaveLength(4);

    await mutation.result.current.mutateAsync({
      email: 'm5@example.com',
    });

    await waitFor(() => {
      expect(list.result.current.data?.[0]).toMatchObject({ memberCount: 5 });
      expect(detail.result.current.data?.members).toHaveLength(5);
      expect(memberList.result.current.data).toHaveLength(5);
    });
    expect(tripsApi.getTrips).toHaveBeenCalledTimes(2);
    expect(tripsApi.getTripById).toHaveBeenCalledTimes(2);
    expect(membersApi.getMembers).toHaveBeenCalledTimes(2);
  });
});

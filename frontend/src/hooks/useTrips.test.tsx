import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { cacheOptions, createTestQueryClient } from '@/test/testUtils';
import { mockTrip } from '@/test/fixtures';
import type { TripSummaryResponse } from '@/api/types';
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

import { tripsApi } from '@/api/trips';
import {
  tripKeys,
  useArchiveTrip,
  useCreateTrip,
  useTrip,
  useTrips,
  useTripSummary,
} from '@/hooks/useTrips';

const mockedGetTrips = vi.mocked(tripsApi.getTrips);
const mockedGetTripById = vi.mocked(tripsApi.getTripById);
const mockedGetSummary = vi.mocked(tripsApi.getSummary);
const mockedCreateTrip = vi.mocked(tripsApi.createTrip);
const mockedArchiveTrip = vi.mocked(tripsApi.archiveTrip);

const SUMMARY: TripSummaryResponse = {
  tripId: 't1',
  totalSpent: 10000,
  categories: [{ category: 'Food', amount: 10000 }],
  recentEvents: [],
};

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

describe('useTrips', () => {
  it('uses compact view by default and keeps compact/full cache entries separate', async () => {
    mockedGetTrips.mockResolvedValue([]);
    const { queryClient, wrapper } = setup();

    const compact = renderHook(() => useTrips(), { wrapper });
    const full = renderHook(() => useTrips('full'), { wrapper });

    await waitFor(() => {
      expect(compact.result.current.isSuccess).toBe(true);
      expect(full.result.current.isSuccess).toBe(true);
    });
    expect(mockedGetTrips).toHaveBeenCalledWith('compact');
    expect(mockedGetTrips).toHaveBeenCalledWith('full');
    expect(tripKeys.list('compact')).not.toEqual(tripKeys.list('full'));
    expect(
      queryClient.getQueryData(tripKeys.list('compact')),
    ).toEqual([]);
    expect(queryClient.getQueryData(tripKeys.list('full'))).toEqual([]);
    expect(queryClient.getQueryCache().findAll()).toHaveLength(2);

    // Stable trip lists get the 5 min stale / 30 min gc policy.
    for (const view of ['compact', 'full'] as const) {
      const query = queryClient
        .getQueryCache()
        .find({ queryKey: tripKeys.list(view), exact: true });
      expect(cacheOptions(query)?.staleTime).toBe(CACHE_TTL.tripStaleTimeMs);
      expect(cacheOptions(query)?.gcTime).toBe(CACHE_TTL.tripGcTimeMs);
    }
    expect(CACHE_TTL.tripStaleTimeMs).toBe(5 * 60 * 1000);
    expect(CACHE_TTL.tripGcTimeMs).toBe(30 * 60 * 1000);
  });

  it('reuses the cached compact list across remounts without another GET', async () => {
    mockedGetTrips.mockResolvedValue([]);
    const { queryClient, wrapper } = setup();

    const first = renderHook(() => useTrips(), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    first.unmount();

    const second = renderHook(() => useTrips(), { wrapper });
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true));
    expect(mockedGetTrips).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryCache().findAll()).toHaveLength(1);
  });
});

describe('useTrip', () => {
  it('applies the 5 min stale / 30 min gc policy to trip detail', async () => {
    mockedGetTripById.mockResolvedValue(mockTrip({ id: 't1' }));
    const { queryClient, wrapper } = setup();

    const { result } = renderHook(() => useTrip('t1'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const query = queryClient
      .getQueryCache()
      .find({ queryKey: tripKeys.detail('t1'), exact: true });
    expect(cacheOptions(query)?.staleTime).toBe(CACHE_TTL.tripStaleTimeMs);
    expect(cacheOptions(query)?.gcTime).toBe(CACHE_TTL.tripGcTimeMs);
    expect(mockedGetTripById).toHaveBeenCalledWith('t1');
  });
});

describe('useTripSummary', () => {
  it('fetches the summary and caches it under the trip summary key', async () => {
    mockedGetSummary.mockResolvedValue(SUMMARY);
    const { queryClient, wrapper } = setup();

    const { result } = renderHook(() => useTripSummary('t1'), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(SUMMARY));
    expect(mockedGetSummary).toHaveBeenCalledWith('t1');
    expect(tripKeys).toBe(queryKeys.trips);
    expect(queryClient.getQueryData(queryKeys.trips.summary('t1'))).toEqual(
      SUMMARY,
    );
    expect(
      queryClient.getQueryCache().findAll().map((query) => query.queryKey),
    ).toEqual([queryKeys.trips.summary('t1')]);

    // Financial read: no long-lived TTL override is applied.
    const query = queryClient
      .getQueryCache()
      .find({ queryKey: tripKeys.summary('t1'), exact: true });
    expect(cacheOptions(query)?.staleTime).toBeUndefined();
    expect(cacheOptions(query)?.gcTime).toBeUndefined();
  });

  it('stays disabled without a tripId', () => {
    const { wrapper } = setup();

    const { result } = renderHook(() => useTripSummary(null), { wrapper });

    expect(result.current.fetchStatus).toBe('idle');
    expect(mockedGetSummary).not.toHaveBeenCalled();
  });
});

describe('useCreateTrip', () => {
  it('invalidates the trip list root for both views on success', async () => {
    mockedCreateTrip.mockResolvedValue(mockTrip({ id: 't2' }));
    const { queryClient, wrapper } = setup();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useCreateTrip(), { wrapper });
    await result.current.mutateAsync({ name: 'New trip' });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.trips.lists(),
    });
    expect(queryKeys.trips.lists()).not.toEqual(
      queryKeys.trips.detail('t1'),
    );
  });
});

describe('useArchiveTrip', () => {
  it('invalidates the trip list root and the exact trip detail key on success', async () => {
    mockedArchiveTrip.mockResolvedValue(mockTrip({ id: 't1' }) as never);
    const { queryClient, wrapper } = setup();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useArchiveTrip('t1'), { wrapper });
    await result.current.mutateAsync();

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.trips.lists(),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.trips.detail('t1'),
      exact: true,
    });
  });
});

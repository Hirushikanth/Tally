import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { createTestQueryClient } from '@/test/testUtils';
import type { TripSummaryResponse } from '@/api/types';

vi.mock('@/api/trips', () => ({
  tripsApi: {
    getTrips: vi.fn(),
    getTripById: vi.fn(),
    getSummary: vi.fn(),
    archiveTrip: vi.fn(),
  },
}));

import { tripsApi } from '@/api/trips';
import {
  tripKeys,
  useArchiveTrip,
  useTrips,
  useTripSummary,
} from '@/hooks/useTrips';

const mockedGetTrips = vi.mocked(tripsApi.getTrips);
const mockedGetSummary = vi.mocked(tripsApi.getSummary);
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
  });
});

describe('useTripSummary', () => {
  it('fetches the summary and caches it under the trip summary key', async () => {
    mockedGetSummary.mockResolvedValue(SUMMARY);
    const { queryClient, wrapper } = setup();

    const { result } = renderHook(() => useTripSummary('t1'), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(SUMMARY));
    expect(mockedGetSummary).toHaveBeenCalledWith('t1');
    expect(tripKeys.summary('t1')).toEqual(['trips', 't1', 'summary']);
    expect(queryClient.getQueryData(['trips', 't1', 'summary'])).toEqual(SUMMARY);
    expect(
      queryClient.getQueryCache().findAll().map((query) => query.queryKey),
    ).toEqual([['trips', 't1', 'summary']]);
  });

  it('stays disabled without a tripId', () => {
    const { wrapper } = setup();

    const { result } = renderHook(() => useTripSummary(null), { wrapper });

    expect(result.current.fetchStatus).toBe('idle');
    expect(mockedGetSummary).not.toHaveBeenCalled();
  });
});

describe('useArchiveTrip', () => {
  it('invalidates the trips prefix, including the summary key, on success', async () => {
    mockedArchiveTrip.mockResolvedValue({ id: 't1' } as never);
    const { queryClient, wrapper } = setup();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useArchiveTrip('t1'), { wrapper });
    await result.current.mutateAsync();

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['trips'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['trips', 't1'] });
  });
});

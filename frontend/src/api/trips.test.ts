import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/api/client';
import { tripsApi } from '@/api/trips';
import type { TripSummaryResponse } from '@/api/types';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('tripsApi.getSummary', () => {
  it('requests the trip summary endpoint and returns its payload', async () => {
    const summary: TripSummaryResponse = {
      tripId: 't1',
      totalSpent: 10000,
      categories: [{ category: 'Food', amount: 10000 }],
      recentEvents: [],
    };
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: summary } as never);

    await expect(tripsApi.getSummary('t1')).resolves.toEqual(summary);
    expect(get).toHaveBeenCalledWith('/trips/t1/summary');
  });
});

describe('tripsApi.getTrips', () => {
  it('requests the compact view by default and omits the view param for full', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: [] } as never);

    await expect(tripsApi.getTrips()).resolves.toEqual([]);
    expect(get).toHaveBeenCalledWith('/trips', { params: { view: 'compact' } });

    get.mockClear();
    await expect(tripsApi.getTrips('full')).resolves.toEqual([]);
    expect(get).toHaveBeenCalledWith('/trips');
  });
});

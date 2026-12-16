import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BusinessEvent, Paginated } from '@/api/types';

vi.mock('@/api/events', () => ({
  eventsApi: {
    getEvents: vi.fn(),
  },
}));

import { eventsApi } from '@/api/events';
import { fetchAllEvents } from '@/hooks/useEvents';

const mockedGetEvents = vi.mocked(eventsApi.getEvents);

function event(id: string): BusinessEvent {
  return {
    id,
    tripId: 't1',
    type: 'SHARED_EXPENSE',
    notes: null,
    category: 'Food',
    amount: 100,
    createdById: 'u1',
    createdAt: '2026-07-02T00:00:00.000Z',
    refundOfId: null,
  };
}

function page(
  pageNumber: number,
  totalPages: number,
  items: BusinessEvent[],
): Paginated<BusinessEvent> {
  return {
    items,
    page: pageNumber,
    pageSize: 50,
    total: totalPages * 50,
    totalPages,
  };
}

beforeEach(() => {
  mockedGetEvents.mockReset();
});

describe('fetchAllEvents', () => {
  it('fetches every page of the events API', async () => {
    mockedGetEvents.mockImplementation(async (_tripId, params) => {
      const pageNumber = params?.page ?? 1;
      if (pageNumber === 1) return page(1, 3, [event('e1'), event('e2')]);
      if (pageNumber === 2) return page(2, 3, [event('e3')]);
      return page(3, 3, [event('e4')]);
    });

    const result = await fetchAllEvents('t1');

    expect(result.items.map((item) => item.id)).toEqual([
      'e1',
      'e2',
      'e3',
      'e4',
    ]);
    expect(result.total).toBe(150);
    expect(mockedGetEvents).toHaveBeenCalledTimes(3);
    expect(mockedGetEvents).toHaveBeenCalledWith('t1', { page: 1, pageSize: 50 });
    expect(mockedGetEvents).toHaveBeenCalledWith('t1', { page: 2, pageSize: 50 });
    expect(mockedGetEvents).toHaveBeenCalledWith('t1', { page: 3, pageSize: 50 });
  });

  it('only requests the first page when there is one page or none', async () => {
    mockedGetEvents.mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 50,
      total: 0,
      totalPages: 0,
    });

    const result = await fetchAllEvents('t1');
    expect(result).toEqual({ items: [], total: 0 });
    expect(mockedGetEvents).toHaveBeenCalledTimes(1);
  });
});

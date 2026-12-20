import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/api/client';
import { eventsApi } from '@/api/events';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('eventsApi list and detail', () => {
  it('sends view=compact only for the compact event list and omits it for full', async () => {
    const page = { items: [], page: 1, pageSize: 50, total: 0, totalPages: 0 };
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: page } as never);

    await expect(
      eventsApi.getEvents('t1', { page: 2, pageSize: 10, view: 'compact' }),
    ).resolves.toEqual(page);
    expect(get).toHaveBeenCalledWith('/trips/t1/events', {
      params: { page: 2, pageSize: 10, view: 'compact' },
    });

    get.mockClear();
    await expect(
      eventsApi.getEvents('t1', { page: 2, pageSize: 10, view: 'full' }),
    ).resolves.toEqual(page);
    expect(get).toHaveBeenCalledWith('/trips/t1/events', {
      params: { page: 2, pageSize: 10 },
    });
  });

  it('loads a single full event detail by id', async () => {
    const event = { id: 'e1' };
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: event } as never);

    await expect(eventsApi.getEventById('t1', 'e1')).resolves.toEqual(event);
    expect(get).toHaveBeenCalledWith('/trips/t1/events/e1');
  });
});

describe('eventsApi.createAdjustment', () => {
  it('maps allocations to postings without sending a caller-supplied amount', async () => {
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValue({ data: { id: 'e1' } } as never);
    const allocations = [
      { memberId: 'm1', amount: 500 },
      { memberId: 'm2', amount: -500 },
    ];

    await eventsApi.createAdjustment('t1', {
      allocations,
      category: 'Correction',
      notes: 'Manual fix',
    });

    expect(post).toHaveBeenCalledWith('/trips/t1/events/adjustment', {
      postings: allocations,
      category: 'Correction',
      notes: 'Manual fix',
    });
    const payloadKeys = Object.keys(post.mock.calls[0]?.[1] ?? {});
    expect(payloadKeys).not.toContain('amount');
    expect(payloadKeys).not.toContain('allocations');
  });

  it('omits optional fields that were not provided', async () => {
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValue({ data: { id: 'e1' } } as never);
    const allocations = [
      { memberId: 'm1', amount: 500 },
      { memberId: 'm2', amount: -500 },
    ];

    await eventsApi.createAdjustment('t1', { allocations });

    expect(post).toHaveBeenCalledWith('/trips/t1/events/adjustment', {
      postings: allocations,
    });
  });
});

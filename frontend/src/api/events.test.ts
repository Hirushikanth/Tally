import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/api/client';
import { eventsApi } from '@/api/events';

afterEach(() => {
  vi.restoreAllMocks();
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

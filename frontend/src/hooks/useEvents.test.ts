import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { createTestQueryClient } from '@/test/testUtils';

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

import { eventsApi } from '@/api/events';
import {
  eventKeys,
  useCreateAdjustment,
  useCreateCashMovement,
  useCreateLoan,
  useCreateRefund,
  useCreateSharedExpense,
  useEventDetail,
  useEvents,
} from '@/hooks/useEvents';

const mockedGetEvents = vi.mocked(eventsApi.getEvents);
const mockedGetEventById = vi.mocked(eventsApi.getEventById);

function setup() {
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return { queryClient, wrapper };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('event queries', () => {
  it('uses explicit event keys and only fetches the first page for the lightweight hook', async () => {
    mockedGetEvents.mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 50,
      total: 0,
      totalPages: 0,
    });
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useEvents('t1'), { wrapper });
    const noTrip = renderHook(() => useEvents(null), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockedGetEvents).toHaveBeenCalledTimes(1);
    expect(mockedGetEvents).toHaveBeenCalledWith('t1', {
      page: 1,
      pageSize: 50,
      view: 'compact',
    });
    expect(eventKeys.list('t1')).toEqual([
      'trips',
      't1',
      'events',
      'list',
      'compact',
      1,
      50,
    ]);
    expect(eventKeys.list('t1', 1, 50, 'full')).toEqual([
      'trips',
      't1',
      'events',
      'list',
      'full',
      1,
      50,
    ]);
    expect(eventKeys.infinite('t1')).toEqual([
      'trips',
      't1',
      'events',
      'infinite',
      'compact',
    ]);
    expect(eventKeys.infinite('t1', 'full')).toEqual([
      'trips',
      't1',
      'events',
      'infinite',
      'full',
    ]);
    expect(eventKeys.detail('t1', 'e1')).toEqual([
      'trips',
      't1',
      'events',
      'detail',
      'e1',
    ]);
    expect(
      queryClient.getQueryData([
        'trips',
        't1',
        'events',
        'list',
        'compact',
        1,
        50,
      ]),
    ).toBeDefined();
    expect(noTrip.result.current.fetchStatus).toBe('idle');
  });

  it('keeps compact and full view payloads in separate cache entries', async () => {
    mockedGetEvents.mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 50,
      total: 0,
      totalPages: 0,
    });
    const { queryClient, wrapper } = setup();
    const compact = renderHook(() => useEvents('t1', 'compact'), { wrapper });
    const full = renderHook(() => useEvents('t1', 'full'), { wrapper });

    await waitFor(() => {
      expect(compact.result.current.isSuccess).toBe(true);
      expect(full.result.current.isSuccess).toBe(true);
    });
    expect(mockedGetEvents).toHaveBeenCalledWith('t1', {
      page: 1,
      pageSize: 50,
      view: 'compact',
    });
    expect(mockedGetEvents).toHaveBeenCalledWith('t1', {
      page: 1,
      pageSize: 50,
      view: 'full',
    });
    expect(eventKeys.list('t1', 1, 50, 'compact')).not.toEqual(
      eventKeys.list('t1', 1, 50, 'full'),
    );
    expect(queryClient.getQueryCache().findAll()).toHaveLength(2);
  });

  it('loads full event detail only when enabled', async () => {
    const event = { id: 'e1', tripId: 't1' };
    mockedGetEventById.mockResolvedValue(event as never);
    const { queryClient, wrapper } = setup();
    const disabled = renderHook(() => useEventDetail('t1', 'e1', false), {
      wrapper,
    });
    expect(disabled.result.current.fetchStatus).toBe('idle');
    expect(mockedGetEventById).not.toHaveBeenCalled();

    const enabled = renderHook(() => useEventDetail('t1', 'e1'), {
      wrapper,
    });
    await waitFor(() =>
      expect(enabled.result.current.data).toEqual(event),
    );
    expect(mockedGetEventById).toHaveBeenCalledWith('t1', 'e1');
    expect(
      queryClient.getQueryData(['trips', 't1', 'events', 'detail', 'e1']),
    ).toEqual(event);
  });
});

describe('event mutations', () => {
  const cases = [
    {
      name: 'shared expense',
      useHook: useCreateSharedExpense,
      apiMethod: eventsApi.createSharedExpense,
    },
    {
      name: 'loan',
      useHook: useCreateLoan,
      apiMethod: eventsApi.createLoan,
    },
    {
      name: 'cash movement',
      useHook: useCreateCashMovement,
      apiMethod: eventsApi.createCashMovement,
    },
    {
      name: 'refund',
      useHook: useCreateRefund,
      apiMethod: eventsApi.createRefund,
    },
    {
      name: 'adjustment',
      useHook: useCreateAdjustment,
      apiMethod: eventsApi.createAdjustment,
    },
  ];

  it.each(cases)(
    '$name mutation invalidates summary and trip event/balance caches on success',
    async ({ useHook, apiMethod }) => {
      vi.mocked(apiMethod).mockResolvedValue({ id: 'e1' } as never);
      const { queryClient, wrapper } = setup();
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

      const { result } = renderHook(() => useHook('t1'), { wrapper });
      await result.current.mutateAsync({} as never);

      for (const key of ['events', 'balances', 'suggestions', 'summary']) {
        expect(invalidateSpy).toHaveBeenCalledWith({
          queryKey: ['trips', 't1', key],
        });
      }
    },
  );
});

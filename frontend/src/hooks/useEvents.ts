import { useMutation, useQuery, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { eventsApi } from '@/api/events';
import type {
  CreateSharedExpenseDto,
  CreateLoanDto,
  CreateCashMovementDto,
  CreateRefundDto,
  CreateAdjustmentDto,
  ListView,
} from '@/api/types';
import { DEFAULT_EVENT_PAGE_SIZE, queryKeys } from '@/lib/queryKeys';

export const DEFAULT_PAGE_SIZE = DEFAULT_EVENT_PAGE_SIZE;

export const eventKeys = queryKeys.events;

/** First page of events (compact by default). */
export function useEvents(tripId: string | null, view: ListView = 'compact') {
  return useQuery({
    queryKey: queryKeys.events.list(
      tripId ?? '',
      1,
      DEFAULT_PAGE_SIZE,
      view,
    ),
    queryFn: () =>
      eventsApi.getEvents(tripId!, {
        page: 1,
        pageSize: DEFAULT_PAGE_SIZE,
        view,
      }),
    enabled: Boolean(tripId),
  });
}

/** Load-more pagination — used by ExpensesPage (compact by default). */
export function useInfiniteEvents(
  tripId: string | null,
  view: ListView = 'compact',
) {
  return useInfiniteQuery({
    queryKey: queryKeys.events.infinite(tripId ?? '', view),
    queryFn: ({ pageParam }) =>
      eventsApi.getEvents(tripId!, {
        page: pageParam,
        pageSize: DEFAULT_PAGE_SIZE,
        view,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
    enabled: Boolean(tripId),
  });
}

/** Full event detail — loaded only when a user opens event details. */
export function useEventDetail(
  tripId: string | null,
  eventId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.events.detail(tripId ?? '', eventId ?? ''),
    queryFn: () => eventsApi.getEventById(tripId!, eventId!),
    enabled: enabled && Boolean(tripId) && Boolean(eventId),
  });
}

/**
 * Invalidates every affected read model after any event mutation: events,
 * balances, member ledgers, suggestions, and summary, plus the trip list root
 * and exact trip detail row where `_count.businessEvents` activity counts
 * render. Financial reads keep their short default freshness.
 */
function useInvalidateAll(tripId: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.events.all(tripId) });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.ledger.balances(tripId),
    });
    void queryClient.invalidateQueries({ queryKey: queryKeys.ledger.all(tripId) });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.settlements.suggestions(tripId),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.trips.summary(tripId),
    });
    void queryClient.invalidateQueries({ queryKey: queryKeys.trips.lists() });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.trips.detail(tripId),
      exact: true,
    });
  };
}

export function useCreateSharedExpense(tripId: string) {
  const invalidate = useInvalidateAll(tripId);
  return useMutation({
    mutationFn: (dto: CreateSharedExpenseDto) =>
      eventsApi.createSharedExpense(tripId, dto),
    onSuccess: invalidate,
  });
}

export function useCreateLoan(tripId: string) {
  const invalidate = useInvalidateAll(tripId);
  return useMutation({
    mutationFn: (dto: CreateLoanDto) => eventsApi.createLoan(tripId, dto),
    onSuccess: invalidate,
  });
}

export function useCreateCashMovement(tripId: string) {
  const invalidate = useInvalidateAll(tripId);
  return useMutation({
    mutationFn: (dto: CreateCashMovementDto) =>
      eventsApi.createCashMovement(tripId, dto),
    onSuccess: invalidate,
  });
}

export function useCreateRefund(tripId: string) {
  const invalidate = useInvalidateAll(tripId);
  return useMutation({
    mutationFn: (dto: CreateRefundDto) => eventsApi.createRefund(tripId, dto),
    onSuccess: invalidate,
  });
}

export function useCreateAdjustment(tripId: string) {
  const invalidate = useInvalidateAll(tripId);
  return useMutation({
    mutationFn: (dto: CreateAdjustmentDto) =>
      eventsApi.createAdjustment(tripId, dto),
    onSuccess: invalidate,
  });
}

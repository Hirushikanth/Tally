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

export const DEFAULT_PAGE_SIZE = 50;

export const eventKeys = {
  list: (
    tripId: string,
    page = 1,
    pageSize = DEFAULT_PAGE_SIZE,
    view: ListView = 'compact',
  ) => ['trips', tripId, 'events', 'list', view, page, pageSize] as const,
  infinite: (tripId: string, view: ListView = 'compact') =>
    ['trips', tripId, 'events', 'infinite', view] as const,
  detail: (tripId: string, eventId: string) =>
    ['trips', tripId, 'events', 'detail', eventId] as const,
};

/** First page of events (compact by default). */
export function useEvents(tripId: string | null, view: ListView = 'compact') {
  return useQuery({
    queryKey: eventKeys.list(tripId ?? '', 1, DEFAULT_PAGE_SIZE, view),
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
    queryKey: eventKeys.infinite(tripId ?? '', view),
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
    queryKey: eventKeys.detail(tripId ?? '', eventId ?? ''),
    queryFn: () => eventsApi.getEventById(tripId!, eventId!),
    enabled: enabled && Boolean(tripId) && Boolean(eventId),
  });
}

/** Invalidates events + balances + suggestions + trip summary after any mutation */
function useInvalidateAll(tripId: string) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'events'] });
    queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'balances'] });
    queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'suggestions'] });
    queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'summary'] });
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

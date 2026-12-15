import { useMutation, useQuery, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { eventsApi } from '@/api/events';
import type {
  BusinessEvent,
  CreateSharedExpenseDto,
  CreateLoanDto,
  CreateCashMovementDto,
} from '@/api/types';

export const DEFAULT_PAGE_SIZE = 50;

export interface AllEventsResult {
  items: BusinessEvent[];
  total: number;
}

export const eventKeys = {
  list: (tripId: string, page = 1, pageSize = DEFAULT_PAGE_SIZE) =>
    ['trips', tripId, 'events', page, pageSize] as const,
  infinite: (tripId: string) => ['trips', tripId, 'events', 'infinite'] as const,
  all: (tripId: string) => ['trips', tripId, 'events', 'all'] as const,
};

/** First page of events. */
export function useEvents(tripId: string | null) {
  return useQuery({
    queryKey: eventKeys.list(tripId ?? ''),
    queryFn: () => eventsApi.getEvents(tripId!, { page: 1, pageSize: DEFAULT_PAGE_SIZE }),
    enabled: Boolean(tripId),
  });
}

/** Fetch every page of the existing events API (for dashboard totals). */
export async function fetchAllEvents(tripId: string): Promise<AllEventsResult> {
  const first = await eventsApi.getEvents(tripId, {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const items: BusinessEvent[] = [...first.items];
  const totalPages = Math.max(1, first.totalPages);

  if (totalPages > 1) {
    const pages = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, index) =>
        eventsApi.getEvents(tripId, {
          page: index + 2,
          pageSize: DEFAULT_PAGE_SIZE,
        }),
      ),
    );
    for (const page of pages) items.push(...page.items);
  }

  return { items, total: first.total };
}

/** All events for a trip, fetched across every page. */
export function useAllEvents(tripId: string | null) {
  return useQuery({
    queryKey: eventKeys.all(tripId ?? ''),
    queryFn: () => fetchAllEvents(tripId!),
    enabled: Boolean(tripId),
  });
}

/** Load-more pagination — used by ExpensesPage. */
export function useInfiniteEvents(tripId: string | null) {
  return useInfiniteQuery({
    queryKey: eventKeys.infinite(tripId ?? ''),
    queryFn: ({ pageParam }) =>
      eventsApi.getEvents(tripId!, { page: pageParam, pageSize: DEFAULT_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
    enabled: Boolean(tripId),
  });
}

/** Invalidates events + balances + suggestions after any mutation */
function useInvalidateAll(tripId: string) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'events'] });
    queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'balances'] });
    queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'suggestions'] });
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

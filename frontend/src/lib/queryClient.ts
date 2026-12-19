import { QueryClient } from '@tanstack/react-query';

/**
 * Single application query cache.
 *
 * Exported so auth transitions (sign-out, forced 401 sign-out, sign-in) can
 * clear it: cached queries from one account must never be served to the next
 * account on the same tab/device (C4-03).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2, // 2 minutes
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

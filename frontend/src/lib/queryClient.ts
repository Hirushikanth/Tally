import { QueryClient } from '@tanstack/react-query';

/**
 * Client cache TTL policy (WP4 of docs/v1.2-plan.md §4).
 *
 * Only rarely changed resources get longer TTLs:
 * - trip list/detail: staleTime 5 min, gcTime 30 min;
 * - trip members: staleTime 10 min, gcTime 60 min.
 * Financial reads (events, summary, balances, suggestions, ledgers) and auth
 * responses keep the short default freshness so server-derived money state is
 * never treated as long-lived "rarely changes" data. Balances keep their
 * bounded 30s polling via the hook.
 *
 * The cache stays in-memory per tab: no persisted or cross-account cache.
 * Logout, forced 401 sign-out, and a fresh login clear the entire cache
 * (C4-03) so one account can never be served another account's trips.
 */
export const CACHE_TTL = {
  /** Default server-state freshness for financial reads and auth responses. */
  defaultStaleTimeMs: 1000 * 60 * 2,
  tripStaleTimeMs: 1000 * 60 * 5,
  tripGcTimeMs: 1000 * 60 * 30,
  memberStaleTimeMs: 1000 * 60 * 10,
  memberGcTimeMs: 1000 * 60 * 60,
} as const;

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
      staleTime: CACHE_TTL.defaultStaleTimeMs,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

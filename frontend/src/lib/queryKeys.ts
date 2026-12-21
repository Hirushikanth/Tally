import type { ListView } from '@/api/types';

/** Default page size shared by event list/infinite query keys and hooks. */
export const DEFAULT_EVENT_PAGE_SIZE = 50;

/**
 * Single source of truth for every TanStack Query key in the SPA.
 *
 * Shapes preserve the WP3 contract:
 * - trip lists carry the view: `['trips', 'list', view]`;
 * - trip detail roots are `['trips', tripId]` and every trip-scoped resource
 *   nests under that root, so `['trips', tripId]` is a precise per-trip prefix;
 * - list roots (`['trips', 'list']`) are separate from detail roots
 *   (`['trips', tripId]`) and must not be confused when invalidating;
 * - financial/read-model keys stay under the same trip root so mutations can
 *   invalidate them together with the trip list/detail counts.
 */
export const queryKeys = {
  trips: {
    /** Whole trip namespace. Only for broad, cross-trip invalidation (leave). */
    all: ['trips'] as const,
    /** Prefix for every trip list view (compact + full). */
    lists: () => ['trips', 'list'] as const,
    list: (view: ListView) => ['trips', 'list', view] as const,
    /** Per-trip root: detail payload plus all nested trip resources. */
    detail: (tripId: string) => ['trips', tripId] as const,
    summary: (tripId: string) => ['trips', tripId, 'summary'] as const,
    members: (tripId: string) => ['trips', tripId, 'members'] as const,
  },
  events: {
    all: (tripId: string) => ['trips', tripId, 'events'] as const,
    list: (
      tripId: string,
      page = 1,
      pageSize = DEFAULT_EVENT_PAGE_SIZE,
      view: ListView = 'compact',
    ) =>
      ['trips', tripId, 'events', 'list', view, page, pageSize] as const,
    infinite: (tripId: string, view: ListView = 'compact') =>
      ['trips', tripId, 'events', 'infinite', view] as const,
    detail: (tripId: string, eventId: string) =>
      ['trips', tripId, 'events', 'detail', eventId] as const,
  },
  ledger: {
    balances: (tripId: string) => ['trips', tripId, 'balances'] as const,
    /** Prefix for every member ledger of a trip. */
    all: (tripId: string) => ['trips', tripId, 'ledger'] as const,
    memberLedger: (tripId: string, memberId: string) =>
      ['trips', tripId, 'ledger', memberId] as const,
  },
  settlements: {
    suggestions: (tripId: string) => ['trips', tripId, 'suggestions'] as const,
  },
  auth: {
    securityQuestions: () => ['security-questions'] as const,
  },
} as const;

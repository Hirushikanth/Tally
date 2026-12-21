import { describe, expect, it } from 'vitest';
import { CACHE_TTL, queryClient } from '@/lib/queryClient';

describe('queryClient cache policy', () => {
  it('keeps the short 2-minute default freshness and disabled window-focus refetch', () => {
    const defaults = queryClient.getDefaultOptions().queries;
    expect(defaults?.staleTime).toBe(2 * 60 * 1000);
    expect(defaults?.staleTime).toBe(CACHE_TTL.defaultStaleTimeMs);
    expect(defaults?.refetchOnWindowFocus).toBe(false);
    expect(defaults?.retry).toBe(1);
    // gcTime stays the TanStack 5-minute default unless a hook overrides it.
    expect(defaults?.gcTime).toBeUndefined();
  });

  it('defines the WP4 stable-resource TTLs', () => {
    expect(CACHE_TTL).toEqual({
      defaultStaleTimeMs: 2 * 60 * 1000,
      tripStaleTimeMs: 5 * 60 * 1000,
      tripGcTimeMs: 30 * 60 * 1000,
      memberStaleTimeMs: 10 * 60 * 1000,
      memberGcTimeMs: 60 * 60 * 1000,
    });
  });
});

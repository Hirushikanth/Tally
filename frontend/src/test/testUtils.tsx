import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { ReactNode } from 'react';

/** Fresh QueryClient with retries disabled — keeps tests fast and deterministic. */
export function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
}

export interface CacheOptions {
  staleTime?: number;
  gcTime?: number;
}

/**
 * TanStack Query's public `Query.options` type omits staleTime/gcTime, but the
 * runtime options object carries the merged/resolved values. Test helper to
 * read them without loosening production types.
 */
export function cacheOptions(
  query: { options: unknown } | undefined,
): CacheOptions | undefined {
  return query?.options as CacheOptions | undefined;
}

interface RenderOptions {
  route?: string;
  queryClient?: QueryClient;
}

/** Render a component with QueryClient + Router providers (no routes defined). */
export function renderWithProviders(
  ui: ReactNode,
  { route = '/', queryClient = createTestQueryClient() }: RenderOptions = {},
) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

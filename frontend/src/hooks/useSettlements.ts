import { useQuery } from '@tanstack/react-query';
import { settlementsApi } from '@/api/settlements';
import { queryKeys } from '@/lib/queryKeys';

export const settlementKeys = queryKeys.settlements;

export function useSuggestions(tripId: string | null) {
  return useQuery({
    queryKey: queryKeys.settlements.suggestions(tripId ?? ''),
    queryFn: () => settlementsApi.getSuggestions(tripId!),
    enabled: Boolean(tripId),
  });
}

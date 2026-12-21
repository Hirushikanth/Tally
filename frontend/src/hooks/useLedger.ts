import { useQuery } from '@tanstack/react-query';
import { ledgerApi } from '@/api/ledger';
import { queryKeys } from '@/lib/queryKeys';

export const ledgerKeys = queryKeys.ledger;

export function useBalances(tripId: string | null) {
  return useQuery({
    queryKey: queryKeys.ledger.balances(tripId ?? ''),
    queryFn: () => ledgerApi.getBalances(tripId!),
    enabled: Boolean(tripId),
    // Refresh every 30 seconds to stay live
    refetchInterval: 30_000,
  });
}

export function useMemberLedger(tripId: string, memberId: string) {
  return useQuery({
    queryKey: queryKeys.ledger.memberLedger(tripId, memberId),
    queryFn: () => ledgerApi.getMemberLedger(tripId, memberId),
    enabled: Boolean(tripId) && Boolean(memberId),
  });
}

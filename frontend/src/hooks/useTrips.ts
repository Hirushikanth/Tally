import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { tripsApi } from '@/api/trips';
import type { CreateTripDto, ListView } from '@/api/types';
import { CACHE_TTL } from '@/lib/queryClient';
import { queryKeys } from '@/lib/queryKeys';

export const tripKeys = queryKeys.trips;

export function useTrips(view: ListView = 'compact') {
  return useQuery({
    queryKey: queryKeys.trips.list(view),
    queryFn: () => tripsApi.getTrips(view),
    staleTime: CACHE_TTL.tripStaleTimeMs,
    gcTime: CACHE_TTL.tripGcTimeMs,
  });
}

export function useTrip(tripId: string | null) {
  return useQuery({
    queryKey: queryKeys.trips.detail(tripId ?? ''),
    queryFn: () => tripsApi.getTripById(tripId!),
    enabled: Boolean(tripId),
    staleTime: CACHE_TTL.tripStaleTimeMs,
    gcTime: CACHE_TTL.tripGcTimeMs,
  });
}

export function useTripSummary(tripId: string | null) {
  return useQuery({
    queryKey: queryKeys.trips.summary(tripId ?? ''),
    queryFn: () => tripsApi.getSummary(tripId!),
    enabled: Boolean(tripId),
  });
}

export function useCreateTrip() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateTripDto) => tripsApi.createTrip(dto),
    onSuccess: () => {
      // A new trip changes both list views only; no detail cache exists yet.
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.lists() });
    },
  });
}

export function useArchiveTrip(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => tripsApi.archiveTrip(tripId),
    onSuccess: () => {
      // Archived status renders from the list cards and the trip detail row.
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.lists() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
        exact: true,
      });
    },
  });
}

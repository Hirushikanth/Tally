import { apiClient } from './client';
import type {
  CreateTripDto,
  ListView,
  Trip,
  TripListItem,
  TripSummaryResponse,
} from './types';

export const tripsApi = {
  createTrip: async (dto: CreateTripDto): Promise<Trip> => {
    const { data } = await apiClient.post<Trip>('/trips', dto);
    return data;
  },

  getTrips: async (view: ListView = 'compact'): Promise<TripListItem[]> => {
    if (view === 'compact') {
      const { data } = await apiClient.get<TripListItem[]>('/trips', {
        params: { view: 'compact' },
      });
      return data;
    }
    const { data } = await apiClient.get<TripListItem[]>('/trips');
    return data;
  },

  getTripById: async (tripId: string): Promise<Trip> => {
    const { data } = await apiClient.get<Trip>(`/trips/${tripId}`);
    return data;
  },

  getSummary: async (tripId: string): Promise<TripSummaryResponse> => {
    const { data } = await apiClient.get<TripSummaryResponse>(
      `/trips/${tripId}/summary`,
    );
    return data;
  },

  archiveTrip: async (tripId: string): Promise<Trip> => {
    const { data } = await apiClient.post<Trip>(`/trips/${tripId}/archive`);
    return data;
  },
};

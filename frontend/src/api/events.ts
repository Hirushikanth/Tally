import { apiClient } from './client';
import type {
  BusinessEvent,
  CreateSharedExpenseDto,
  CreateLoanDto,
  CreateCashMovementDto,
  CreateRefundDto,
  CreateAdjustmentDto,
  Paginated,
  PaginationParams,
} from './types';

export const eventsApi = {
  createSharedExpense: async (
    tripId: string,
    dto: CreateSharedExpenseDto,
  ): Promise<BusinessEvent> => {
    const { data } = await apiClient.post<BusinessEvent>(
      `/trips/${tripId}/events/shared-expense`,
      dto,
    );
    return data;
  },

  createLoan: async (tripId: string, dto: CreateLoanDto): Promise<BusinessEvent> => {
    const { data } = await apiClient.post<BusinessEvent>(`/trips/${tripId}/events/loan`, dto);
    return data;
  },

  createCashMovement: async (
    tripId: string,
    dto: CreateCashMovementDto,
  ): Promise<BusinessEvent> => {
    const { data } = await apiClient.post<BusinessEvent>(
      `/trips/${tripId}/events/cash-movement`,
      dto,
    );
    return data;
  },

  createRefund: async (tripId: string, dto: CreateRefundDto): Promise<BusinessEvent> => {
    const { data } = await apiClient.post<BusinessEvent>(`/trips/${tripId}/events/refund`, dto);
    return data;
  },

  createAdjustment: async (tripId: string, dto: CreateAdjustmentDto): Promise<BusinessEvent> => {
    const payload: {
      postings: CreateAdjustmentDto['allocations'];
      category?: string;
      notes?: string;
    } = { postings: dto.allocations };
    if (dto.category !== undefined) payload.category = dto.category;
    if (dto.notes !== undefined) payload.notes = dto.notes;
    const { data } = await apiClient.post<BusinessEvent>(
      `/trips/${tripId}/events/adjustment`,
      payload,
    );
    return data;
  },

  getEvents: async (
    tripId: string,
    params: PaginationParams = {},
  ): Promise<Paginated<BusinessEvent>> => {
    const { data } = await apiClient.get<Paginated<BusinessEvent>>(
      `/trips/${tripId}/events`,
      { params },
    );
    return data;
  },
};

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { TripDashboardPage } from '@/pages/trips/TripDashboardPage';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { mockAuthResponse, mockMember, mockTrip } from '@/test/fixtures';
import { createTestQueryClient } from '@/test/testUtils';
import { queryKeys } from '@/lib/queryKeys';
import type { BusinessEvent, TripSummaryResponse } from '@/api/types';

vi.mock('@/api/trips', () => ({
  tripsApi: {
    createTrip: vi.fn(),
    getTrips: vi.fn(),
    getTripById: vi.fn(),
    getSummary: vi.fn(),
    archiveTrip: vi.fn(),
  },
}));

vi.mock('@/api/events', () => ({
  eventsApi: {
    createSharedExpense: vi.fn(),
    createLoan: vi.fn(),
    createCashMovement: vi.fn(),
    createRefund: vi.fn(),
    createAdjustment: vi.fn(),
    getEvents: vi.fn(),
    getEventById: vi.fn(),
  },
}));

vi.mock('@/api/ledger', () => ({
  ledgerApi: {
    getBalances: vi.fn(),
    getMemberLedger: vi.fn(),
  },
}));

vi.mock('@/api/members', () => ({
  membersApi: {
    addMember: vi.fn(),
    getMembers: vi.fn(),
    leaveTrip: vi.fn(),
  },
}));

import { tripsApi } from '@/api/trips';
import { eventsApi } from '@/api/events';
import { ledgerApi } from '@/api/ledger';

const mockedGetTripById = vi.mocked(tripsApi.getTripById);
const mockedGetSummary = vi.mocked(tripsApi.getSummary);
const mockedGetEvents = vi.mocked(eventsApi.getEvents);
const mockedGetEventById = vi.mocked(eventsApi.getEventById);
const mockedGetBalances = vi.mocked(ledgerApi.getBalances);

const MEMBER = mockMember();
const TRIP = mockTrip({ id: 't1', name: 'Kandy → Ella', members: [MEMBER] });

const EVENT: BusinessEvent = {
  id: 'e1',
  tripId: 't1',
  type: 'SHARED_EXPENSE',
  notes: 'Dinner at the lodge',
  category: 'Food',
  amount: 10000,
  createdById: 'u1',
  createdAt: '2026-07-02T00:00:00.000Z',
  refundOfId: null,
  refundedTotal: 0,
  createdBy: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
  metadata: { payers: [{ memberId: 'm1', amountPaid: 10000 }] },
};

const SUMMARY: TripSummaryResponse = {
  tripId: 't1',
  totalSpent: 10000,
  categories: [{ category: 'Food', amount: 10000 }],
  recentEvents: [EVENT],
};

function renderDashboard() {
  const queryClient = createTestQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/trips/t1']}>
        <Routes>
          <Route path="/trips/:tripId" element={<TripDashboardPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { queryClient };
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({
    user: mockAuthResponse.user,
    token: 'access-token',
    refreshToken: 'refresh-token',
    isAuthenticated: true,
  });
  useUIStore.setState({
    addExpenseModalOpen: false,
    addLoanModalOpen: false,
    addCashMovementModalOpen: false,
    addMemberModalOpen: false,
    toasts: [],
  });
  mockedGetTripById.mockResolvedValue(TRIP);
  mockedGetSummary.mockResolvedValue(SUMMARY);
  mockedGetEventById.mockResolvedValue(EVENT);
  mockedGetBalances.mockResolvedValue({
    tripId: 't1',
    totalSum: 0,
    balances: [
      {
        memberId: 'm1',
        userId: 'u1',
        userName: 'Alice',
        userEmail: 'alice@example.com',
        role: 'OWNER',
        balance: 0,
      },
    ],
  });
});

describe('TripDashboardPage summary query', () => {
  it('loads the dashboard from GET /trips/:id/summary without fetching any events pages', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderDashboard();

    const row = await screen.findByRole('button', {
      name: /View details for.*Dinner at the lodge/,
    });
    expect(mockedGetSummary).toHaveBeenCalledWith('t1');
    expect(mockedGetEvents).not.toHaveBeenCalled();
    expect(mockedGetEventById).not.toHaveBeenCalled();

    const keys = queryClient.getQueryCache().findAll().map((query) => query.queryKey);
    expect(keys).toEqual(
      expect.arrayContaining([
        queryKeys.trips.detail('t1'),
        queryKeys.trips.summary('t1'),
        queryKeys.ledger.balances('t1'),
      ]),
    );
    expect(keys.some((key) => key[2] === 'events')).toBe(false);

    // Opening details renders from the recentEvents payload and loads the
    // full event-detail endpoint for that event.
    await user.click(row);
    expect(
      await screen.findByRole('heading', { name: 'Shared expense details' }),
    ).toBeInTheDocument();
    expect(mockedGetEvents).not.toHaveBeenCalled();
    expect(mockedGetEventById).toHaveBeenCalledWith('t1', 'e1');
  });
});

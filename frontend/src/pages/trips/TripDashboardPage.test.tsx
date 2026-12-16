import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { TripDashboardPage } from '@/pages/trips/TripDashboardPage';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { mockAuthResponse, mockTrip } from '@/test/fixtures';
import { createTestQueryClient } from '@/test/testUtils';
import type { BusinessEvent, TripMember } from '@/api/types';

vi.mock('@/hooks/useTrips', () => ({
  useTrip: vi.fn(),
}));

vi.mock('@/hooks/useEvents', () => ({
  useAllEvents: vi.fn(),
  useCreateSharedExpense: () => ({ mutateAsync: vi.fn() }),
  useCreateLoan: () => ({ mutateAsync: vi.fn() }),
  useCreateCashMovement: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock('@/hooks/useLedger', () => ({
  useBalances: vi.fn(),
}));

vi.mock('@/hooks/useMembers', () => ({
  useAddMember: () => ({ mutateAsync: vi.fn() }),
}));

import { useTrip } from '@/hooks/useTrips';
import { useAllEvents } from '@/hooks/useEvents';
import { useBalances } from '@/hooks/useLedger';

const mockedUseTrip = vi.mocked(useTrip);
const mockedUseAllEvents = vi.mocked(useAllEvents);
const mockedUseBalances = vi.mocked(useBalances);

const ALICE_MEMBER: TripMember = {
  id: 'm1',
  tripId: 't1',
  userId: 'u1',
  role: 'OWNER',
  joinedAt: '2026-07-01T00:00:00.000Z',
  leftAt: null,
  user: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
};

const BOB_MEMBER: TripMember = {
  id: 'm2',
  tripId: 't1',
  userId: 'u2',
  role: 'MEMBER',
  joinedAt: '2026-07-01T00:00:00.000Z',
  leftAt: null,
  user: { id: 'u2', name: 'Bob', email: 'bob@example.com' },
};

const EXPENSE: BusinessEvent = {
  id: 'e1',
  tripId: 't1',
  type: 'SHARED_EXPENSE',
  notes: 'Lunch in Ella',
  category: 'Food',
  amount: 100000,
  createdById: 'u1',
  createdAt: '2026-07-02T10:00:00.000Z',
  refundOfId: null,
  createdBy: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
  metadata: {
    payers: [{ memberId: 'm1', amountPaid: 100000 }],
  },
};

const LOAN: BusinessEvent = {
  id: 'e2',
  tripId: 't1',
  type: 'LOAN',
  notes: 'Lunch loan',
  category: null,
  amount: 50000,
  createdById: 'u1',
  createdAt: '2026-07-03T10:00:00.000Z',
  refundOfId: null,
  createdBy: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
};

function renderDashboard() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={['/trips/t1']}>
        <Routes>
          <Route path="/trips/:tripId" element={<TripDashboardPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockedUseTrip.mockReset();
  mockedUseAllEvents.mockReset();
  mockedUseBalances.mockReset();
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
  });
});

function mockTripData(overrides: { members?: TripMember[] } = {}) {
  mockedUseTrip.mockReturnValue({
    data: mockTrip({
      id: 't1',
      name: 'Kandy → Ella',
      description: 'Hills trip',
      members: overrides.members ?? [ALICE_MEMBER, BOB_MEMBER],
    }),
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
}

describe('TripDashboardPage', () => {
  it('shows spending, the current position, category totals and labelled latest rows', async () => {
    const user = userEvent.setup();
    mockTripData();
    mockedUseAllEvents.mockReturnValue({
      data: { items: [EXPENSE, LOAN], total: 2 },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    mockedUseBalances.mockReturnValue({
      data: {
        tripId: 't1',
        totalSum: 0,
        balances: [
          {
            memberId: 'm1',
            userId: 'u1',
            userName: 'Alice',
            userEmail: 'alice@example.com',
            role: 'OWNER',
            balance: 50000,
          },
          {
            memberId: 'm2',
            userId: 'u2',
            userName: 'Bob',
            userEmail: 'bob@example.com',
            role: 'MEMBER',
            balance: -50000,
          },
        ],
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);

    const { container } = renderDashboard();

    expect(screen.getByRole('heading', { name: 'Kandy → Ella' })).toBeInTheDocument();
    expect(screen.getByText('Hills trip')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add member' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Loan' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Record payment' })).toBeInTheDocument();

    const figures = [...container.querySelectorAll('.dashboard-figure')].map((figure) => ({
      label: figure.querySelector('dt')?.textContent,
      value: figure.querySelector('dd')?.textContent,
    }));
    expect(figures).toEqual([
      { label: 'Spent together', value: 'Rs 1,000' },
      { label: 'You are owed', value: 'Rs 500' },
    ]);

    // Category breakdown from shared expenses only.
    const spendingCard = screen
      .getByRole('heading', { name: 'Where the money went' })
      .closest('section') as HTMLElement;
    expect(within(spendingCard).getByText('Food')).toBeInTheDocument();
    expect(within(spendingCard).getByText('Rs 1,000')).toBeInTheDocument();

    // The chart uses backend balances.
    expect(screen.getByRole('heading', { name: 'Where everyone stands' })).toBeInTheDocument();
    const chart = screen
      .getByRole('heading', { name: 'Where everyone stands' })
      .closest('section') as HTMLElement;
    expect(within(chart).getByText('Alice')).toBeInTheDocument();
    expect(within(chart).getByText('(you)')).toBeInTheDocument();
    expect(screen.getByText('Alice (you) is owed Rs 500')).toBeInTheDocument();

    // Latest events are labelled by event type, not all as expenses.
    const latestCard = screen
      .getByRole('heading', { name: 'Latest' })
      .closest('section') as HTMLElement;
    const expenseRow = within(latestCard).getByRole('button', {
      name: 'View details for Lunch loan',
    });
    expect(expenseRow).toHaveTextContent('Loan');
    expect(expenseRow).toHaveTextContent('recorded by Alice');
    const otherRow = within(latestCard).getByRole('button', {
      name: 'View details for Lunch in Ella',
    });
    expect(otherRow).toHaveTextContent('Food');
    expect(otherRow).toHaveTextContent('paid by Alice');

    await user.click(expenseRow);
    expect(
      await screen.findByRole('heading', { name: 'Loan details' }),
    ).toBeInTheDocument();
  });

  it('does not fabricate a personal position when the current user is not a member', () => {
    useAuthStore.setState({
      user: { id: 'outsider', name: 'Outsider', email: 'outsider@example.com' },
      token: 'access-token',
      refreshToken: 'refresh-token',
      isAuthenticated: true,
    });
    mockTripData();
    mockedUseAllEvents.mockReturnValue({
      data: { items: [], total: 0 },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    mockedUseBalances.mockReturnValue({
      data: {
        tripId: 't1',
        totalSum: 0,
        balances: [
          {
            memberId: 'm1',
            userId: 'u1',
            userName: 'Alice',
            userEmail: 'alice@example.com',
            role: 'OWNER',
            balance: 50000,
          },
          {
            memberId: 'm2',
            userId: 'u2',
            userName: 'Bob',
            userEmail: 'bob@example.com',
            role: 'MEMBER',
            balance: -50000,
          },
        ],
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);

    renderDashboard();

    expect(screen.getByText('Not a member')).toBeInTheDocument();
    expect(screen.queryByText('You are owed')).not.toBeInTheDocument();
    expect(screen.queryByText('You owe')).not.toBeInTheDocument();
    expect(screen.queryByText('You are square')).not.toBeInTheDocument();
    expect(screen.getByText('Where everyone stands')).toBeInTheDocument();
  });
});

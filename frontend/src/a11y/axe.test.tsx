import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import axe from 'axe-core';
import { LoginPage } from '@/pages/auth/LoginPage';
import { TripsListPage } from '@/pages/trips/TripsListPage';
import { TripDashboardPage } from '@/pages/trips/TripDashboardPage';
import { ExpensesPage } from '@/pages/trips/ExpensesPage';
import { BalancesPage } from '@/pages/trips/BalancesPage';
import { SettleUpPage } from '@/pages/trips/SettleUpPage';
import { LedgerPage } from '@/pages/trips/LedgerPage';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { mockAuthResponse, mockMember, mockTrip } from '@/test/fixtures';
import { renderWithProviders } from '@/test/testUtils';
import type {
  BusinessEvent,
  MemberBalanceDto,
  MemberLedgerResponse,
  SuggestedSettlement,
  TripSummaryResponse,
} from '@/api/types';

vi.mock('@/hooks/useTrips', () => ({
  useTrips: vi.fn(),
  useTrip: vi.fn(),
  useTripSummary: vi.fn(),
  useCreateTrip: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useArchiveTrip: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('@/hooks/useEvents', () => ({
  useInfiniteEvents: vi.fn(),
  useCreateSharedExpense: () => ({ mutateAsync: vi.fn() }),
  useCreateLoan: () => ({ mutateAsync: vi.fn() }),
  useCreateCashMovement: () => ({ mutateAsync: vi.fn() }),
  useCreateRefund: () => ({ mutateAsync: vi.fn() }),
  useCreateAdjustment: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock('@/hooks/useLedger', () => ({
  useBalances: vi.fn(),
  useMemberLedger: vi.fn(),
}));

vi.mock('@/hooks/useSettlements', () => ({
  useSuggestions: vi.fn(),
}));

vi.mock('@/hooks/useMembers', () => ({
  useAddMember: () => ({ mutateAsync: vi.fn() }),
  useLeaveTrip: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { useTrip, useTripSummary, useTrips } from '@/hooks/useTrips';
import { useInfiniteEvents } from '@/hooks/useEvents';
import { useBalances, useMemberLedger } from '@/hooks/useLedger';
import { useSuggestions } from '@/hooks/useSettlements';

const mockedUseTrips = vi.mocked(useTrips);
const mockedUseTrip = vi.mocked(useTrip);
const mockedUseTripSummary = vi.mocked(useTripSummary);
const mockedUseInfiniteEvents = vi.mocked(useInfiniteEvents);
const mockedUseBalances = vi.mocked(useBalances);
const mockedUseMemberLedger = vi.mocked(useMemberLedger);
const mockedUseSuggestions = vi.mocked(useSuggestions);

const MEMBERS = [
  mockMember(),
  mockMember({
    id: 'm2',
    userId: 'u2',
    role: 'MEMBER',
    user: { id: 'u2', name: 'Bob', email: 'bob@example.com' },
  }),
];

const TRIP = mockTrip({
  id: 't1',
  name: 'Kandy → Ella',
  currency: 'LKR',
  members: MEMBERS,
});

const EXPENSE: BusinessEvent = {
  id: 'e1',
  tripId: 't1',
  type: 'SHARED_EXPENSE',
  notes: 'Dinner at the lodge',
  category: 'Food',
  amount: 10000,
  createdById: 'u1',
  createdAt: '2026-07-02T00:00:00.000Z',
  refundOfId: null,
  createdBy: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
  metadata: {
    payers: [{ memberId: 'm1', amountPaid: 10000 }],
    split: { method: 'EQUAL', participantIds: ['m1', 'm2'] },
  },
  postings: [
    {
      id: 'p1',
      businessEventId: 'e1',
      memberId: 'm1',
      amount: 5000,
      createdAt: '2026-07-02T00:00:00.000Z',
    },
    {
      id: 'p2',
      businessEventId: 'e1',
      memberId: 'm2',
      amount: -5000,
      createdAt: '2026-07-02T00:00:00.000Z',
    },
  ],
};

const SUM: TripSummaryResponse = {
  tripId: 't1',
  totalSpent: 10000,
  categories: [{ category: 'Food', amount: 10000 }],
  recentEvents: [EXPENSE],
};

const BALANCES: MemberBalanceDto[] = [
  {
    memberId: 'm1',
    userId: 'u1',
    userName: 'Alice',
    userEmail: 'alice@example.com',
    role: 'OWNER',
    balance: 5000,
  },
  {
    memberId: 'm2',
    userId: 'u2',
    userName: 'Bob',
    userEmail: 'bob@example.com',
    role: 'MEMBER',
    balance: -5000,
  },
];

const LEDGER: MemberLedgerResponse = {
  memberId: 'm1',
  userName: 'Alice',
  currentBalance: 5000,
  page: 1,
  pageSize: 50,
  total: 1,
  totalPages: 1,
  items: [
    {
      entryId: 'p1',
      amount: 5000,
      createdAt: '2026-07-02T00:00:00.000Z',
      runningBalance: 5000,
      businessEvent: {
        id: 'e1',
        type: 'SHARED_EXPENSE',
        notes: 'Dinner at the lodge',
        category: 'Food',
        amount: 10000,
        createdAt: '2026-07-02T00:00:00.000Z',
        createdById: 'u1',
        createdBy: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
        refundOfId: null,
      },
    },
  ],
};

const SUGGESTIONS: SuggestedSettlement[] = [
  {
    fromMemberId: 'm2',
    fromMemberName: 'Bob',
    toMemberId: 'm1',
    toMemberName: 'Alice',
    amount: 5000,
  },
];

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
    newTripModalOpen: false,
    toasts: [],
  });

  mockedUseTrips.mockReturnValue({
    data: [TRIP],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
  mockedUseTrip.mockReturnValue({
    data: TRIP,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
  mockedUseTripSummary.mockReturnValue({
    data: SUM,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
  mockedUseInfiniteEvents.mockReturnValue({
    data: {
      pages: [
        {
          items: [EXPENSE],
          page: 1,
          pageSize: 50,
          total: 1,
          totalPages: 1,
        },
      ],
    },
    isLoading: false,
    isError: false,
    isFetchingNextPage: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  } as never);
  mockedUseBalances.mockReturnValue({
    data: { tripId: 't1', totalSum: 0, balances: BALANCES },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
  mockedUseMemberLedger.mockReturnValue({
    data: LEDGER,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
  mockedUseSuggestions.mockReturnValue({
    data: { tripId: 't1', suggestedSettlements: SUGGESTIONS },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
});

afterEach(() => {
  mockedUseTrips.mockReset();
});

/** Run axe against the current document, failing on critical/serious only. */
async function expectNoSeriousViolations() {
  const results = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
  });
  const serious = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  );
  const summary = serious.map(
    (v) => `${v.id}: ${v.impact} (${v.nodes.length} nodes)`,
  );
  expect(summary, summary.join('\n')).toEqual([]);
}

function renderRoute(
  path: string,
  pattern: string,
  element: ReactElement,
) {
  return renderWithProviders(
    <Routes>
      <Route path={pattern} element={element} />
    </Routes>,
    { route: path },
  );
}

describe('axe accessibility scans', () => {
  it('reports no critical/serious violations on the login page', async () => {
    useAuthStore.setState({ isAuthenticated: false });
    renderWithProviders(<LoginPage />);
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the trips list page', async () => {
    mockedUseTrips.mockReturnValue({
      data: [
        mockTrip({ id: 't1', name: 'Kandy → Ella', status: 'ACTIVE' }),
        mockTrip({ id: 't2', name: 'Old Trip', status: 'ARCHIVED' }),
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderWithProviders(<TripsListPage />);
    expect(screen.getByRole('heading', { name: 'Your Trips' })).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the trip overview page', async () => {
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    expect(screen.getByRole('heading', { name: 'Kandy → Ella' })).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the archived trip banner', async () => {
    mockedUseTrip.mockReturnValue({
      data: mockTrip({
        id: 't1',
        name: 'Kandy → Ella',
        status: 'ARCHIVED',
        members: MEMBERS,
      }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    expect(screen.getByText('This trip is archived and read-only')).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the archive confirmation dialog open', async () => {
    const user = userEvent.setup();
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    await user.click(screen.getByRole('button', { name: 'Archive trip' }));
    expect(
      screen.getByRole('dialog', { name: 'Archive trip' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the leave confirmation dialog open', async () => {
    const user = userEvent.setup();
    const members = [
      mockMember({ id: 'm1', userId: 'u1', role: 'MEMBER' }),
      mockMember({
        id: 'm2',
        userId: 'u2',
        role: 'OWNER',
        user: { id: 'u2', name: 'Bob', email: 'bob@example.com' },
      }),
    ];
    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1', name: 'Kandy → Ella', members }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    await user.click(screen.getByRole('button', { name: 'Leave trip' }));
    expect(
      screen.getByRole('dialog', { name: 'Leave trip' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the expenses page', async () => {
    renderRoute('/trips/t1/expenses', '/trips/:tripId/expenses', <ExpensesPage />);
    expect(screen.getByRole('heading', { name: 'All Expenses' })).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the balances page', async () => {
    renderRoute('/trips/t1/balances', '/trips/:tripId/balances', <BalancesPage />);
    expect(screen.getByRole('heading', { name: 'Trip Balances' })).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the settle up page', async () => {
    renderRoute('/trips/t1/settle', '/trips/:tripId/settle', <SettleUpPage />);
    expect(screen.getByRole('heading', { name: 'Settle up' })).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the member ledger page', async () => {
    renderRoute('/trips/t1/ledger', '/trips/:tripId/ledger', <LedgerPage />);
    expect(screen.getByRole('heading', { name: 'Member Ledger' })).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the add expense dialog open', async () => {
    useUIStore.setState({ addExpenseModalOpen: true });
    renderRoute('/trips/t1/expenses', '/trips/:tripId/expenses', <ExpensesPage />);
    expect(
      screen.getByRole('dialog', { name: 'Add expense' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the refund dialog open', async () => {
    const user = userEvent.setup();
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    await user.click(
      screen.getByRole('button', { name: 'View details for Dinner at the lodge' }),
    );
    await user.click(screen.getByRole('button', { name: 'Refund' }));
    expect(
      screen.getByRole('dialog', { name: 'Record a refund' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the adjust balances dialog open', async () => {
    const user = userEvent.setup();
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    await user.click(screen.getByRole('button', { name: 'Adjust balances' }));
    expect(
      screen.getByRole('dialog', { name: 'Adjust balances' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });
});

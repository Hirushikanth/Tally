import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import axe from 'axe-core';
import { RegisterPage } from '@/pages/auth/RegisterPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { SettingsPage } from '@/pages/settings/SettingsPage';
import { Sidebar } from '@/components/layout/Sidebar';
import { TripsListPage } from '@/pages/trips/TripsListPage';
import { TripDashboardPage } from '@/pages/trips/TripDashboardPage';
import { ExpensesPage } from '@/pages/trips/ExpensesPage';
import { BalancesPage } from '@/pages/trips/BalancesPage';
import { SettleUpPage } from '@/pages/trips/SettleUpPage';
import { LedgerPage } from '@/pages/trips/LedgerPage';
import { authApi } from '@/api/auth';
import { useAuthStore } from '@/store/auth.store';
import { useThemeStore } from '@/store/theme.store';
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

vi.mock('@/api/auth', () => ({
  authApi: {
    login: vi.fn(),
    register: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
    forgotPassword: vi.fn(),
    verifyAnswers: vi.fn(),
    resetPassword: vi.fn(),
    getSecurityQuestions: vi.fn(),
    updateSecurityQuestions: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock('@/hooks/useTrips', () => ({
  useTrips: vi.fn(),
  useTrip: vi.fn(),
  useTripSummary: vi.fn(),
  useCreateTrip: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useArchiveTrip: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('@/hooks/useEvents', () => ({
  useInfiniteEvents: vi.fn(),
  useEventDetail: vi.fn(() => ({ data: undefined })),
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

/**
 * Run axe against the current document, failing on critical/serious only.
 *
 * Limitation: jsdom has no CSS layout/computed styles, so axe cannot verify
 * colour contrast, focus-visible styling, reflow, tap targets or theme
 * differences here. Those are covered by the manual audit and the real-browser
 * axe run in WP5.
 */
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

  it('reports no critical/serious violations with the trip More actions menu open', async () => {
    const user = userEvent.setup();
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menu', { name: 'More actions' })).toBeInTheDocument();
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
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Archive trip' }));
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
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Leave trip' }));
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

  it('reports no critical/serious violations with the expenses More actions menu open', async () => {
    const user = userEvent.setup();
    renderRoute('/trips/t1/expenses', '/trips/:tripId/expenses', <ExpensesPage />);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menu', { name: 'More actions' })).toBeInTheDocument();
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
      screen.getByRole('button', { name: /View details for.*Dinner at the lodge/ }),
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
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Adjust balances' }));
    expect(
      screen.getByRole('dialog', { name: 'Adjust balances' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the register page', async () => {
    useAuthStore.setState({ isAuthenticated: false });
    renderRoute('/register', '/register', <RegisterPage />);
    expect(
      screen.getByRole('heading', { name: 'Create your account' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations through every forgot-password step', async () => {
    const user = userEvent.setup();
    const questions = [
      { id: 'q1', question: 'What was the name of your first pet?' },
      { id: 'q2', question: 'In which city were you born?' },
    ];
    vi.mocked(authApi.forgotPassword).mockResolvedValue({
      found: true,
      questions,
    });
    vi.mocked(authApi.verifyAnswers).mockResolvedValue({
      resetToken: 'reset-token-123',
    });
    vi.mocked(authApi.resetPassword).mockResolvedValue({ success: true });
    useAuthStore.setState({ isAuthenticated: false });

    renderRoute('/forgot-password', '/forgot-password', <ForgotPasswordPage />);
    expect(
      screen.getByRole('heading', { name: 'Forgot your password?' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();

    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByRole('heading', {
        name: 'Answer your security questions',
      }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();

    const answers = screen.getAllByPlaceholderText('Your answer');
    await user.type(answers[0]!, 'Fluffy');
    await user.type(answers[1]!, 'Kandy');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByRole('heading', { name: 'Set a new password' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();

    await user.type(screen.getByLabelText('New password'), 'newpassword123');
    await user.type(screen.getByLabelText('Confirm password'), 'newpassword123');
    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(
      await screen.findByRole('heading', { name: 'Password updated' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the settings page', async () => {
    vi.mocked(authApi.getSecurityQuestions).mockResolvedValue([
      { id: 'q1', question: 'What was the name of your first pet?' },
      { id: 'q2', question: 'In which city were you born?' },
    ]);
    renderRoute('/settings', '/settings', <SettingsPage />);
    expect(
      screen.getByRole('heading', { name: 'Settings' }),
    ).toBeInTheDocument();
    await screen.findByText('Currently set up:');
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on settings with System selected', async () => {
    vi.mocked(authApi.getSecurityQuestions).mockResolvedValue([
      { id: 'q1', question: 'What was the name of your first pet?' },
      { id: 'q2', question: 'In which city were you born?' },
    ]);
    useThemeStore.setState({ theme: 'system', resolvedTheme: 'dark' });
    renderRoute('/settings', '/settings', <SettingsPage />);
    expect(
      screen.getByRole('button', { name: /System/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    await screen.findByText('Currently set up:');
    await expectNoSeriousViolations();
    useThemeStore.setState({ theme: 'light', resolvedTheme: 'light' });
  });

  it('reports no critical/serious violations with the new-trip dialog open', async () => {
    useUIStore.setState({ newTripModalOpen: true });
    renderWithProviders(<TripsListPage />, { route: '/trips' });
    expect(screen.getByRole('dialog', { name: 'New trip' })).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the add-loan dialog open', async () => {
    useUIStore.setState({ addLoanModalOpen: true });
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    expect(
      screen.getByRole('dialog', { name: 'Record a loan' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the record-payment dialog open', async () => {
    useUIStore.setState({ addCashMovementModalOpen: true });
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    expect(
      screen.getByRole('dialog', { name: 'Record a payment' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the add-member dialog open', async () => {
    useUIStore.setState({ addMemberModalOpen: true });
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    expect(
      screen.getByRole('dialog', { name: 'Add member' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the event details dialog open', async () => {
    const user = userEvent.setup();
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    await user.click(
      screen.getByRole('button', { name: /View details for.*Dinner at the lodge/ }),
    );
    expect(
      screen.getByRole('dialog', { name: 'Shared expense details' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the mobile More sheet open', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/trips/:tripId" element={<Sidebar />} />
      </Routes>,
      { route: '/trips/t1' },
    );
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getByRole('dialog', { name: 'More' })).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the empty trips list', async () => {
    mockedUseTrips.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderWithProviders(<TripsListPage />, { route: '/trips' });
    expect(screen.getByText('No trips yet')).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the empty expenses state', async () => {
    mockedUseInfiniteEvents.mockReturnValue({
      data: {
        pages: [{ items: [], page: 1, pageSize: 50, total: 0, totalPages: 0 }],
      },
      isLoading: false,
      isError: false,
      isFetchingNextPage: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    } as never);
    renderRoute('/trips/t1/expenses', '/trips/:tripId/expenses', <ExpensesPage />);
    expect(screen.getByText('No expenses yet')).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the empty ledger state', async () => {
    mockedUseMemberLedger.mockReturnValue({
      data: { ...LEDGER, items: [], total: 0 },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderRoute('/trips/t1/ledger', '/trips/:tripId/ledger', <LedgerPage />);
    expect(screen.getByText('No activity yet')).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the settled-up empty state', async () => {
    mockedUseSuggestions.mockReturnValue({
      data: { tripId: 't1', suggestedSettlements: [] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderRoute('/trips/t1/settle', '/trips/:tripId/settle', <SettleUpPage />);
    expect(
      screen.getByRole('heading', { name: 'Nothing to settle yet' }),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the trips-list error state', async () => {
    mockedUseTrips.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    } as never);
    renderWithProviders(<TripsListPage />, { route: '/trips' });
    expect(
      screen.getByText(
        'We could not load your trips. Check your connection and try again.',
      ),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the expenses query error state', async () => {
    mockedUseInfiniteEvents.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      isFetchingNextPage: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    } as never);
    renderRoute('/trips/t1/expenses', '/trips/:tripId/expenses', <ExpensesPage />);
    expect(
      screen.getByText('We could not load expenses for this trip.'),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the trip error state', async () => {
    mockedUseTrip.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    } as never);
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    expect(
      screen.getByText('We could not load this trip.'),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations on the dashboard query error cards', async () => {
    mockedUseTripSummary.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    } as never);
    mockedUseBalances.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    } as never);
    renderRoute('/trips/t1', '/trips/:tripId', <TripDashboardPage />);
    expect(screen.getByText('We could not load spending.')).toBeInTheDocument();
    expect(screen.getByText('We could not load member balances.')).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the archived banner on the expenses page', async () => {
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
    renderRoute('/trips/t1/expenses', '/trips/:tripId/expenses', <ExpensesPage />);
    expect(
      screen.getByText('This trip is archived and read-only'),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the archived banner on the balances page', async () => {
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
    renderRoute('/trips/t1/balances', '/trips/:tripId/balances', <BalancesPage />);
    expect(
      screen.getByText('This trip is archived and read-only'),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the archived banner on the settle up page', async () => {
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
    renderRoute('/trips/t1/settle', '/trips/:tripId/settle', <SettleUpPage />);
    expect(
      screen.getByText('This trip is archived and read-only'),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });

  it('reports no critical/serious violations with the archived banner on the ledger page', async () => {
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
    renderRoute('/trips/t1/ledger', '/trips/:tripId/ledger', <LedgerPage />);
    expect(
      screen.getByText('This trip is archived and read-only'),
    ).toBeInTheDocument();
    await expectNoSeriousViolations();
  });
});

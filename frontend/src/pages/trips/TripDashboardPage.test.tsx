import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { TripDashboardPage } from '@/pages/trips/TripDashboardPage';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { mockAuthResponse, mockTrip } from '@/test/fixtures';
import { createTestQueryClient } from '@/test/testUtils';
import type {
  BusinessEvent,
  MemberRole,
  TripMember,
  TripStatus,
  TripSummaryResponse,
} from '@/api/types';

vi.mock('@/hooks/useTrips', () => ({
  useTrip: vi.fn(),
  useTripSummary: vi.fn(),
  useArchiveTrip: vi.fn(),
}));

vi.mock('@/hooks/useEvents', () => ({
  useEventDetail: vi.fn(() => ({ data: undefined })),
  useCreateSharedExpense: () => ({ mutateAsync: vi.fn() }),
  useCreateLoan: () => ({ mutateAsync: vi.fn() }),
  useCreateCashMovement: () => ({ mutateAsync: vi.fn() }),
  useCreateRefund: () => ({ mutateAsync: vi.fn() }),
  useCreateAdjustment: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock('@/hooks/useLedger', () => ({
  useBalances: vi.fn(),
}));

vi.mock('@/hooks/useMembers', () => ({
  useAddMember: () => ({ mutateAsync: vi.fn() }),
  useLeaveTrip: vi.fn(),
}));

import { useArchiveTrip, useTrip, useTripSummary } from '@/hooks/useTrips';
import { useBalances } from '@/hooks/useLedger';
import { useLeaveTrip } from '@/hooks/useMembers';

const mockedUseTrip = vi.mocked(useTrip);
const mockedUseTripSummary = vi.mocked(useTripSummary);
const mockedUseArchiveTrip = vi.mocked(useArchiveTrip);
const mockedUseBalances = vi.mocked(useBalances);
const mockedUseLeaveTrip = vi.mocked(useLeaveTrip);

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

let archiveMutateAsync: ReturnType<typeof vi.fn>;
let leaveMutateAsync: ReturnType<typeof vi.fn>;

async function openMoreActions(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'More actions' }));
  return screen.getByRole('menu', { name: 'More actions' });
}

function renderDashboard() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={['/trips/t1']}>
        <Routes>
          <Route path="/trips/:tripId" element={<TripDashboardPage />} />
          <Route path="/trips" element={<h1>Your Trips</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockedUseTrip.mockReset();
  mockedUseTripSummary.mockReset();
  mockedUseArchiveTrip.mockReset();
  mockedUseBalances.mockReset();
  mockedUseLeaveTrip.mockReset();
  archiveMutateAsync = vi.fn().mockResolvedValue(mockTrip({ status: 'ARCHIVED' }));
  leaveMutateAsync = vi.fn().mockResolvedValue(undefined);
  mockedUseArchiveTrip.mockReturnValue({
    mutateAsync: archiveMutateAsync,
    isPending: false,
  } as never);
  mockedUseLeaveTrip.mockReturnValue({
    mutateAsync: leaveMutateAsync,
    isPending: false,
  } as never);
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
});

function mockTripData(
  overrides: {
    members?: TripMember[];
    role?: MemberRole;
    status?: TripStatus;
  } = {},
) {
  const role = overrides.role ?? 'OWNER';
  const members =
    overrides.members ??
    [
      { ...ALICE_MEMBER, role },
      BOB_MEMBER,
    ];
  mockedUseTrip.mockReturnValue({
    data: mockTrip({
      id: 't1',
      name: 'Kandy → Ella',
      description: 'Hills trip',
      status: overrides.status ?? 'ACTIVE',
      members,
    }),
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
}

function mockSummary(overrides: Partial<TripSummaryResponse> = {}) {
  mockedUseTripSummary.mockReturnValue({
    data: {
      tripId: 't1',
      totalSpent: 0,
      categories: [],
      recentEvents: [],
      ...overrides,
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
}

function mockBalances(aliceBalance = 50000) {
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
          balance: aliceBalance,
        },
        {
          memberId: 'm2',
          userId: 'u2',
          userName: 'Bob',
          userEmail: 'bob@example.com',
          role: 'MEMBER',
          balance: -aliceBalance,
        },
      ],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
}

describe('TripDashboardPage', () => {
  it('shows spending, the current position, category totals and labelled latest rows', async () => {
    const user = userEvent.setup();
    mockTripData();
    mockSummary({
      totalSpent: 100000,
      categories: [{ category: 'Food', amount: 100000 }],
      recentEvents: [LOAN, EXPENSE],
    });
    mockBalances(50000);

    const { container } = renderDashboard();

    expect(screen.getByRole('heading', { name: 'Kandy → Ella' })).toBeInTheDocument();
    expect(screen.getByText('Hills trip')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeInTheDocument();
    const moreActions = screen.getByRole('button', { name: 'More actions' });
    expect(moreActions).toHaveAttribute('aria-haspopup', 'menu');
    expect(moreActions).toHaveAttribute('aria-expanded', 'false');
    // Secondary and danger actions are not top-level buttons.
    expect(screen.queryByRole('button', { name: 'Add member' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Loan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archive trip' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leave trip' })).not.toBeInTheDocument();
    expect(screen.queryByText('This trip is archived and read-only')).not.toBeInTheDocument();

    await user.click(moreActions);
    const menu = screen.getByRole('menu', { name: 'More actions' });
    expect(moreActions).toHaveAttribute('aria-expanded', 'true');
    expect(within(menu).getByRole('menuitem', { name: 'Add member' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Loan' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Record payment' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Adjust balances' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Archive trip' })).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: 'Leave trip' })).not.toBeInTheDocument();
    expect(within(menu).getByRole('separator')).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Archive trip' })).toHaveClass(
      'action-menu-item--danger',
    );

    const figures = [...container.querySelectorAll('.dashboard-figure')].map((figure) => ({
      label: figure.querySelector('dt')?.textContent,
      value: figure.querySelector('dd')?.textContent,
    }));
    expect(figures).toEqual([
      { label: 'Spent together', value: 'Rs 1,000.00' },
      { label: 'You are owed', value: 'Rs 500.00' },
    ]);

    // Category breakdown from shared expenses only.
    const spendingCard = screen
      .getByRole('heading', { name: 'Where the money went' })
      .closest('section') as HTMLElement;
    expect(within(spendingCard).getByText('Food')).toBeInTheDocument();
    expect(within(spendingCard).getByText('Rs 1,000.00')).toBeInTheDocument();

    // The chart uses backend balances.
    expect(screen.getByRole('heading', { name: 'Where everyone stands' })).toBeInTheDocument();
    const chart = screen
      .getByRole('heading', { name: 'Where everyone stands' })
      .closest('section') as HTMLElement;
    expect(within(chart).getByText('Alice')).toBeInTheDocument();
    expect(within(chart).getByText('(you)')).toBeInTheDocument();
    expect(screen.getByText('Alice (you) is owed Rs 500.00')).toBeInTheDocument();

    // Latest events are labelled by event type, not all as expenses.
    const latestCard = screen
      .getByRole('heading', { name: 'Latest' })
      .closest('section') as HTMLElement;
    const expenseRow = within(latestCard).getByRole('button', {
      name: /View details for.*Lunch loan/,
    });
    expect(expenseRow).toHaveTextContent('Loan');
    expect(expenseRow).toHaveTextContent('recorded by Alice');
    const otherRow = within(latestCard).getByRole('button', {
      name: /View details for.*Lunch in Ella/,
    });
    expect(otherRow).toHaveTextContent('Food');
    expect(otherRow).toHaveTextContent('paid by Alice');

    await user.click(expenseRow);
    expect(
      await screen.findByRole('heading', { name: 'Loan details' }),
    ).toBeInTheDocument();
  });

  it('renders spending, categories, and latest details directly from the trip summary', async () => {
    const user = userEvent.setup();
    mockTripData();
    mockSummary({
      totalSpent: 250000,
      categories: [
        { category: 'Transport', amount: 150000 },
        { category: 'Food', amount: 100000 },
      ],
      recentEvents: [EXPENSE],
    });
    mockBalances(0);

    renderDashboard();

    expect(mockedUseTripSummary).toHaveBeenCalledWith('t1');
    expect(mockedUseTripSummary).toHaveBeenCalledTimes(1);

    const spendingCard = screen
      .getByRole('heading', { name: 'Where the money went' })
      .closest('section') as HTMLElement;
    expect(within(spendingCard).getByText('Transport')).toBeInTheDocument();
    expect(within(spendingCard).getByText('Rs 1,500.00')).toBeInTheDocument();
    expect(within(spendingCard).getByText('Food')).toBeInTheDocument();
    expect(within(spendingCard).getByText('Rs 1,000.00')).toBeInTheDocument();

    const spentFigure = screen
      .getByText('Spent together')
      .closest('.dashboard-figure') as HTMLElement;
    expect(spentFigure).toHaveTextContent('Rs 2,500.00');

    await user.click(
      screen.getByRole('button', { name: /View details for.*Lunch in Ella/ }),
    );
    expect(
      screen.getByRole('heading', { name: 'Shared expense details' }),
    ).toBeInTheDocument();
  });

  it('shows the writer empty-card copy with invitations for writers', () => {
    mockTripData({ role: 'OWNER' });
    mockSummary();
    mockBalances(0);

    renderDashboard();

    const spendingCard = screen
      .getByRole('heading', { name: 'Where the money went' })
      .closest('section') as HTMLElement;
    const latestCard = screen
      .getByRole('heading', { name: 'Latest' })
      .closest('section') as HTMLElement;

    expect(
      within(spendingCard).getByText(
        'No shared spending yet. Add an expense and the breakdown will appear here.',
      ),
    ).toBeInTheDocument();
    expect(
      within(latestCard).getByText(
        'No activity yet. Add an expense, loan, or payment to see it here.',
      ),
    ).toBeInTheDocument();
  });

  it.each([
    {
      label: 'VIEWER on an active trip',
      setup: () => mockTripData({ role: 'VIEWER' }),
    },
    {
      label: 'archived trip',
      setup: () => mockTripData({ role: 'OWNER', status: 'ARCHIVED' }),
    },
  ])(
    'shows read-only empty-card copy with no Add expense invitations for a $label',
    ({ setup }) => {
      setup();
      mockSummary();
      mockBalances(0);

      renderDashboard();

      const spendingCard = screen
        .getByRole('heading', { name: 'Where the money went' })
        .closest('section') as HTMLElement;
      const latestCard = screen
        .getByRole('heading', { name: 'Latest' })
        .closest('section') as HTMLElement;

      expect(
        within(spendingCard).getByText('No shared spending recorded yet.'),
      ).toBeInTheDocument();
      expect(
        within(latestCard).getByText(
          'Nothing has been recorded in this trip yet.',
        ),
      ).toBeInTheDocument();
      expect(within(spendingCard).queryByText(/Add an expense/i)).toBeNull();
      expect(within(latestCard).queryByText(/Add an expense/i)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Add expense' })).not.toBeInTheDocument();
    },
  );

  it('shows loading states while the trip summary is pending', () => {
    mockTripData();
    mockedUseTripSummary.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: vi.fn(),
    } as never);
    mockBalances(0);

    renderDashboard();

    expect(screen.getByText('Loading spending breakdown…')).toBeInTheDocument();
    expect(screen.getByText('Loading recent activity…')).toBeInTheDocument();
    const spentFigure = screen
      .getByText('Spent together')
      .closest('.dashboard-figure') as HTMLElement;
    expect(spentFigure).toHaveTextContent('…');
  });

  it('shows summary errors and retries both cards', async () => {
    const user = userEvent.setup();
    const refetchSummary = vi.fn();
    mockTripData();
    mockedUseTripSummary.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: refetchSummary,
    } as never);
    mockBalances(0);

    renderDashboard();

    expect(screen.getByText('We could not load spending.')).toBeInTheDocument();
    expect(screen.getByText('We could not load recent activity.')).toBeInTheDocument();
    const spentFigure = screen
      .getByText('Spent together')
      .closest('.dashboard-figure') as HTMLElement;
    expect(spentFigure).toHaveTextContent('—');

    const retryButtons = screen.getAllByRole('button', { name: 'Retry' });
    expect(retryButtons).toHaveLength(2);
    for (const button of retryButtons) {
      await user.click(button);
    }
    expect(refetchSummary).toHaveBeenCalledTimes(2);
  });

  it('does not fabricate a personal position when the current user is not a member', () => {
    useAuthStore.setState({
      user: { id: 'outsider', name: 'Outsider', email: 'outsider@example.com' },
      token: 'access-token',
      refreshToken: 'refresh-token',
      isAuthenticated: true,
    });
    mockTripData();
    mockSummary();
    mockBalances(50000);

    renderDashboard();

    expect(screen.getByText('Not a member')).toBeInTheDocument();
    expect(screen.queryByText('You are owed')).not.toBeInTheDocument();
    expect(screen.queryByText('You owe')).not.toBeInTheDocument();
    expect(screen.queryByText('You are square')).not.toBeInTheDocument();
    expect(screen.getByText('Where everyone stands')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add expense' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add member' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Loan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archive trip' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leave trip' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it.each<{
    role: MemberRole;
    canWrite: boolean;
    menuVisible: string[];
    menuHidden: string[];
  }>([
    {
      role: 'OWNER',
      canWrite: true,
      menuVisible: [
        'Loan',
        'Record payment',
        'Add member',
        'Adjust balances',
        'Archive trip',
      ],
      menuHidden: ['Leave trip'],
    },
    {
      role: 'ADMIN',
      canWrite: true,
      menuVisible: [
        'Loan',
        'Record payment',
        'Add member',
        'Adjust balances',
        'Leave trip',
      ],
      menuHidden: ['Archive trip'],
    },
    {
      role: 'MEMBER',
      canWrite: true,
      menuVisible: ['Loan', 'Record payment', 'Leave trip'],
      menuHidden: ['Add member', 'Adjust balances', 'Archive trip'],
    },
    {
      role: 'VIEWER',
      canWrite: false,
      menuVisible: ['Leave trip'],
      menuHidden: [
        'Add member',
        'Loan',
        'Record payment',
        'Adjust balances',
        'Archive trip',
      ],
    },
  ])(
    'gates write actions for an active trip as $role',
    async ({ role, canWrite, menuVisible, menuHidden }) => {
      const user = userEvent.setup();
      mockTripData({ role });
      mockSummary();
      mockBalances(0);

      renderDashboard();

      // Add expense is the only primary top-level action, and only writers get it.
      if (canWrite) {
        expect(
          screen.getByRole('button', { name: 'Add expense' }),
          `${role} should see Add expense`,
        ).toBeInTheDocument();
      } else {
        expect(
          screen.queryByRole('button', { name: 'Add expense' }),
          `${role} should not see Add expense`,
        ).not.toBeInTheDocument();
      }

      // Every active role has at least one secondary or danger action.
      const menu = await openMoreActions(user);
      for (const name of menuVisible) {
        expect(
          within(menu).getByRole('menuitem', { name }),
          `${role} should see ${name}`,
        ).toBeInTheDocument();
      }
      for (const name of menuHidden) {
        expect(
          within(menu).queryByRole('menuitem', { name }),
          `${role} should not see ${name}`,
        ).not.toBeInTheDocument();
      }
    },
  );

  it('hides all write controls and shows the read-only banner for archived trips', () => {
    mockTripData({ role: 'OWNER', status: 'ARCHIVED' });
    mockSummary({ recentEvents: [EXPENSE] });
    mockBalances(50000);
    // Even if a stale modal flag is set, the modal must not open.
    useUIStore.setState({ addExpenseModalOpen: true, addMemberModalOpen: true });

    renderDashboard();

    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent('This trip is archived and read-only');
    expect(banner).toHaveTextContent(/expenses, balances, settle up, and the ledger/i);

    for (const name of [
      'More actions',
      'Add member',
      'Loan',
      'Record payment',
      'Adjust balances',
      'Add expense',
      'Archive trip',
      'Leave trip',
    ]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(
      document.querySelector('.dashboard-actions'),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Reads remain available.
    expect(screen.getByRole('heading', { name: 'Where the money went' })).toBeInTheDocument();
    expect(screen.getByText('Lunch in Ella')).toBeInTheDocument();
  });

  it('does not open write modals from stale state for a MEMBER or archived trip', () => {
    mockTripData({ role: 'VIEWER' });
    mockSummary();
    mockBalances(0);
    useUIStore.setState({ addExpenseModalOpen: true, addLoanModalOpen: true });

    renderDashboard();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('lets the OWNER confirm archiving with Cancel and Archive actions', async () => {
    const user = userEvent.setup();
    mockTripData({ role: 'OWNER' });
    mockSummary();
    mockBalances(0);

    renderDashboard();
    const moreActions = screen.getByRole('button', { name: 'More actions' });
    await user.click(moreActions);
    await user.click(screen.getByRole('menuitem', { name: 'Archive trip' }));
    let dialog = screen.getByRole('dialog', { name: 'Archive trip' });
    expect(dialog).toHaveTextContent(/cannot be unarchived/i);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(moreActions).toHaveFocus();
    expect(archiveMutateAsync).not.toHaveBeenCalled();

    await user.click(moreActions);
    await user.click(screen.getByRole('menuitem', { name: 'Archive trip' }));
    dialog = screen.getByRole('dialog', { name: 'Archive trip' });
    await user.click(within(dialog).getByRole('button', { name: 'Archive' }));

    await waitFor(() => expect(archiveMutateAsync).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect(useUIStore.getState().toasts).toEqual([
        expect.objectContaining({
          message: 'Kandy → Ella is archived and now read-only.',
          type: 'success',
        }),
      ]);
    });
  });

  it('shows the archive API error when archiving fails', async () => {
    const user = userEvent.setup();
    archiveMutateAsync.mockRejectedValue(
      new Error('Only the trip OWNER can archive a trip'),
    );
    mockTripData({ role: 'OWNER' });
    mockSummary();
    mockBalances(0);

    renderDashboard();

    await openMoreActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Archive trip' }));
    await user.click(screen.getByRole('button', { name: 'Archive' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only the trip OWNER can archive a trip',
    );
    expect(screen.getByRole('dialog', { name: 'Archive trip' })).toBeInTheDocument();
  });

  it('lets an ADMIN open the Adjust balances modal from the dashboard', async () => {
    const user = userEvent.setup();
    mockTripData({ role: 'ADMIN' });
    mockSummary();
    mockBalances(0);

    renderDashboard();

    await openMoreActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Adjust balances' }));
    expect(
      screen.getByRole('dialog', { name: 'Adjust balances' }),
    ).toBeInTheDocument();
  });

  it('opens each secondary modal from More actions and restores focus to the trigger', async () => {
    const user = userEvent.setup();
    mockTripData({ role: 'OWNER' });
    mockSummary();
    mockBalances(0);

    renderDashboard();
    const trigger = screen.getByRole('button', { name: 'More actions' });
    const cases = [
      { item: 'Loan', dialogName: 'Record a loan' },
      { item: 'Record payment', dialogName: 'Record a payment' },
      { item: 'Add member', dialogName: 'Add member' },
      { item: 'Adjust balances', dialogName: 'Adjust balances' },
    ];

    for (const { item, dialogName } of cases) {
      await user.click(trigger);
      await user.click(screen.getByRole('menuitem', { name: item }));
      expect(
        screen.getByRole('dialog', { name: dialogName }),
        `${item} should open ${dialogName}`,
      ).toBeInTheDocument();
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();

      await user.keyboard('{Escape}');
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      );
      expect(trigger).toHaveFocus();
    }
  });

  it('supports keyboard-driven menu selection to open a modal', async () => {
    const user = userEvent.setup();
    mockTripData({ role: 'MEMBER' });
    mockSummary();
    mockBalances(0);

    renderDashboard();
    const trigger = screen.getByRole('button', { name: 'More actions' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Loan' })).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(
      screen.getByRole('dialog', { name: 'Record a loan' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens the refund modal from an eligible event on the dashboard', async () => {
    const user = userEvent.setup();
    mockTripData({ role: 'MEMBER' });
    mockSummary({
      recentEvents: [
        {
          ...EXPENSE,
          amount: 100000,
          refundedTotal: 20000,
        },
      ],
    });
    mockBalances(0);

    renderDashboard();

    await user.click(
      screen.getByRole('button', { name: /View details for.*Lunch in Ella/ }),
    );
    expect(
      screen.getByRole('heading', { name: 'Shared expense details' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Refund' }));

    expect(
      screen.getByRole('dialog', { name: 'Record a refund' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Shared expense details' }),
    ).not.toBeInTheDocument();
  });

  it('returns focus to the originating event row after closing a refund opened from details', async () => {
    const user = userEvent.setup();
    mockTripData({ role: 'MEMBER' });
    mockSummary({
      recentEvents: [
        {
          ...EXPENSE,
          amount: 100000,
          refundedTotal: 20000,
        },
      ],
    });
    mockBalances(0);

    renderDashboard();
    const row = screen.getByRole('button', {
      name: /View details for.*Lunch in Ella/,
    });
    await user.click(row);
    await user.click(screen.getByRole('button', { name: 'Refund' }));
    expect(
      screen.getByRole('dialog', { name: 'Record a refund' }),
    ).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(row).toHaveFocus());
  });

  it('blocks leaving behind a non-zero balance with clear guidance', async () => {
    const user = userEvent.setup();
    mockTripData({ role: 'MEMBER' });
    mockSummary();
    mockBalances(-50000);

    renderDashboard();

    await openMoreActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Leave trip' }));
    const dialog = screen.getByRole('dialog', { name: 'Leave trip' });
    expect(dialog).toHaveTextContent(/balance must be settled first/i);
    const confirm = within(dialog).getByRole('button', { name: 'Leave' });
    expect(confirm).toBeDisabled();
    await user.click(confirm);
    expect(leaveMutateAsync).not.toHaveBeenCalled();
  });

  it('lets a non-owner member leave with a zero balance and navigates to /trips', async () => {
    const user = userEvent.setup();
    mockTripData({ role: 'MEMBER' });
    mockSummary();
    mockBalances(0);

    renderDashboard();

    await openMoreActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Leave trip' }));
    const dialog = screen.getByRole('dialog', { name: 'Leave trip' });
    await user.click(within(dialog).getByRole('button', { name: 'Leave' }));

    await waitFor(() => expect(leaveMutateAsync).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByRole('heading', { name: 'Your Trips' }),
    ).toBeInTheDocument();
    expect(useUIStore.getState().toasts).toEqual([
      expect.objectContaining({
        message: 'You left the trip.',
        type: 'success',
      }),
    ]);
  });
});

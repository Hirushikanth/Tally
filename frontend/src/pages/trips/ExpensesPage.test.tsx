import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { MemoryRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { ExpensesPage } from '@/pages/trips/ExpensesPage';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { mockAuthResponse, mockMember, mockTrip } from '@/test/fixtures';
import { createTestQueryClient } from '@/test/testUtils';
import { formatAmount, formatDate } from '@/lib/utils';
import type { BusinessEvent } from '@/api/types';

vi.mock('@/hooks/useEvents', () => ({
  useInfiniteEvents: vi.fn(),
  useEventDetail: vi.fn(() => ({ data: undefined })),
  useCreateSharedExpense: () => ({ mutateAsync: vi.fn() }),
  useCreateLoan: () => ({ mutateAsync: vi.fn() }),
  useCreateCashMovement: () => ({ mutateAsync: vi.fn() }),
  useCreateRefund: () => ({ mutateAsync: vi.fn() }),
  useCreateAdjustment: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock('@/hooks/useTrips', () => ({
  useTrip: vi.fn(),
}));

import { useInfiniteEvents } from '@/hooks/useEvents';
import { useTrip } from '@/hooks/useTrips';

const mockedUseInfiniteEvents = vi.mocked(useInfiniteEvents);
const mockedUseTrip = vi.mocked(useTrip);

beforeEach(() => {
  mockedUseInfiniteEvents.mockReset();
  mockedUseTrip.mockReset();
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
});

function renderExpensesPage() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={['/trips/t1/expenses']}>
        <Routes>
          <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function openMoreActions(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'More actions' }));
  return screen.getByRole('menu', { name: 'More actions' });
}

function mockEventsPageData(overrides: { items?: BusinessEvent[] } = {}) {
  mockedUseInfiniteEvents.mockReturnValue({
    data: {
      pages: [
        {
          items: overrides.items ?? [makeEvent()],
          page: 1,
          pageSize: 50,
          total: overrides.items?.length ?? 1,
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
}

function makeEvent(overrides: Partial<BusinessEvent> = {}): BusinessEvent {
  return {
    id: 'e1',
    tripId: 't1',
    type: 'SHARED_EXPENSE',
    notes: 'Dinner at the lodge',
    category: 'food',
    amount: 5000,
    createdById: 'u1',
    createdAt: '2026-07-02T00:00:00.000Z',
    refundOfId: null,
    ...overrides,
  };
}

describe('ExpensesPage', () => {
  it('shows the error state (with retry) when events fail to load', async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockedUseTrip.mockReturnValue({ data: undefined, isLoading: false, isError: false, refetch: vi.fn() } as never);
    mockedUseInfiniteEvents.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      isFetchingNextPage: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch,
    } as never);

    renderExpensesPage();

    expect(
      screen.getByText('We could not load expenses for this trip.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Activities unavailable')).toBeInTheDocument();
    expect(screen.queryByText(/0 activit/)).toBeNull();
    expect(screen.queryByText(/\d+ activit/)).toBeNull();
    expect(screen.queryByText('No expenses yet')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('renders events from the query', () => {
    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1' }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    mockedUseInfiniteEvents.mockReturnValue({
      data: {
        pages: [
          {
            items: [makeEvent()],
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

    renderExpensesPage();

    expect(
      screen.getByRole('heading', { name: 'All Expenses' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Dinner at the lodge')).toBeInTheDocument();
    expect(screen.getByText('Shared expense')).toBeInTheDocument();
    expect(screen.queryByText('No expenses yet')).not.toBeInTheDocument();
  });

  it('exposes row metadata as an accessible description for each row', () => {
    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1' }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    mockedUseInfiniteEvents.mockReturnValue({
      data: {
        pages: [
          {
            items: [
              makeEvent({
                id: 'e1',
                createdBy: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
              }),
              makeEvent({
                id: 'e2',
                type: 'LOAN',
                notes: 'Cash for fuel',
                category: null,
                amount: 2500,
                createdAt: '2026-07-03T00:00:00.000Z',
                createdBy: { id: 'u2', name: 'Bob', email: 'bob@example.com' },
              }),
            ],
            page: 1,
            pageSize: 50,
            total: 2,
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

    renderExpensesPage();

    const dinner = screen.getByRole('button', {
      name: 'View details for Dinner at the lodge',
    });
    const fuel = screen.getByRole('button', {
      name: 'View details for Cash for fuel',
    });

    const dinnerId = dinner.getAttribute('aria-describedby');
    const fuelId = fuel.getAttribute('aria-describedby');
    expect(dinnerId).toBeTruthy();
    expect(fuelId).toBeTruthy();
    expect(dinnerId).not.toBe(fuelId);

    const dinnerSummary = document.getElementById(dinnerId!);
    const fuelSummary = document.getElementById(fuelId!);
    expect(dinnerSummary).toHaveClass('sr-only');
    expect(fuelSummary).toHaveClass('sr-only');

    expect(dinnerSummary).toHaveTextContent(
      [
        'Shared expense',
        'Food',
        'recorded by Alice',
        formatDate('2026-07-02T00:00:00.000Z'),
        formatAmount(5000, 'LKR'),
      ].join(', '),
    );
    expect(fuelSummary).toHaveTextContent(
      [
        'Loan',
        'recorded by Bob',
        formatDate('2026-07-03T00:00:00.000Z'),
        formatAmount(2500, 'LKR'),
      ].join(', '),
    );

    expect(dinner).toHaveAccessibleName('View details for Dinner at the lodge');
    expect(dinner).toHaveAccessibleDescription(
      [
        'Shared expense',
        'Food',
        'recorded by Alice',
        formatDate('2026-07-02T00:00:00.000Z'),
        formatAmount(5000, 'LKR'),
      ].join(', '),
    );
    expect(fuel).toHaveAccessibleName('View details for Cash for fuel');
    expect(fuel).toHaveAccessibleDescription(
      [
        'Loan',
        'recorded by Bob',
        formatDate('2026-07-03T00:00:00.000Z'),
        formatAmount(2500, 'LKR'),
      ].join(', '),
    );
  });

  it('shows the empty state when there are no events', () => {
    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1' }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    mockedUseInfiniteEvents.mockReturnValue({
      data: { pages: [{ items: [], page: 1, pageSize: 50, total: 0, totalPages: 0 }] },
      isLoading: false,
      isError: false,
      isFetchingNextPage: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    } as never);

    renderExpensesPage();
    expect(screen.getByText('No expenses yet')).toBeInTheDocument();
  });

  it('labels non-expense events clearly and supports loading more pages', async () => {
    const user = userEvent.setup();
    const fetchNextPage = vi.fn();
    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1' }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    mockedUseInfiniteEvents.mockReturnValue({
      data: {
        pages: [
          {
            items: [
              makeEvent({
                id: 'e2',
                type: 'LOAN',
                notes: 'Cash for fuel',
                category: null,
                createdBy: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
              }),
            ],
            page: 1,
            pageSize: 50,
            total: 1,
            totalPages: 2,
          },
        ],
      },
      isLoading: false,
      isError: false,
      isFetchingNextPage: false,
      hasNextPage: true,
      fetchNextPage,
      refetch: vi.fn(),
    } as never);

    renderExpensesPage();

    const row = screen.getByRole('button', { name: 'View details for Cash for fuel' });
    expect(row).toHaveTextContent('Loan');
    expect(row).toHaveTextContent('recorded by Alice');
    expect(row).not.toHaveTextContent('Shared expense');

    await user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(fetchNextPage).toHaveBeenCalledOnce();
  });

  it('counts all business events as activities and shows no count while loading', () => {
    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1', name: 'Kandy → Ella' }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    // Mixed activity mirroring the live simulation: 5 shared expenses +
    // 4 settlements, 1 loan, 1 repayment, 1 refund, 1 adjustment = 13 events.
    const types = [
      'SHARED_EXPENSE',
      'SHARED_EXPENSE',
      'SHARED_EXPENSE',
      'SHARED_EXPENSE',
      'SHARED_EXPENSE',
      'SETTLEMENT',
      'SETTLEMENT',
      'SETTLEMENT',
      'SETTLEMENT',
      'LOAN',
      'REPAYMENT',
      'REFUND',
      'ADJUSTMENT',
    ] as const;
    const items = types.map((type, index) =>
      makeEvent({ id: `e${index + 1}`, type, notes: `Entry ${index + 1}` }),
    );
    mockedUseInfiniteEvents.mockReturnValue({
      data: {
        pages: [{ items, page: 1, pageSize: 50, total: 13, totalPages: 1 }],
      },
      isLoading: false,
      isError: false,
      isFetchingNextPage: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    } as never);
    const { unmount } = renderExpensesPage();

    expect(
      screen.getByText('13 activities in Kandy → Ella'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/13 expense/)).toBeNull();
    unmount();

    // While the activity list is still loading, no count is shown at all.
    mockedUseInfiniteEvents.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      isFetchingNextPage: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    } as never);
    renderExpensesPage();

    expect(screen.getByText('Loading activities…')).toBeInTheDocument();
    expect(screen.queryByText(/0 activit/)).toBeNull();
  });

  it('opens the details modal when an expense row is clicked', async () => {
    const user = userEvent.setup();
    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1' }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    mockedUseInfiniteEvents.mockReturnValue({
      data: {
        pages: [
          {
            items: [
              makeEvent({
                metadata: {
                  payers: [{ memberId: 'm1', amountPaid: 5000 }],
                  split: { method: 'EQUAL', participantIds: ['m1', 'm2'] },
                },
                postings: [
                  { id: 'p1', businessEventId: 'e1', memberId: 'm1', amount: 2500, createdAt: '2026-07-02T00:00:00.000Z' },
                  { id: 'p2', businessEventId: 'e1', memberId: 'm2', amount: -2500, createdAt: '2026-07-02T00:00:00.000Z' },
                ],
              }),
            ],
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

    renderExpensesPage();

    await user.click(
      screen.getByRole('button', { name: 'View details for Dinner at the lodge' }),
    );

    expect(
      screen.getByRole('heading', { name: 'Shared expense details' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Paid by')).toBeInTheDocument();
    expect(screen.getByText('Who owes what')).toBeInTheDocument();
  });

  it('shows Add expense as the primary action and secondary actions in More actions for writers, and hides them for VIEWER', async () => {
    const user = userEvent.setup();
    const membersFor = (role: 'MEMBER' | 'ADMIN' | 'OWNER' | 'VIEWER') => [
      mockMember({ id: 'm1', userId: 'u1', role }),
    ];
    mockEventsPageData();

    for (const role of ['MEMBER', 'ADMIN', 'OWNER'] as const) {
      mockedUseTrip.mockReturnValue({
        data: mockTrip({ id: 't1', members: membersFor(role) }),
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
      } as never);
      const { unmount } = renderExpensesPage();
      expect(screen.getByRole('button', { name: 'Add expense' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Loan' })).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Record payment' }),
      ).not.toBeInTheDocument();
      const trigger = screen.getByRole('button', { name: 'More actions' });
      expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');

      const menu = await openMoreActions(user);
      expect(within(menu).getByRole('menuitem', { name: 'Loan' })).toBeInTheDocument();
      expect(
        within(menu).getByRole('menuitem', { name: 'Record payment' }),
      ).toBeInTheDocument();
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      unmount();
    }

    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1', members: membersFor('VIEWER') }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderExpensesPage();

    expect(screen.queryByRole('button', { name: 'Add expense' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Loan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    // Read access stays available.
    expect(screen.getByText('Dinner at the lodge')).toBeInTheDocument();
  });

  it('shows the empty-state Add expense action only for writers on active trips', () => {
    mockedUseInfiniteEvents.mockReturnValue({
      data: { pages: [{ items: [], page: 1, pageSize: 50, total: 0, totalPages: 0 }] },
      isLoading: false,
      isError: false,
      isFetchingNextPage: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    } as never);
    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1', members: [mockMember({ role: 'MEMBER' })] }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    const writerRender = renderExpensesPage();
    expect(screen.getByText('No expenses yet')).toBeInTheDocument();
    expect(
      screen.getByText(
        "Add your first expense to start tracking this trip's spending.",
      ),
    ).toBeInTheDocument();
    // Header action plus the empty-state action.
    expect(screen.getAllByRole('button', { name: 'Add expense' })).toHaveLength(2);
    writerRender.unmount();

    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1', members: [mockMember({ role: 'VIEWER' })] }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    const viewerRender = renderExpensesPage();
    expect(screen.getByText('No expenses yet')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Members with edit access can record expenses and other activity here.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Add your first expense/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add expense' })).not.toBeInTheDocument();
    viewerRender.unmount();
  });

  it.each(['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'] as const)(
    'shows the archived read-only empty copy and no Add expense for a %s',
    (role) => {
      mockedUseInfiniteEvents.mockReturnValue({
        data: { pages: [{ items: [], page: 1, pageSize: 50, total: 0, totalPages: 0 }] },
        isLoading: false,
        isError: false,
        isFetchingNextPage: false,
        hasNextPage: false,
        fetchNextPage: vi.fn(),
        refetch: vi.fn(),
      } as never);
      mockedUseTrip.mockReturnValue({
        data: mockTrip({
          id: 't1',
          status: 'ARCHIVED',
          members: [mockMember({ role })],
        }),
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
      } as never);

      renderExpensesPage();

      expect(screen.getByText('No expenses yet')).toBeInTheDocument();
      expect(
        screen.getByText(
          'This trip is archived and read-only. Nothing has been recorded in it yet.',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Add expense' })).not.toBeInTheDocument();
      expect(
        screen.queryByText(
          'Members with edit access can record expenses and other activity here.',
        ),
      ).toBeNull();
      expect(screen.queryByText(/Add your first expense/)).toBeNull();
    },
  );

  it('shows the read-only banner and hides write controls on archived trips while keeping reads', () => {
    mockedUseTrip.mockReturnValue({
      data: mockTrip({
        id: 't1',
        status: 'ARCHIVED',
        members: [mockMember({ role: 'OWNER' })],
      }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    mockedUseInfiniteEvents.mockReturnValue({
      data: { pages: [{ items: [makeEvent()], page: 1, pageSize: 50, total: 1, totalPages: 1 }] },
      isLoading: false,
      isError: false,
      isFetchingNextPage: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    } as never);
    useUIStore.setState({ addExpenseModalOpen: true });

    renderExpensesPage();

    expect(
      screen.getByText('This trip is archived and read-only'),
    ).toBeInTheDocument();
    for (const name of [
      'More actions',
      'Loan',
      'Record payment',
      'Adjust balances',
      'Add expense',
    ]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(document.querySelector('.expenses-actions')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Dinner at the lodge')).toBeInTheDocument();
  });

  it('shows Adjust balances only for ADMIN and OWNER on active trips', async () => {
    const user = userEvent.setup();
    mockEventsPageData();

    for (const role of ['OWNER', 'ADMIN'] as const) {
      mockedUseTrip.mockReturnValue({
        data: mockTrip({ id: 't1', members: [mockMember({ role })] }),
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
      } as never);
      const { unmount } = renderExpensesPage();
      await openMoreActions(user);
      await user.click(screen.getByRole('menuitem', { name: 'Adjust balances' }));
      expect(screen.getByRole('dialog', { name: 'Adjust balances' })).toBeInTheDocument();
      unmount();
    }

    for (const role of ['MEMBER', 'VIEWER'] as const) {
      mockedUseTrip.mockReturnValue({
        data: mockTrip({ id: 't1', members: [mockMember({ role })] }),
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
      } as never);
      const { unmount } = renderExpensesPage();
      if (role === 'MEMBER') {
        const menu = await openMoreActions(user);
        expect(
          within(menu).queryByRole('menuitem', { name: 'Adjust balances' }),
        ).not.toBeInTheDocument();
      } else {
        expect(
          screen.queryByRole('button', { name: 'More actions' }),
        ).not.toBeInTheDocument();
      }
      expect(screen.queryByRole('menuitem', { name: 'Adjust balances' })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('opens each secondary modal from More actions and restores focus to the trigger', async () => {
    const user = userEvent.setup();
    mockEventsPageData();
    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1', members: [mockMember({ role: 'MEMBER' })] }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);

    renderExpensesPage();
    const trigger = screen.getByRole('button', { name: 'More actions' });
    const cases = [
      { item: 'Loan', dialogName: 'Record a loan' },
      { item: 'Record payment', dialogName: 'Record a payment' },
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

  it.each(['MEMBER', 'ADMIN', 'OWNER'] as const)(
    'lets %s open the refund modal from an eligible event details view',
    async (role) => {
      const user = userEvent.setup();
      mockedUseTrip.mockReturnValue({
        data: mockTrip({ id: 't1', members: [mockMember({ role })] }),
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
      } as never);
      mockedUseInfiniteEvents.mockReturnValue({
        data: {
          pages: [
            {
              items: [makeEvent({ amount: 5000, refundedTotal: 1000 })],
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

      const { unmount } = renderExpensesPage();
      await user.click(
        screen.getByRole('button', { name: 'View details for Dinner at the lodge' }),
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
      unmount();
    },
  );

  it('returns focus to the originating row after closing a refund opened from details', async () => {
    const user = userEvent.setup();
    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1', members: [mockMember({ role: 'MEMBER' })] }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    mockedUseInfiniteEvents.mockReturnValue({
      data: {
        pages: [
          {
            items: [makeEvent({ amount: 5000, refundedTotal: 1000 })],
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

    renderExpensesPage();
    const row = screen.getByRole('button', {
      name: 'View details for Dinner at the lodge',
    });
    await user.click(row);
    await user.click(screen.getByRole('button', { name: 'Refund' }));
    expect(screen.getByRole('dialog', { name: 'Record a refund' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(row).toHaveFocus());
  });

  it('hides the Refund action for VIEWER and archived trips', async () => {
    const user = userEvent.setup();
    mockedUseInfiniteEvents.mockReturnValue({
      data: {
        pages: [
          {
            items: [makeEvent({ amount: 5000, refundedTotal: 0 })],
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

    for (const trip of [
      mockTrip({ id: 't1', members: [mockMember({ role: 'VIEWER' })] }),
      mockTrip({
        id: 't1',
        status: 'ARCHIVED',
        members: [mockMember({ role: 'OWNER' })],
      }),
    ]) {
      mockedUseTrip.mockReturnValue({
        data: trip,
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
      } as never);
      const { unmount } = renderExpensesPage();
      await user.click(
        screen.getByRole('button', { name: 'View details for Dinner at the lodge' }),
      );
      expect(
        screen.getByRole('heading', { name: 'Shared expense details' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Refund' })).not.toBeInTheDocument();
      unmount();
    }
  });
});

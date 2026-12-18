import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { LedgerPage } from '@/pages/trips/LedgerPage';
import { useAuthStore } from '@/store/auth.store';
import { mockAuthResponse, mockMember, mockTrip } from '@/test/fixtures';
import { createTestQueryClient } from '@/test/testUtils';
import type { MemberLedgerResponse } from '@/api/types';

vi.mock('@/hooks/useTrips', () => ({
  useTrip: vi.fn(),
}));

vi.mock('@/hooks/useLedger', () => ({
  useMemberLedger: vi.fn(),
}));

import { useTrip } from '@/hooks/useTrips';
import { useMemberLedger } from '@/hooks/useLedger';

const mockedUseTrip = vi.mocked(useTrip);
const mockedUseMemberLedger = vi.mocked(useMemberLedger);

const MEMBERS = [
  mockMember(),
  mockMember({
    id: 'm2',
    userId: 'u2',
    role: 'MEMBER',
    user: { id: 'u2', name: 'Bob', email: 'bob@example.com' },
  }),
];

const ALICE_LEDGER: MemberLedgerResponse = {
  memberId: 'm1',
  userName: 'Alice',
  currentBalance: 5000,
  page: 1,
  pageSize: 50,
  total: 2,
  totalPages: 1,
  items: [
    {
      entryId: 'p1',
      amount: 5000,
      createdAt: '2026-07-02T10:00:00.000Z',
      runningBalance: 5000,
      businessEvent: {
        id: 'e1',
        type: 'SHARED_EXPENSE',
        notes: 'Dinner at the lodge',
        category: 'food',
        amount: 10000,
        createdAt: '2026-07-02T10:00:00.000Z',
        createdById: 'u1',
        createdBy: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
        refundOfId: null,
      },
    },
    {
      entryId: 'p2',
      amount: -2000,
      createdAt: '2026-07-03T10:00:00.000Z',
      runningBalance: 3000,
      businessEvent: {
        id: 'e2',
        type: 'LOAN',
        notes: 'Cash for fuel',
        category: 'Transport',
        amount: 2000,
        createdAt: '2026-07-03T10:00:00.000Z',
        createdById: 'u2',
        createdBy: { id: 'u2', name: 'Bob', email: 'bob@example.com' },
        refundOfId: null,
      },
    },
  ],
};

const BOB_LEDGER: MemberLedgerResponse = {
  memberId: 'm2',
  userName: 'Bob',
  currentBalance: -5000,
  page: 1,
  pageSize: 50,
  total: 1,
  totalPages: 1,
  items: [
    {
      entryId: 'p3',
      amount: -5000,
      createdAt: '2026-07-02T10:00:00.000Z',
      runningBalance: -5000,
      businessEvent: {
        id: 'e1',
        type: 'SHARED_EXPENSE',
        notes: 'Dinner at the lodge',
        category: 'food',
        amount: 10000,
        createdAt: '2026-07-02T10:00:00.000Z',
        createdById: 'u1',
        createdBy: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
        refundOfId: null,
      },
    },
  ],
};

function mockLedger(overrides: Record<string, unknown> = {}) {
  mockedUseMemberLedger.mockImplementation(
    (_tripId, memberId) =>
      ({
        data: memberId === 'm2' ? BOB_LEDGER : ALICE_LEDGER,
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
        ...overrides,
      }) as never,
  );
}

beforeEach(() => {
  mockedUseTrip.mockReset();
  mockedUseMemberLedger.mockReset();
  useAuthStore.setState({
    user: mockAuthResponse.user,
    token: 'access-token',
    refreshToken: 'refresh-token',
    isAuthenticated: true,
  });
  mockedUseTrip.mockReturnValue({
    data: mockTrip({
      id: 't1',
      name: 'Kandy → Ella',
      currency: 'LKR',
      members: MEMBERS,
    }),
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
  mockLedger();
});

function renderLedgerPage(route = '/trips/t1/ledger') {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path="/trips/:tripId/ledger" element={<LedgerPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('LedgerPage', () => {
  it('renders member chips, summary and labelled ledger activity', () => {
    renderLedgerPage();

    expect(
      screen.getByRole('heading', { name: 'Member Ledger' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Kandy → Ella/)).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Alice' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Bob' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    expect(mockedUseMemberLedger).toHaveBeenCalledWith('t1', 'm1');

    const positionCard = screen
      .getByText('Current position')
      .closest('.ledger-summary-card') as HTMLElement;
    expect(within(positionCard).getByText('+ Rs 50.00')).toBeInTheDocument();
    expect(
      within(positionCard).getByText('Alice should receive this'),
    ).toBeInTheDocument();

    const activityCard = screen
      .getByText('Activity')
      .closest('.ledger-summary-card') as HTMLElement;
    expect(within(activityCard).getByText('2')).toBeInTheDocument();
    expect(within(activityCard).getByText('money movements')).toBeInTheDocument();

    expect(screen.getByText('Dinner at the lodge')).toBeInTheDocument();
    expect(screen.getByText('Cash for fuel')).toBeInTheDocument();
    expect(screen.getByText('Shared expense')).toBeInTheDocument();
    expect(screen.getByText('Loan')).toBeInTheDocument();
    expect(screen.getByText('Food')).toBeInTheDocument();
    expect(screen.getByText('Transport')).toBeInTheDocument();

    const rows = document.querySelectorAll('.ledger-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('recorded by Alice');
    expect(rows[0]).toHaveTextContent('+ Rs 50.00');
    expect(rows[0]).toHaveTextContent('running + Rs 50.00');
    expect(rows[1]).toHaveTextContent('recorded by Bob');
    expect(rows[1]).toHaveTextContent('− Rs 20.00');
    expect(rows[1]).toHaveTextContent('running + Rs 30.00');
  });

  it('preselects a member from the query param', () => {
    renderLedgerPage('/trips/t1/ledger?member=m2');

    expect(mockedUseMemberLedger).toHaveBeenCalledWith('t1', 'm2');
    expect(screen.getByRole('button', { name: 'Bob' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Alice' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    const positionCard = screen
      .getByText('Current position')
      .closest('.ledger-summary-card') as HTMLElement;
    expect(within(positionCard).getByText('− Rs 50.00')).toBeInTheDocument();
    expect(
      within(positionCard).getByText('Bob owes this'),
    ).toBeInTheDocument();
  });

  it('switches members when a chip is clicked', async () => {
    const user = userEvent.setup();
    renderLedgerPage();

    await user.click(screen.getByRole('button', { name: 'Bob' }));

    await waitFor(() => {
      expect(mockedUseMemberLedger).toHaveBeenLastCalledWith('t1', 'm2');
    });
    expect(screen.getByRole('button', { name: 'Bob' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Alice' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('shows the read-only banner on archived trips and keeps the ledger readable', () => {
    mockedUseTrip.mockReturnValue({
      data: mockTrip({
        id: 't1',
        name: 'Kandy → Ella',
        currency: 'LKR',
        status: 'ARCHIVED',
        members: MEMBERS,
      }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderLedgerPage();

    expect(
      screen.getByText('This trip is archived and read-only'),
    ).toBeInTheDocument();
    expect(screen.getByText('Dinner at the lodge')).toBeInTheDocument();
    expect(screen.getByText('Cash for fuel')).toBeInTheDocument();
  });

  it('shows loading, error/retry and empty states', async () => {
    const user = userEvent.setup();
    mockedUseMemberLedger.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: vi.fn(),
    } as never);
    const { unmount } = renderLedgerPage();
    expect(screen.getByText('Loading member ledger…')).toBeInTheDocument();
    unmount();

    const refetch = vi.fn();
    mockedUseMemberLedger.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    } as never);
    const errorRender = renderLedgerPage();
    expect(
      screen.getByText("We could not load this member's ledger."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledOnce();
    errorRender.unmount();

    mockedUseMemberLedger.mockReturnValue({
      data: {
        ...ALICE_LEDGER,
        items: [],
        total: 0,
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderLedgerPage();
    expect(screen.getByText('No activity yet')).toBeInTheDocument();
  });
});

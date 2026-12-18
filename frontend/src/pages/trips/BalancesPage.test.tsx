import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { BalancesPage } from '@/pages/trips/BalancesPage';
import { useAuthStore } from '@/store/auth.store';
import { mockAuthResponse, mockMember, mockTrip } from '@/test/fixtures';
import { createTestQueryClient } from '@/test/testUtils';

vi.mock('@/hooks/useTrips', () => ({
  useTrip: vi.fn(),
}));

vi.mock('@/hooks/useLedger', () => ({
  useBalances: vi.fn(),
}));

import { useTrip } from '@/hooks/useTrips';
import { useBalances } from '@/hooks/useLedger';

const mockedUseTrip = vi.mocked(useTrip);
const mockedUseBalances = vi.mocked(useBalances);

const MEMBERS = [
  mockMember(),
  mockMember({
    id: 'm2',
    userId: 'u2',
    role: 'MEMBER',
    user: { id: 'u2', name: 'Bob', email: 'bob@example.com' },
  }),
  mockMember({
    id: 'm3',
    userId: 'u3',
    role: 'MEMBER',
    user: { id: 'u3', name: 'Carol', email: 'carol@example.com' },
  }),
];

beforeEach(() => {
  mockedUseTrip.mockReset();
  mockedUseBalances.mockReset();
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
  mockedUseBalances.mockReturnValue({
    data: {
      tripId: 't1',
      totalSum: 0,
      balances: [
        {
          memberId: 'm2',
          userId: 'u2',
          userName: 'Bob',
          userEmail: 'bob@example.com',
          role: 'MEMBER',
          balance: -50000,
        },
        {
          memberId: 'm1',
          userId: 'u1',
          userName: 'Alice',
          userEmail: 'alice@example.com',
          role: 'OWNER',
          balance: 50000,
        },
        {
          memberId: 'm3',
          userId: 'u3',
          userName: 'Carol',
          userEmail: 'carol@example.com',
          role: 'MEMBER',
          balance: 0,
        },
      ],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
});

function renderBalancesPage() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={['/trips/t1/balances']}>
        <Routes>
          <Route path="/trips/:tripId/balances" element={<BalancesPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('BalancesPage', () => {
  it('shows the balance chart, member positions and links to settle up and ledgers', () => {
    renderBalancesPage();

    expect(
      screen.getByRole('heading', { name: 'Trip Balances' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Kandy → Ella/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settle up' })).toHaveAttribute(
      'href',
      '/trips/t1/settle',
    );

    // Hero chart.
    expect(
      screen.getByRole('heading', { name: 'Where everyone stands' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Alice (you) is owed Rs 500.00')).toBeInTheDocument();
    expect(screen.getByText('Bob owes Rs 500.00')).toBeInTheDocument();
    expect(screen.getByText('Carol is square')).toBeInTheDocument();

    // Exact member positions.
    expect(
      screen.getByRole('heading', { name: 'Member positions' }),
    ).toBeInTheDocument();

    const aliceLink = screen.getByRole('link', {
      name: /View ledger for.*Alice/,
    });
    expect(aliceLink).toHaveAttribute(
      'href',
      '/trips/t1/ledger?member=m1',
    );
    expect(aliceLink).toHaveTextContent('Alice');
    expect(aliceLink).toHaveTextContent('(You)');
    expect(aliceLink).toHaveTextContent('OWNER');
    expect(aliceLink).toHaveTextContent('Should receive');
    expect(aliceLink).toHaveTextContent('+ Rs 500.00');

    const bobLink = screen.getByRole('link', {
      name: /View ledger for.*Bob/,
    });
    expect(bobLink).toHaveAttribute('href', '/trips/t1/ledger?member=m2');
    expect(bobLink).toHaveTextContent('Owes');
    expect(bobLink).toHaveTextContent('− Rs 500.00');

    const carolLink = screen.getByRole('link', {
      name: /View ledger for.*Carol/,
    });
    expect(carolLink).toHaveTextContent('Settled up');
    expect(carolLink).toHaveTextContent('Rs 0.00');
  });

  it('shows the chart loading state and hides positions until loaded', () => {
    mockedUseBalances.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderBalancesPage();

    expect(screen.getByText('Loading balances…')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Member positions' }),
    ).toBeNull();
  });

  it('shows the chart error state with retry and the empty state', async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockedUseBalances.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    } as never);
    const { unmount } = renderBalancesPage();

    expect(
      screen.getByText('We could not load member balances.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledOnce();
    unmount();

    mockedUseBalances.mockReturnValue({
      data: { tripId: 't1', totalSum: 0, balances: [] },
      isLoading: false,
      isError: false,
      refetch,
    } as never);
    renderBalancesPage();

    expect(screen.getByText('No member balances yet.')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Member positions' }),
    ).toBeNull();
  });

  it('shows trip error with retry', async () => {
    const user = userEvent.setup();
    const refetchTrip = vi.fn();
    mockedUseTrip.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: refetchTrip,
    } as never);
    renderBalancesPage();

    expect(
      screen.getByText('We could not load this trip.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetchTrip).toHaveBeenCalledOnce();
  });

  it('shows the read-only banner on archived trips and keeps balances and ledger links viewable', () => {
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
    renderBalancesPage();

    expect(
      screen.getByText('This trip is archived and read-only'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Member positions' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Settle up' }),
    ).toHaveAttribute('href', '/trips/t1/settle');
    expect(
      screen.getByRole('link', { name: /View ledger for.*Alice/ }),
    ).toBeInTheDocument();
  });
});

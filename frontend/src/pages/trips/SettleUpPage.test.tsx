import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { SettleUpPage } from '@/pages/trips/SettleUpPage';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { mockAuthResponse, mockMember, mockTrip } from '@/test/fixtures';
import { createTestQueryClient } from '@/test/testUtils';
import type { SuggestedSettlement, TripMember } from '@/api/types';

vi.mock('@/hooks/useTrips', () => ({
  useTrip: vi.fn(),
}));

vi.mock('@/hooks/useSettlements', () => ({
  useSuggestions: vi.fn(),
}));

vi.mock('@/hooks/useEvents', () => ({
  useCreateCashMovement: vi.fn(),
}));

import { useTrip } from '@/hooks/useTrips';
import { useSuggestions } from '@/hooks/useSettlements';
import { useCreateCashMovement } from '@/hooks/useEvents';

const mockedUseTrip = vi.mocked(useTrip);
const mockedUseSuggestions = vi.mocked(useSuggestions);
const mockedUseCreateCashMovement = vi.mocked(useCreateCashMovement);

const SUGGESTIONS: SuggestedSettlement[] = [
  {
    fromMemberId: 'm2',
    fromMemberName: 'Bob',
    toMemberId: 'm1',
    toMemberName: 'Alice',
    amount: 50000,
  },
  {
    fromMemberId: 'm3',
    fromMemberName: 'Carol',
    toMemberId: 'm1',
    toMemberName: 'Alice',
    amount: 25000,
  },
];

let mutateAsync: ReturnType<typeof vi.fn>;

beforeEach(() => {
  mockedUseTrip.mockReset();
  mockedUseSuggestions.mockReset();
  mockedUseCreateCashMovement.mockReset();
  mutateAsync = vi.fn().mockResolvedValue({});
  mockedUseCreateCashMovement.mockReturnValue({ mutateAsync } as never);
  useUIStore.setState({ toasts: [] });
  useAuthStore.setState({
    user: mockAuthResponse.user,
    token: 'access-token',
    refreshToken: 'refresh-token',
    isAuthenticated: true,
  });

  mockedUseTrip.mockReturnValue({
    data: mockTrip({ id: 't1', name: 'Kandy → Ella', currency: 'LKR' }),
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

function renderSettlePage() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={['/trips/t1/settle']}>
        <Routes>
          <Route path="/trips/:tripId/settle" element={<SettleUpPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('SettleUpPage', () => {
  it('renders backend suggestions and records a settlement', async () => {
    const user = userEvent.setup();
    renderSettlePage();

    expect(screen.getByRole('heading', { name: 'Settle up' })).toBeInTheDocument();
    expect(screen.getByText(/Kandy → Ella/)).toBeInTheDocument();

    const card = screen.getByRole('region', { name: 'Bob pays Alice' });
    expect(within(card).getByText('Bob')).toBeInTheDocument();
    expect(within(card).getByText('Alice')).toBeInTheDocument();
    expect(within(card).getByText('Rs 500.00')).toBeInTheDocument();

    await user.click(
      within(card).getByRole('button', {
        name: 'Record payment from Bob to Alice (Rs 500.00)',
      }),
    );

    await waitFor(() => {
      expect(mutateAsync).toHaveBeenCalledWith({
        cashPayerMemberId: 'm2',
        cashReceiverMemberId: 'm1',
        amount: 50000,
        type: 'SETTLEMENT',
        notes: 'Settlement: Bob → Alice',
      });
    });

    await waitFor(() => {
      expect(useUIStore.getState().toasts).toEqual([
        expect.objectContaining({
          message: 'Recorded settlement of Rs 500.00',
          type: 'success',
        }),
      ]);
    });
  });

  it('disables only the pending transfer card while a payment is in flight', async () => {
    const user = userEvent.setup();
    let resolvePayment: (value: unknown) => void = () => {};
    mutateAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePayment = resolve;
        }),
    );
    renderSettlePage();

    const bobCard = screen.getByRole('region', { name: 'Bob pays Alice' });
    const carolCard = screen.getByRole('region', { name: 'Carol pays Alice' });
    const bobButton = within(bobCard).getByRole('button', {
      name: 'Record payment from Bob to Alice (Rs 500.00)',
    });
    const carolButton = within(carolCard).getByRole('button', {
      name: 'Record payment from Carol to Alice (Rs 250.00)',
    });

    await user.click(bobButton);

    expect(bobButton).toBeDisabled();
    expect(carolButton).not.toBeDisabled();
    expect(mutateAsync).toHaveBeenCalledTimes(1);

    resolvePayment({});
    await waitFor(() => expect(bobButton).not.toBeDisabled());
  });

  it('renders long member names in full', () => {
    mockedUseSuggestions.mockReturnValue({
      data: {
        tripId: 't1',
        suggestedSettlements: [
          {
            fromMemberId: 'm2',
            fromMemberName: 'Alexandria Montgomery-Wellington',
            toMemberId: 'm1',
            toMemberName: 'Hirushikanth Manamperi',
            amount: 50000,
          },
        ],
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderSettlePage();

    expect(
      screen.getByText('Alexandria Montgomery-Wellington'),
    ).toBeInTheDocument();
    expect(screen.getByText('Hirushikanth Manamperi')).toBeInTheDocument();
    expect(
      screen.getByRole('region', {
        name: 'Alexandria Montgomery-Wellington pays Hirushikanth Manamperi',
      }),
    ).toBeInTheDocument();
  });

  it('shows an error toast when recording a settlement fails', async () => {
    const user = userEvent.setup();
    mutateAsync.mockRejectedValue(new Error('Insufficient permissions'));
    renderSettlePage();

    const card = screen.getByRole('region', { name: 'Bob pays Alice' });
    const button = within(card).getByRole('button', {
      name: 'Record payment from Bob to Alice (Rs 500.00)',
    });
    await user.click(button);

    await waitFor(() => {
      expect(useUIStore.getState().toasts).toEqual([
        expect.objectContaining({
          message: 'Insufficient permissions',
          type: 'error',
        }),
      ]);
    });
    await waitFor(() => expect(button).not.toBeDisabled());
  });

  it('announces pending feedback immediately and confirms inline once the API accepts the payment', async () => {
    const user = userEvent.setup();
    let resolvePayment: (value: unknown) => void = () => {};
    mutateAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePayment = resolve;
        }),
    );
    renderSettlePage();

    const card = screen.getByRole('region', { name: 'Bob pays Alice' });
    await user.click(
      within(card).getByRole('button', {
        name: 'Record payment from Bob to Alice (Rs 500.00)',
      }),
    );

    // Pending feedback precedes POST resolution and is never labelled
    // as success; no success surface exists yet.
    expect(screen.getByText('Recording payment…')).toBeInTheDocument();
    expect(screen.queryByText(/Payment recorded/)).toBeNull();
    expect(useUIStore.getState().toasts).toEqual([]);

    resolvePayment({});
    await waitFor(() => {
      expect(screen.getByText(/Payment recorded: Bob → Alice/)).toBeInTheDocument();
    });
    const confirmation = screen
      .getByText(/Payment recorded: Bob → Alice/)
      .closest('div.settle-confirmation') as HTMLElement;
    expect(within(confirmation).getByText('Rs 500.00')).toBeInTheDocument();
    await waitFor(() => {
      expect(useUIStore.getState().toasts).toEqual([
        expect.objectContaining({
          message: 'Recorded settlement of Rs 500.00',
          type: 'success',
        }),
      ]);
    });
    // The pending announcement clears with the request.
    expect(screen.queryByText('Recording payment…')).toBeNull();
  });

  it('replaces the inline confirmation when a second payment is recorded', async () => {
    const user = userEvent.setup();
    mutateAsync.mockResolvedValue({});
    renderSettlePage();

    const bobCard = screen.getByRole('region', { name: 'Bob pays Alice' });
    await user.click(
      within(bobCard).getByRole('button', {
        name: 'Record payment from Bob to Alice (Rs 500.00)',
      }),
    );
    await waitFor(() => {
      expect(screen.getByText(/Payment recorded: Bob → Alice/)).toBeInTheDocument();
    });

    const carolCard = screen.getByRole('region', { name: 'Carol pays Alice' });
    await user.click(
      within(carolCard).getByRole('button', {
        name: 'Record payment from Carol to Alice (Rs 250.00)',
      }),
    );
    await waitFor(() => {
      expect(
        screen.getByText(/Payment recorded: Carol → Alice/),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText(/Payment recorded: Bob → Alice/)).toBeNull();
  });

  it('clears pending feedback with no success surface when recording fails', async () => {
    const user = userEvent.setup();
    mutateAsync.mockRejectedValue(new Error('Insufficient permissions'));
    renderSettlePage();

    const card = screen.getByRole('region', { name: 'Bob pays Alice' });
    const button = within(card).getByRole('button', {
      name: 'Record payment from Bob to Alice (Rs 500.00)',
    });
    await user.click(button);

    await waitFor(() =>
      expect(screen.queryByText('Recording payment…')).toBeNull(),
    );
    expect(screen.queryByText(/Payment recorded/)).toBeNull();
    await waitFor(() => {
      expect(useUIStore.getState().toasts).toEqual([
        expect.objectContaining({
          message: 'Insufficient permissions',
          type: 'error',
        }),
      ]);
    });
    await waitFor(() => expect(button).not.toBeDisabled());
  });

  it('shows the no-activity empty state with trip links for a writable member', () => {
    mockedUseSuggestions.mockReturnValue({
      data: { tripId: 't1', suggestedSettlements: [] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderSettlePage();

    expect(
      screen.getByRole('heading', { name: 'Nothing to settle yet' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Add an expense in Kandy → Ella and suggested transfers will appear here.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View expenses' })).toHaveAttribute(
      'href',
      '/trips/t1/expenses',
    );
    expect(screen.getByRole('link', { name: 'Trip overview' })).toHaveAttribute(
      'href',
      '/trips/t1',
    );
    expect(
      screen.queryByRole('button', { name: /^Record payment/ }),
    ).toBeNull();
  });

  it('renders the permission-aware empty-state matrix', () => {
    mockedUseSuggestions.mockReturnValue({
      data: { tripId: 't1', suggestedSettlements: [] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);

    const cases = [
      {
        name: 'writable member with recorded activity',
        trip: mockTrip({
          id: 't1',
          name: 'Kandy → Ella',
          _count: { businessEvents: 5 },
          members: [mockMember({ id: 'm1', userId: 'u1', role: 'OWNER' })],
        }),
        title: 'Everyone is square',
        description:
          'All transfers in Kandy → Ella are recorded. New activity will refresh the suggestions here.',
      },
      {
        name: 'viewer with recorded activity',
        trip: mockTrip({
          id: 't1',
          name: 'Kandy → Ella',
          _count: { businessEvents: 5 },
          members: [mockMember({ id: 'm1', userId: 'u1', role: 'VIEWER' })],
        }),
        title: 'Everyone is square',
        description: 'All balances in Kandy → Ella are settled.',
      },
      {
        name: 'viewer with no recorded activity',
        trip: mockTrip({
          id: 't1',
          name: 'Kandy → Ella',
          _count: { businessEvents: 0 },
          members: [mockMember({ id: 'm1', userId: 'u1', role: 'VIEWER' })],
        }),
        title: 'No activity yet',
        description: 'Kandy → Ella has no recorded activity yet.',
      },
      {
        name: 'archived trip',
        trip: mockTrip({
          id: 't1',
          name: 'Kandy → Ella',
          status: 'ARCHIVED',
          _count: { businessEvents: 5 },
          members: [mockMember({ id: 'm1', userId: 'u1', role: 'OWNER' })],
        }),
        title: 'Everyone is square',
        description: 'All balances in Kandy → Ella are settled.',
      },
    ];

    for (const entry of cases) {
      mockedUseTrip.mockReturnValue({
        data: entry.trip,
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
      } as never);
      const { unmount } = renderSettlePage();

      expect(
        screen.getByRole('heading', { name: entry.title }),
        `${entry.name} title`,
      ).toBeInTheDocument();
      expect(
        screen.getByText(entry.description),
        `${entry.name} description`,
      ).toBeInTheDocument();
      expect(screen.queryByText(/Add an expense/i)).toBeNull();
      expect(
        screen.queryByRole('button', { name: /^Record payment/ }),
      ).not.toBeInTheDocument();
      unmount();
    }
  });

  it('shows loading and error/retry states for suggestions', async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockedUseSuggestions.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch,
    } as never);
    const { unmount } = renderSettlePage();

    expect(
      screen.getByText('Loading settlement suggestions…'),
    ).toBeInTheDocument();
    unmount();

    mockedUseSuggestions.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    } as never);
    renderSettlePage();

    expect(
      screen.getByText('We could not load settlement suggestions.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('hides Record payment for VIEWER and archived trips while keeping suggestions readable', () => {
    const members = [mockMember({ id: 'm1', userId: 'u1', role: 'VIEWER' })];
    mockedUseTrip.mockReturnValue({
      data: mockTrip({ id: 't1', name: 'Kandy → Ella', members }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    const { unmount } = renderSettlePage();

    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.getByText('Rs 500.00')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Record payment/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('This trip is archived and read-only')).not.toBeInTheDocument();
    unmount();

    const archivedMembers: TripMember[] = [
      mockMember({ id: 'm1', userId: 'u1', role: 'OWNER' }),
    ];
    mockedUseTrip.mockReturnValue({
      data: mockTrip({
        id: 't1',
        name: 'Kandy → Ella',
        status: 'ARCHIVED',
        members: archivedMembers,
      }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderSettlePage();

    expect(screen.getByText('This trip is archived and read-only')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Record payment/ }),
    ).not.toBeInTheDocument();
  });

  it('gives each payment action a unique name with payer, payee, and amount', () => {
    renderSettlePage();

    const expectedNames = [
      'Record payment from Bob to Alice (Rs 500.00)',
      'Record payment from Carol to Alice (Rs 250.00)',
    ];

    const buttons = screen.getAllByRole('button', {
      name: /^Record payment from /,
    });
    expect(buttons).toHaveLength(2);

    for (const name of expectedNames) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveTextContent('Record payment');
    }
    expect(new Set(expectedNames).size).toBe(expectedNames.length);
  });

  it('handles trip loading and trip error states', async () => {
    const user = userEvent.setup();
    const refetchTrip = vi.fn();
    mockedUseTrip.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: refetchTrip,
    } as never);
    const { unmount } = renderSettlePage();

    expect(screen.getByText('Loading trip…')).toBeInTheDocument();
    unmount();

    mockedUseTrip.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: refetchTrip,
    } as never);
    renderSettlePage();

    expect(
      screen.getByText('We could not load this trip.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetchTrip).toHaveBeenCalledOnce();
  });
});

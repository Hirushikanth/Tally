import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { QueryClientProvider } from '@tanstack/react-query';
import { AdjustBalancesModal } from '@/pages/trips/modals/AdjustBalancesModal';
import { useUIStore } from '@/store/ui.store';
import { createTestQueryClient } from '@/test/testUtils';
import { queryKeys } from '@/lib/queryKeys';
import { mockMember } from '@/test/fixtures';
import type { BusinessEvent, TripMember } from '@/api/types';

vi.mock('@/api/events', () => ({
  eventsApi: {
    createAdjustment: vi.fn(),
  },
}));

import { eventsApi } from '@/api/events';

const mockedCreateAdjustment = vi.mocked(eventsApi.createAdjustment);

function axiosError(message: string, status = 400) {
  return new AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    undefined,
    undefined,
    { data: { message }, status, statusText: 'Bad Request' } as never,
  );
}

const MEMBERS: TripMember[] = [
  mockMember({
    id: 'm1',
    userId: 'u1',
    role: 'ADMIN',
    user: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
  }),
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
    leftAt: '2026-07-05T00:00:00.000Z',
    user: { id: 'u3', name: 'Carol', email: 'carol@example.com' },
  }),
];

function makeAdjustment(): BusinessEvent {
  return {
    id: 'a1',
    tripId: 't1',
    type: 'ADJUSTMENT',
    notes: 'Correction',
    category: null,
    amount: 5000,
    createdById: 'u1',
    createdAt: '2026-07-02T00:00:00.000Z',
    refundOfId: null,
  };
}

function renderModal(
  overrides: {
    members?: TripMember[];
    onClose?: () => void;
  } = {},
) {
  const queryClient = createTestQueryClient();
  const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
  const onClose = overrides.onClose ?? vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <AdjustBalancesModal
        open
        tripId="t1"
        members={overrides.members ?? MEMBERS}
        currency="LKR"
        onClose={onClose}
      />
    </QueryClientProvider>,
  );
  return { onClose, invalidateSpy };
}

beforeEach(() => {
  mockedCreateAdjustment.mockReset();
  useUIStore.setState({ toasts: [] });
});

describe('AdjustBalancesModal', () => {
  it('lists only active members and explains the sign convention', () => {
    renderModal();

    expect(screen.getByLabelText('Alice')).toBeInTheDocument();
    expect(screen.getByLabelText('Bob')).toBeInTheDocument();
    expect(screen.queryByLabelText('Carol')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Adjust balances' })).toHaveTextContent(
      /positive amounts for members who should receive more/i,
    );
    expect(screen.getByRole('dialog', { name: 'Adjust balances' })).toHaveTextContent(
      /negative amounts for members who owe more/i,
    );
  });

  it('rejects an empty or all-zero form', async () => {
    const user = userEvent.setup();
    renderModal();
    const submit = screen.getByRole('button', { name: 'Adjust balances' });

    expect(submit).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('No amounts entered');

    await user.type(screen.getByLabelText('Alice'), '0');
    await user.type(screen.getByLabelText('Bob'), '0');

    expect(screen.getByRole('status')).toHaveTextContent('No amounts entered');
    expect(submit).toBeDisabled();
    await user.click(submit);
    expect(mockedCreateAdjustment).not.toHaveBeenCalled();
  });

  it('shows an unbalanced total and disables submit until entries sum to zero', async () => {
    const user = userEvent.setup();
    renderModal();
    const submit = screen.getByRole('button', { name: 'Adjust balances' });

    await user.type(screen.getByLabelText('Alice'), '50');
    await user.type(screen.getByLabelText('Bob'), '-20');

    expect(screen.getByRole('status')).toHaveTextContent('Signed total: + Rs 30.00');
    expect(screen.getByRole('status')).toHaveTextContent('Not balanced yet');
    expect(screen.getByText('Adjustment amount').closest('.modal-summary')).toHaveTextContent(
      'Rs 50.00',
    );
    expect(submit).toBeDisabled();

    await user.clear(screen.getByLabelText('Bob'));
    await user.type(screen.getByLabelText('Bob'), '-50');

    expect(screen.getByRole('status')).toHaveTextContent('Signed total: Rs 0.00');
    expect(screen.getByRole('status')).toHaveTextContent('Balanced');
    expect(submit).toBeEnabled();
  });

  it('submits balanced allocations in minor units, toasts, closes, and invalidates', async () => {
    const user = userEvent.setup();
    mockedCreateAdjustment.mockResolvedValue(makeAdjustment());
    const { onClose, invalidateSpy } = renderModal();

    await user.type(screen.getByLabelText('Alice'), '25.50');
    await user.type(screen.getByLabelText('Bob'), '-25.50');
    await user.type(screen.getByLabelText(/Description/), 'Missed payment fix');
    await user.click(screen.getByRole('button', { name: 'Adjust balances' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(mockedCreateAdjustment).toHaveBeenCalledTimes(1);
    expect(mockedCreateAdjustment).toHaveBeenCalledWith('t1', {
      allocations: [
        { memberId: 'm1', amount: 2550 },
        { memberId: 'm2', amount: -2550 },
      ],
      notes: 'Missed payment fix',
    });
    const payload = mockedCreateAdjustment.mock.calls[0]?.[1];
    expect(payload).not.toHaveProperty('amount');
    expect(useUIStore.getState().toasts).toEqual([
      expect.objectContaining({ message: 'Balances adjusted!', type: 'success' }),
    ]);
    for (const key of [
      queryKeys.events.all('t1'),
      queryKeys.ledger.balances('t1'),
      queryKeys.settlements.suggestions('t1'),
      queryKeys.trips.summary('t1'),
    ]) {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: key });
    }
  });

  it('supports balanced multi-member allocations with integer minor-unit math', async () => {
    const user = userEvent.setup();
    mockedCreateAdjustment.mockResolvedValue(makeAdjustment());
    renderModal();

    await user.type(screen.getByLabelText('Alice'), '33.33');
    await user.type(screen.getByLabelText('Bob'), '-33.33');
    expect(screen.getByRole('status')).toHaveTextContent('Balanced');
    expect(screen.getByText('Adjustment amount').closest('.modal-summary')).toHaveTextContent(
      'Rs 33.33',
    );

    await user.click(screen.getByRole('button', { name: 'Adjust balances' }));
    await waitFor(() => expect(mockedCreateAdjustment).toHaveBeenCalledTimes(1));
    expect(mockedCreateAdjustment).toHaveBeenCalledWith('t1', {
      allocations: [
        { memberId: 'm1', amount: 3333 },
        { memberId: 'm2', amount: -3333 },
      ],
    });
  });

  it.each([
    [400, 'Invalid adjustment input'],
    [422, 'Adjustment allocations must sum to zero'],
    [403, 'You do not have permission to adjust balances'],
    [409, 'Trip is archived and read-only'],
  ])('surfaces a %i server error inline and keeps the dialog open', async (status, message) => {
    const user = userEvent.setup();
    mockedCreateAdjustment.mockRejectedValue(axiosError(message, status));
    const { onClose } = renderModal();

    await user.type(screen.getByLabelText('Alice'), '50');
    await user.type(screen.getByLabelText('Bob'), '-50');
    await user.click(screen.getByRole('button', { name: 'Adjust balances' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Adjust balances' })).toBeInTheDocument();
    expect(useUIStore.getState().toasts).toEqual([]);
  });

  it('shows a pending state and disables submit while the request is in flight', async () => {
    const user = userEvent.setup();
    let resolveAdjustment: (event: BusinessEvent) => void = () => {};
    mockedCreateAdjustment.mockReturnValue(
      new Promise<BusinessEvent>((resolve) => {
        resolveAdjustment = resolve;
      }),
    );
    const { onClose } = renderModal();

    await user.type(screen.getByLabelText('Alice'), '10');
    await user.type(screen.getByLabelText('Bob'), '-10');
    const submit = screen.getByRole('button', { name: 'Adjust balances' });
    await user.click(submit);

    expect(mockedCreateAdjustment).toHaveBeenCalledTimes(1);
    expect(submit).toBeDisabled();

    resolveAdjustment(makeAdjustment());
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it('closes without submitting when Cancel is pressed', async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal();
    const dialog = screen.getByRole('dialog', { name: 'Adjust balances' });

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledOnce();
    expect(mockedCreateAdjustment).not.toHaveBeenCalled();
  });
});

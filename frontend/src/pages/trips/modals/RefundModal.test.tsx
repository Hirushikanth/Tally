import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { QueryClientProvider } from '@tanstack/react-query';
import { RefundModal } from '@/pages/trips/modals/RefundModal';
import { useUIStore } from '@/store/ui.store';
import { createTestQueryClient } from '@/test/testUtils';
import { queryKeys } from '@/lib/queryKeys';
import type { BusinessEvent } from '@/api/types';

vi.mock('@/api/events', () => ({
  eventsApi: {
    createRefund: vi.fn(),
  },
}));

import { eventsApi } from '@/api/events';

const mockedCreateRefund = vi.mocked(eventsApi.createRefund);

function axiosError(message: string, status = 400) {
  return new AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    undefined,
    undefined,
    { data: { message }, status, statusText: 'Bad Request' } as never,
  );
}

function makeExpense(overrides: Partial<BusinessEvent> = {}): BusinessEvent {
  return {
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
    ...overrides,
  };
}

function renderModal(
  overrides: {
    event?: BusinessEvent | null;
    onClose?: () => void;
  } = {},
) {
  const queryClient = createTestQueryClient();
  const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
  const onClose = overrides.onClose ?? vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <RefundModal
        open
        tripId="t1"
        event={overrides.event === undefined ? makeExpense() : overrides.event}
        currency="LKR"
        onClose={onClose}
      />
    </QueryClientProvider>,
  );
  return { onClose, invalidateSpy };
}

beforeEach(() => {
  mockedCreateRefund.mockReset();
  useUIStore.setState({ toasts: [] });
});

describe('RefundModal', () => {
  it('shows original, already refunded, and remaining amounts', () => {
    renderModal({
      event: makeExpense({ refundedTotal: 2500 }),
    });

    const dialog = screen.getByRole('dialog', { name: 'Record a refund' });
    expect(dialog).toHaveTextContent('Original shared expense');
    expect(dialog).toHaveTextContent('Dinner at the lodge');
    expect(dialog).toHaveTextContent('Original amount');
    expect(dialog).toHaveTextContent('Rs 100.00');
    expect(dialog).toHaveTextContent('Already refunded');
    expect(dialog).toHaveTextContent('Rs 25.00');
    expect(dialog).toHaveTextContent('Still refundable');
    expect(dialog).toHaveTextContent('Rs 75.00');
  });

  it('renders plain-text category options without emoji', () => {
    renderModal();
    const select = screen.getByLabelText(/Category/) as HTMLSelectElement;
    const labels = Array.from(select.options).map((option) =>
      option.textContent?.trim(),
    );

    expect(labels).toEqual([
      'Same as the original',
      'Food',
      'Transport',
      'Stay',
      'Activities',
      'Shopping',
      'Misc',
    ]);
    for (const label of labels) {
      expect(label).toMatch(/^[\x20-\x7E]+$/);
    }
  });

  it('submits a minor-unit refund with optional notes and category, toasts, closes, and invalidates', async () => {
    const user = userEvent.setup();
    mockedCreateRefund.mockResolvedValue(makeExpense({ id: 'r1', type: 'REFUND' }));
    const { onClose, invalidateSpy } = renderModal({
      event: makeExpense({ refundedTotal: 2500 }),
    });

    await user.type(screen.getByLabelText('Amount (LKR)'), '12.34');
    await user.type(screen.getByLabelText(/Notes/), 'Partial refund');
    await user.selectOptions(screen.getByLabelText(/Category/), 'Food');

    const submit = screen.getByRole('button', { name: 'Record refund' });
    expect(submit).toBeEnabled();
    await user.click(submit);

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(mockedCreateRefund).toHaveBeenCalledTimes(1);
    expect(mockedCreateRefund).toHaveBeenCalledWith('t1', {
      refundOfId: 'e1',
      refundAmount: 1234,
      notes: 'Partial refund',
      category: 'Food',
    });
    expect(useUIStore.getState().toasts).toEqual([
      expect.objectContaining({ message: 'Refund recorded!', type: 'success' }),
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

  it('omits blank optional notes and category from the payload', async () => {
    const user = userEvent.setup();
    mockedCreateRefund.mockResolvedValue(makeExpense());
    const { onClose } = renderModal();

    await user.type(screen.getByLabelText('Amount (LKR)'), '10');
    await user.click(screen.getByRole('button', { name: 'Record refund' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(mockedCreateRefund).toHaveBeenCalledWith('t1', {
      refundOfId: 'e1',
      refundAmount: 1000,
    });
  });

  it('rejects an amount above the remaining refundable amount client-side', async () => {
    const user = userEvent.setup();
    renderModal({ event: makeExpense({ refundedTotal: 2500 }) });
    const input = screen.getByLabelText('Amount (LKR)');
    const submit = screen.getByRole('button', { name: 'Record refund' });

    await user.type(input, '75.01');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You can refund at most Rs 75.00.',
    );
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(submit).toBeDisabled();
    await user.click(submit);
    expect(mockedCreateRefund).not.toHaveBeenCalled();
  });

  it.each(['0', '-5'])('rejects a non-positive amount (%s)', async (value) => {
    const user = userEvent.setup();
    renderModal();
    const input = screen.getByLabelText('Amount (LKR)');
    const submit = screen.getByRole('button', { name: 'Record refund' });

    await user.type(input, value);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter an amount greater than zero.',
    );
    expect(submit).toBeDisabled();
  });

  it('disables submitting for an event that is fully refunded', () => {
    renderModal({ event: makeExpense({ refundedTotal: 10000 }) });

    const dialog = screen.getByRole('dialog', { name: 'Record a refund' });
    expect(dialog).toHaveTextContent('Fully refunded');
    expect(dialog).toHaveTextContent(
      'Fully refunded — no more refunds can be recorded for this event.',
    );
    expect(screen.queryByLabelText('Amount (LKR)')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Record refund' })).toBeDisabled();
  });

  it('surfaces a server cap error inline and keeps the dialog open', async () => {
    const user = userEvent.setup();
    mockedCreateRefund.mockRejectedValue(
      axiosError('Refund amount exceeds the remaining refundable amount', 400),
    );
    const { onClose } = renderModal();

    await user.type(screen.getByLabelText('Amount (LKR)'), '10');
    await user.click(screen.getByRole('button', { name: 'Record refund' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Refund amount exceeds the remaining refundable amount',
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Record a refund' })).toBeInTheDocument();
    expect(useUIStore.getState().toasts).toEqual([]);
  });

  it('shows a pending state and disables submit while the request is in flight', async () => {
    const user = userEvent.setup();
    let resolveRefund: (event: BusinessEvent) => void = () => {};
    mockedCreateRefund.mockReturnValue(
      new Promise<BusinessEvent>((resolve) => {
        resolveRefund = resolve;
      }),
    );
    const { onClose } = renderModal();

    await user.type(screen.getByLabelText('Amount (LKR)'), '10');
    const submit = screen.getByRole('button', { name: 'Record refund' });
    await user.click(submit);

    expect(mockedCreateRefund).toHaveBeenCalledTimes(1);
    expect(submit).toBeDisabled();

    resolveRefund(makeExpense({ id: 'r1', type: 'REFUND' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it('closes without submitting when Cancel is pressed', async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledOnce();
    expect(mockedCreateRefund).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { LeaveTripModal } from '@/pages/trips/modals/LeaveTripModal';
import { useUIStore } from '@/store/ui.store';
import { createTestQueryClient } from '@/test/testUtils';

vi.mock('@/api/members', () => ({
  membersApi: {
    leaveTrip: vi.fn(),
  },
}));

import { membersApi } from '@/api/members';

const mockedLeaveTrip = vi.mocked(membersApi.leaveTrip);

function axiosError(message: string, status = 400) {
  return new AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    undefined,
    undefined,
    { data: { message }, status, statusText: 'Bad Request' } as never,
  );
}

interface RenderOptions {
  balance?: number | null;
  balanceLoading?: boolean;
  onClose?: () => void;
}

function renderModal({
  balance = 0,
  balanceLoading = false,
  onClose = vi.fn(),
}: RenderOptions = {}) {
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={['/trips/t1']}>
        <Routes>
          <Route
            path="/trips/:tripId"
            element={
              <LeaveTripModal
                open
                tripId="t1"
                tripName="Kandy → Ella"
                currency="LKR"
                balance={balance}
                balanceLoading={balanceLoading}
                onClose={onClose}
              />
            }
          />
          <Route path="/trips" element={<h1>Your Trips</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { onClose };
}

beforeEach(() => {
  mockedLeaveTrip.mockReset();
  useUIStore.setState({ toasts: [] });
});

describe('LeaveTripModal', () => {
  it('calls membersApi.leaveTrip once, toasts, and navigates to /trips', async () => {
    const user = userEvent.setup();
    mockedLeaveTrip.mockResolvedValue(undefined);
    const { onClose } = renderModal({ balance: 0 });

    const dialog = screen.getByRole('dialog', { name: 'Leave trip' });
    await user.click(within(dialog).getByRole('button', { name: 'Leave' }));

    await waitFor(() => expect(mockedLeaveTrip).toHaveBeenCalledTimes(1));
    expect(mockedLeaveTrip).toHaveBeenCalledWith('t1');
    expect(
      await screen.findByRole('heading', { name: 'Your Trips' }),
    ).toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
    expect(useUIStore.getState().toasts).toEqual([
      expect.objectContaining({
        message: 'You left the trip.',
        type: 'success',
      }),
    ]);
  });

  it('explains a non-zero balance and disables confirming', async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal({ balance: -50000 });

    const dialog = screen.getByRole('dialog', { name: 'Leave trip' });
    expect(dialog).toHaveTextContent(/balance must be settled first/i);
    expect(dialog).toHaveTextContent('− Rs 500.00');

    const leaveButton = within(dialog).getByRole('button', { name: 'Leave' });
    expect(leaveButton).toBeDisabled();
    await user.click(leaveButton);

    expect(mockedLeaveTrip).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('disables confirming while the balance is still loading', () => {
    renderModal({ balance: null, balanceLoading: true });

    expect(screen.getByText('Checking your balance…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave' })).toBeDisabled();
  });

  it('surfaces the server non-zero-balance 400 message from stale data', async () => {
    const user = userEvent.setup();
    mockedLeaveTrip.mockRejectedValue(
      axiosError(
        'Cannot leave this trip with a non-zero balance. Settle your balance first.',
      ),
    );
    const { onClose } = renderModal({ balance: 0 });

    await user.click(screen.getByRole('button', { name: 'Leave' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cannot leave this trip with a non-zero balance. Settle your balance first.',
    );
    expect(mockedLeaveTrip).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('heading', { name: 'Your Trips' }),
    ).not.toBeInTheDocument();
  });
});

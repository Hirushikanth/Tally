import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { MemoryRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { ArchiveTripModal } from '@/pages/trips/modals/ArchiveTripModal';
import { useUIStore } from '@/store/ui.store';
import { createTestQueryClient } from '@/test/testUtils';
import { mockTrip } from '@/test/fixtures';
import type { Trip } from '@/api/types';

vi.mock('@/api/trips', () => ({
  tripsApi: {
    archiveTrip: vi.fn(),
  },
}));

import { tripsApi } from '@/api/trips';

const mockedArchiveTrip = vi.mocked(tripsApi.archiveTrip);

function axiosError(message: string, status = 400) {
  return new AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    undefined,
    undefined,
    { data: { message }, status, statusText: 'Bad Request' } as never,
  );
}

function renderModal(overrides: { onClose?: () => void } = {}) {
  const onClose = overrides.onClose ?? vi.fn();
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter>
        <ArchiveTripModal
          open
          tripId="t1"
          tripName="Kandy → Ella"
          onClose={onClose}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { onClose };
}

beforeEach(() => {
  mockedArchiveTrip.mockReset();
  useUIStore.setState({ toasts: [] });
});

describe('ArchiveTripModal', () => {
  it('explains the read-only consequence and Cancel closes without archiving', async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal();

    const dialog = screen.getByRole('dialog', { name: 'Archive trip' });
    expect(dialog).toHaveTextContent(/read-only/i);
    expect(dialog).toHaveTextContent(/cannot be unarchived/i);

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledOnce();
    expect(mockedArchiveTrip).not.toHaveBeenCalled();
  });

  it('calls tripsApi.archiveTrip once, disables while pending, then toasts and closes', async () => {
    const user = userEvent.setup();
    let resolveArchive: (trip: Trip) => void = () => {};
    mockedArchiveTrip.mockReturnValue(
      new Promise<Trip>((resolve) => {
        resolveArchive = resolve;
      }),
    );
    const { onClose } = renderModal();

    await user.click(screen.getByRole('button', { name: 'Archive' }));

    expect(mockedArchiveTrip).toHaveBeenCalledTimes(1);
    expect(mockedArchiveTrip).toHaveBeenCalledWith('t1');
    expect(screen.getByRole('button', { name: 'Archive' })).toBeDisabled();

    resolveArchive(mockTrip({ id: 't1', status: 'ARCHIVED' }));

    await waitFor(() => {
      expect(useUIStore.getState().toasts).toEqual([
        expect.objectContaining({
          message: 'Kandy → Ella is archived and now read-only.',
          type: 'success',
        }),
      ]);
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it('surfaces API errors inline and keeps the dialog open', async () => {
    const user = userEvent.setup();
    mockedArchiveTrip.mockRejectedValue(
      axiosError('Only the trip OWNER can archive a trip', 403),
    );
    const { onClose } = renderModal();

    await user.click(screen.getByRole('button', { name: 'Archive' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only the trip OWNER can archive a trip',
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(useUIStore.getState().toasts).toEqual([]);
  });
});

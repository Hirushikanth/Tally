import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { AddMemberModal } from '@/pages/trips/modals/AddMemberModal';
import { ToastContainer } from '@/components/layout/ToastContainer';
import { useUIStore } from '@/store/ui.store';

vi.mock('@/hooks/useMembers', () => ({
  useAddMember: vi.fn(),
}));

import { useAddMember } from '@/hooks/useMembers';

const mockedUseAddMember = vi.mocked(useAddMember);

function axiosError(message: string, status = 400) {
  return new AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    undefined,
    undefined,
    { data: { message }, status, statusText: 'Bad Request' } as never,
  );
}

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open add member
      </button>
      <AddMemberModal open={open} tripId="t1" onClose={() => setOpen(false)} />
      <ToastContainer />
    </div>
  );
}

beforeEach(() => {
  mockedUseAddMember.mockReset();
  useUIStore.setState({ toasts: [] });
});

describe('AddMemberModal', () => {
  it('keeps focus in the dialog after a failed async submit and still closes on Escape', async () => {
    const user = userEvent.setup();
    let rejectAdd: (err: unknown) => void = () => {};
    const mutateAsync = vi.fn().mockReturnValue(
      new Promise((_, reject) => {
        rejectAdd = reject;
      }),
    );
    mockedUseAddMember.mockReturnValue({ mutateAsync } as never);

    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Open add member' });
    await user.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Add member' });
    expect(dialog).toHaveFocus();

    await user.type(
      screen.getByLabelText('Email address'),
      'tally.alice@example.com',
    );
    const submit = screen.getByRole('button', { name: 'Add member' });
    await user.click(submit);

    await waitFor(() => expect(submit).toBeDisabled());
    expect(dialog).toHaveFocus();

    rejectAdd(axiosError('User is already a member of this trip', 409));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'User is already a member of this trip',
    );
    expect(screen.getByRole('dialog', { name: 'Add member' })).toBeInTheDocument();
    expect(submit).toBeEnabled();
    expect(dialog).toHaveFocus();

    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(trigger).toHaveFocus();
  });

  it('closes on a successful submit and restores focus to the trigger', async () => {
    const user = userEvent.setup();
    const mutateAsync = vi.fn().mockResolvedValue({ id: 'm2' });
    mockedUseAddMember.mockReturnValue({ mutateAsync } as never);

    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Open add member' });
    await user.click(trigger);

    await user.type(
      screen.getByLabelText('Email address'),
      'tally.bob@example.com',
    );
    await user.click(screen.getByRole('button', { name: 'Add member' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(trigger).toHaveFocus();
    expect(useUIStore.getState().toasts).toEqual([
      expect.objectContaining({
        message: 'tally.bob@example.com added to trip!',
        type: 'success',
      }),
    ]);
  });
});

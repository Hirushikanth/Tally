import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AddExpenseModal } from '@/pages/trips/modals/AddExpenseModal';
import { mockMember } from '@/test/fixtures';
import type { TripMember } from '@/api/types';

const mocks = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
}));

vi.mock('@/hooks/useEvents', () => ({
  useCreateSharedExpense: () => ({ mutateAsync: mocks.mutateAsync }),
}));

const MEMBERS: TripMember[] = [
  mockMember({
    id: 'm1',
    userId: 'u1',
    user: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
  }),
  mockMember({
    id: 'm2',
    userId: 'u2',
    user: { id: 'u2', name: 'Bob', email: 'bob@example.com' },
  }),
];

const M3 = mockMember({
  id: 'm3',
  userId: 'u3',
  user: { id: 'u3', name: 'Cara', email: 'cara@example.com' },
});

describe('AddExpenseModal', () => {
  beforeEach(() => {
    mocks.mutateAsync.mockReset();
  });

  it('uses the trip currency prefix and exposes pressed states on tabs and chips', async () => {
    const user = userEvent.setup();
    render(
      <AddExpenseModal
        open
        tripId="t1"
        members={MEMBERS}
        currency="USD"
        currentMemberId="m1"
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByLabelText('Amount (USD)')).toBeInTheDocument();
    // Amount input + two payer rows use the USD prefix.
    expect(screen.getAllByText('$')).toHaveLength(3);

    const equalTab = screen.getByRole('button', { name: 'Equal' });
    const percentTab = screen.getByRole('button', { name: 'Percent' });
    expect(equalTab).toHaveAttribute('aria-pressed', 'true');
    expect(percentTab).toHaveAttribute('aria-pressed', 'false');

    await user.click(percentTab);
    expect(percentTab).toHaveAttribute('aria-pressed', 'true');
    expect(equalTab).toHaveAttribute('aria-pressed', 'false');

    const chips = dialog.querySelectorAll<HTMLButtonElement>('.participant-chip');
    expect(chips).toHaveLength(2);
    expect(chips[0]).toHaveAttribute('aria-pressed', 'true');
    expect(chips[1]).toHaveAttribute('aria-pressed', 'true');

    await user.click(chips[1]!);
    expect(chips[1]).toHaveAttribute('aria-pressed', 'false');
  });

  it('renders plain-text category options without emoji', () => {
    render(
      <AddExpenseModal
        open
        tripId="t1"
        members={MEMBERS}
        currency="LKR"
        currentMemberId="m1"
        onClose={vi.fn()}
      />,
    );

    const select = screen.getByLabelText(/Category/) as HTMLSelectElement;
    const labels = Array.from(select.options).map((option) =>
      option.textContent?.trim(),
    );

    expect(labels).toEqual([
      'Select category',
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

  it('uses decorative inline SVG checkmarks instead of glyphs for payers and participants', () => {
    const { baseElement } = render(
      <AddExpenseModal
        open
        tripId="t1"
        members={MEMBERS}
        currency="LKR"
        currentMemberId="m1"
        onClose={vi.fn()}
      />,
    );

    const checks = baseElement.querySelectorAll(
      '.payer-check svg, .participant-check svg',
    );
    expect(checks.length).toBeGreaterThan(0);
    for (const check of checks) {
      expect(check).toHaveAttribute('aria-hidden', 'true');
    }
    expect(baseElement.textContent).not.toContain('✓');
  });

  it('selects newly added members when the modal reopens after a close', async () => {
    const user = userEvent.setup();
    const baseProps = {
      tripId: 't1',
      currency: 'USD',
      currentMemberId: 'm1',
      onClose: vi.fn(),
    };
    const { rerender } = render(
      <AddExpenseModal {...baseProps} open members={MEMBERS} />,
    );

    rerender(<AddExpenseModal {...baseProps} open={false} members={MEMBERS} />);
    rerender(
      <AddExpenseModal
        {...baseProps}
        open
        members={[...MEMBERS, M3]}
      />,
    );

    const chips = screen
      .getByRole('dialog')
      .querySelectorAll<HTMLButtonElement>('.participant-chip');
    expect(chips).toHaveLength(3);
    expect(chips[2]).toHaveAttribute('aria-pressed', 'true');

    await user.type(screen.getByLabelText('Amount (USD)'), '50');
    await user.type(screen.getByLabelText('Amount paid by Alice'), '50');
    await user.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledTimes(1));
    const payload = mocks.mutateAsync.mock.calls[0]![0];
    expect(payload.split.method).toBe('EQUAL');
    expect([...payload.split.participantIds].sort()).toEqual(['m1', 'm2', 'm3']);
  });

  it('clears the draft when cancelled and reopened', async () => {
    const user = userEvent.setup();
    const baseProps = {
      tripId: 't1',
      currency: 'USD',
      currentMemberId: 'm1',
      onClose: vi.fn(),
    };
    const { rerender } = render(
      <AddExpenseModal {...baseProps} open members={MEMBERS} />,
    );

    await user.type(screen.getByLabelText('Amount (USD)'), '123.45');
    await user.type(screen.getByLabelText('Description'), 'Draft test');
    await user.click(screen.getByRole('button', { name: 'Percent' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(baseProps.onClose).toHaveBeenCalled();

    rerender(<AddExpenseModal {...baseProps} open={false} members={MEMBERS} />);
    rerender(<AddExpenseModal {...baseProps} open members={MEMBERS} />);

    expect(screen.getByLabelText('Amount (USD)')).toHaveValue(null);
    expect(screen.getByLabelText('Description')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Equal' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByLabelText('Amount paid by Alice')).toHaveValue(null);
    expect(screen.getByLabelText('Amount paid by Bob')).toHaveValue(null);
  });

  it('clears the draft after a successful submit and reopen', async () => {
    const user = userEvent.setup();
    const baseProps = {
      tripId: 't1',
      currency: 'USD',
      currentMemberId: 'm1',
      onClose: vi.fn(),
    };
    const { rerender } = render(
      <AddExpenseModal {...baseProps} open members={MEMBERS} />,
    );

    await user.type(screen.getByLabelText('Amount (USD)'), '123.45');
    await user.type(screen.getByLabelText('Description'), 'Draft test');
    await user.selectOptions(screen.getByLabelText(/Category/), 'Food');
    await user.type(screen.getByLabelText('Amount paid by Alice'), '123.45');
    await user.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(baseProps.onClose).toHaveBeenCalled());

    rerender(<AddExpenseModal {...baseProps} open={false} members={MEMBERS} />);
    rerender(<AddExpenseModal {...baseProps} open members={MEMBERS} />);

    expect(screen.getByLabelText('Amount (USD)')).toHaveValue(null);
    expect(screen.getByLabelText('Description')).toHaveValue('');
    expect(screen.getByLabelText(/Category/)).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Equal' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByLabelText('Amount paid by Alice')).toHaveValue(null);
    const chips = screen
      .getByRole('dialog')
      .querySelectorAll<HTMLButtonElement>('.participant-chip');
    expect(chips[0]).toHaveAttribute('aria-pressed', 'true');
    expect(chips[1]).toHaveAttribute('aria-pressed', 'true');
  });
});

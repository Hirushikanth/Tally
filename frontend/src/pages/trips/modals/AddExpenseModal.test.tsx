import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AddExpenseModal } from '@/pages/trips/modals/AddExpenseModal';
import { mockMember } from '@/test/fixtures';
import type { TripMember } from '@/api/types';

vi.mock('@/hooks/useEvents', () => ({
  useCreateSharedExpense: () => ({ mutateAsync: vi.fn() }),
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

describe('AddExpenseModal', () => {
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
});

import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BalanceChart } from '@/components/ledger/BalanceChart';
import {
  balanceBarPercent,
  classifyBalance,
} from '@/lib/balanceChart';
import type { MemberBalanceDto } from '@/api/types';

function makeBalance(
  overrides: Partial<MemberBalanceDto> & { memberId: string; userName: string },
): MemberBalanceDto {
  return {
    userId: `u-${overrides.memberId}`,
    userEmail: `${overrides.memberId}@example.com`,
    role: 'MEMBER',
    balance: 0,
    ...overrides,
  };
}

const BALANCES: MemberBalanceDto[] = [
  makeBalance({
    memberId: 'm2',
    userId: 'u2',
    userName: 'Dave',
    balance: 200000,
  }),
  makeBalance({
    memberId: 'm4',
    userId: 'u4',
    userName: 'Erin',
    balance: -200000,
  }),
  makeBalance({
    memberId: 'm3',
    userId: 'u3',
    userName: 'Carol',
    balance: 0,
  }),
  makeBalance({
    memberId: 'm5',
    userId: 'u5',
    userName: 'Bob',
    balance: -400000,
  }),
  makeBalance({
    memberId: 'm1',
    userId: 'u1',
    userName: 'Alice',
    balance: 400000,
  }),
];

describe('balance helpers', () => {
  it('classifies positive, negative and zero balances', () => {
    expect(classifyBalance(100)).toBe('owed');
    expect(classifyBalance(-100)).toBe('owe');
    expect(classifyBalance(0)).toBe('square');
  });

  it('scales bar widths proportionally to the largest absolute balance', () => {
    expect(balanceBarPercent(400000, 400000)).toBe(44);
    expect(balanceBarPercent(-200000, 400000)).toBe(22);
    expect(balanceBarPercent(0, 400000)).toBe(0);
    expect(balanceBarPercent(100, 0)).toBe(0);
  });
});

describe('BalanceChart', () => {
  it('sorts balances descending, places bars on the right side and labels them', () => {
    const { container } = render(
      <BalanceChart
        balances={BALANCES}
        currency="LKR"
        currentUserId="u1"
      />,
    );

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(5);
    const itemAt = (index: number): HTMLElement => {
      const item = items[index];
      if (!item) throw new Error(`Missing balance row ${index}`);
      return item;
    };
    const aliceItem = itemAt(0);
    const daveItem = itemAt(1);
    const carolItem = itemAt(2);
    const erinItem = itemAt(3);
    const bobItem = itemAt(4);

    // Most owed first, zero in the middle, largest debtor last.
    expect(within(aliceItem).getByText('Alice')).toBeInTheDocument();
    expect(within(aliceItem).getByText('(you)')).toBeInTheDocument();
    expect(within(daveItem).getByText('Dave')).toBeInTheDocument();
    expect(within(carolItem).getByText('Carol')).toBeInTheDocument();
    expect(within(erinItem).getByText('Erin')).toBeInTheDocument();
    expect(within(bobItem).getByText('Bob')).toBeInTheDocument();

    // Values exposed to assistive technology as full sentences.
    expect(within(aliceItem).getByText('Alice (you) is owed Rs 4,000.00')).toBeInTheDocument();
    expect(within(daveItem).getByText('Dave is owed Rs 2,000.00')).toBeInTheDocument();
    expect(within(carolItem).getByText('Carol is square')).toBeInTheDocument();
    expect(within(erinItem).getByText('Erin owes Rs 2,000.00')).toBeInTheDocument();
    expect(within(bobItem).getByText('Bob owes Rs 4,000.00')).toBeInTheDocument();

    // Positive balances extend right in teal, negative left in copper.
    const aliceBar = aliceItem.querySelector('.zc-bar') as HTMLElement;
    expect(aliceBar).toHaveClass('zc-bar--owed');
    expect(aliceBar.style.getPropertyValue('--w')).toBe('44%');

    const daveBar = daveItem.querySelector('.zc-bar') as HTMLElement;
    expect(daveBar).toHaveClass('zc-bar--owed');
    expect(daveBar.style.getPropertyValue('--w')).toBe('22%');

    expect(carolItem.querySelector('.zc-bar')).toBeNull();
    expect(within(carolItem).getByText('square')).toBeInTheDocument();

    const erinBar = erinItem.querySelector('.zc-bar') as HTMLElement;
    expect(erinBar).toHaveClass('zc-bar--owe');
    expect(erinBar.style.getPropertyValue('--w')).toBe('22%');

    const bobBar = bobItem.querySelector('.zc-bar') as HTMLElement;
    expect(bobBar).toHaveClass('zc-bar--owe');
    expect(bobBar.style.getPropertyValue('--w')).toBe('44%');

    // Bars are decorative.
    expect(aliceBar).toHaveAttribute('aria-hidden', 'true');

    // Axis and net summary.
    expect(screen.getByText('owes')).toBeInTheDocument();
    expect(screen.getByText('is owed')).toBeInTheDocument();
    expect(
      screen.getByText(
        'The group nets to Rs 0.00. Every amount owed is matched by an amount due.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Where everyone stands' }),
    ).toBeInTheDocument();
    expect(container.querySelector('.balance-chart')).toHaveClass(
      'balance-chart--go',
    );
  });

  it('handles a single square member and an all-zero trip', () => {
    render(
      <BalanceChart
        balances={[makeBalance({ memberId: 'm1', userId: 'u1', userName: 'Solo', balance: 0 })]}
        currency="LKR"
        currentUserId="u1"
      />,
    );

    const item = screen.getByRole('listitem');
    expect(within(item).getByText('Solo')).toBeInTheDocument();
    expect(within(item).getByText('(you)')).toBeInTheDocument();
    expect(within(item).getByText('Solo (you) is square')).toBeInTheDocument();
    expect(within(item).getByText('square')).toBeInTheDocument();
    expect(item.querySelector('.zc-bar')).toBeNull();
  });

  it('keeps long names and the (you) marker fully available', () => {
    render(
      <BalanceChart
        balances={[
          makeBalance({
            memberId: 'm1',
            userId: 'u1',
            userName: 'Hirushikanth Manamperi',
            balance: 120000,
          }),
          makeBalance({
            memberId: 'm2',
            userId: 'u2',
            userName: 'Alexandria Montgomery',
            balance: -120000,
          }),
        ]}
        currency="LKR"
        currentUserId="u1"
      />,
    );

    expect(screen.getByText('Hirushikanth Manamperi')).toBeInTheDocument();
    expect(screen.getByText('(you)')).toBeInTheDocument();
    expect(screen.getByText('Alexandria Montgomery')).toBeInTheDocument();
    expect(
      screen.getByText('Hirushikanth Manamperi (you) is owed Rs 1,200.00'),
    ).toBeInTheDocument();
  });

  it('shows loading, error and empty states', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    const { rerender } = render(
      <BalanceChart balances={[]} currency="LKR" isLoading />,
    );
    expect(screen.getByText('Loading balances…')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();

    rerender(
      <BalanceChart
        balances={[]}
        currency="LKR"
        isError
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText('We could not load member balances.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();

    rerender(<BalanceChart balances={[]} currency="LKR" />);
    expect(screen.getByText('No member balances yet.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});

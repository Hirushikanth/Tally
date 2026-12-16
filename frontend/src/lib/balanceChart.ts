/** Maximum bar length as a percentage of the full track (template: ~44%). */
export const MAX_BAR_PERCENT = 44;

export type BalanceSide = 'owe' | 'owed' | 'square';

export function classifyBalance(balance: number): BalanceSide {
  if (balance > 0) return 'owed';
  if (balance < 0) return 'owe';
  return 'square';
}

/** Bar width for a balance, proportional to the largest absolute balance. */
export function balanceBarPercent(balance: number, maxAbs: number): number {
  if (balance === 0 || maxAbs <= 0) return 0;
  const percent = (Math.abs(balance) / maxAbs) * MAX_BAR_PERCENT;
  return Math.min(MAX_BAR_PERCENT, percent);
}

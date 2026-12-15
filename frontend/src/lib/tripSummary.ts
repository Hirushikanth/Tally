import type { BusinessEvent } from '@/api/types';
import { normalizeCategoryLabel } from './categories';

export interface CategoryTotal {
  category: string;
  amount: number;
}

export interface TripSpendingSummary {
  /** Total shared spending after refunds, in minor units. */
  totalSpent: number;
  /** Net spending per category, largest first. Only positive totals are kept. */
  categories: CategoryTotal[];
}

/**
 * Summarise what the group actually spent together.
 *
 * Only SHARED_EXPENSE events count as spending. LOAN, REPAYMENT, SETTLEMENT
 * and ADJUSTMENT move money between members or correct balances, so they are
 * excluded. A REFUND reduces spending when it reverses a shared expense:
 * it uses its own category when present, otherwise the original event's
 * category, and refunds of non-expense events are ignored for spending.
 */
export function summarizeSpending(events: BusinessEvent[]): TripSpendingSummary {
  const byId = new Map(events.map((event) => [event.id, event]));
  const totals = new Map<string, number>();

  for (const event of events) {
    if (event.type === 'SHARED_EXPENSE') {
      if (event.amount <= 0) continue;
      const category = normalizeCategoryLabel(event.category);
      totals.set(category, (totals.get(category) ?? 0) + event.amount);
      continue;
    }

    if (event.type === 'REFUND') {
      if (event.amount <= 0) continue;
      const original =
        (event.refundOfId ? byId.get(event.refundOfId) : undefined) ??
        (event.refundOf?.id ? byId.get(event.refundOf.id) : undefined);
      const originalType = original?.type ?? event.refundOf?.type;
      if (originalType !== 'SHARED_EXPENSE') continue;

      const category = normalizeCategoryLabel(
        event.category ?? original?.category,
      );
      totals.set(category, (totals.get(category) ?? 0) - event.amount);
    }
  }

  const categories = [...totals.entries()]
    .filter(([, amount]) => amount > 0)
    .map(([category, amount]) => ({ category, amount }))
    .sort(
      (a, b) => b.amount - a.amount || a.category.localeCompare(b.category),
    );

  return {
    totalSpent: categories.reduce((sum, entry) => sum + entry.amount, 0),
    categories,
  };
}

/** Newest events first, limited to the most recent few for summaries. */
export function getRecentEvents(
  events: BusinessEvent[],
  limit = 5,
): BusinessEvent[] {
  return [...events]
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
        b.id.localeCompare(a.id),
    )
    .slice(0, limit);
}

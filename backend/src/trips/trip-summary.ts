import { BusinessEventType } from '@prisma/client';

export interface TripSummaryCategory {
  category: string;
  amount: number;
}

export interface TripSpendingSummary {
  /** Total shared spending after refunds, in minor units. */
  totalSpent: number;
  /** Net spending per category, largest first. Only positive totals are kept. */
  categories: TripSummaryCategory[];
}

export interface SummaryEventRefundSource {
  id: string;
  type: BusinessEventType;
  amount?: number;
  category?: string | null;
}

export interface SummaryEventInput {
  id: string;
  type: BusinessEventType;
  amount: number;
  category?: string | null;
  refundOfId?: string | null;
  refundOf?: SummaryEventRefundSource | null;
}

const KNOWN_CATEGORIES = [
  'Food',
  'Transport',
  'Stay',
  'Activities',
  'Shopping',
  'Misc',
] as const;

const KNOWN_BY_LOWER = new Map<string, string>(
  KNOWN_CATEGORIES.map((category) => [category.toLowerCase(), category]),
);

/**
 * Free-form categories are mapped case-insensitively to known template labels,
 * preserving any other user-entered value and falling back to "Other".
 */
export function normalizeCategoryLabel(
  category: string | null | undefined,
): string {
  const raw = category?.trim();
  if (!raw) return 'Other';
  return KNOWN_BY_LOWER.get(raw.toLowerCase()) ?? raw;
}

export interface AggregatedCategoryTotal {
  category: string | null;
  amount: number | bigint;
}

/**
 * Finalize normalized category totals: drop non-positive categories BEFORE
 * summing totalSpent, then sort by amount desc and category name.
 */
function finalizeCategoryTotals(
  totals: Map<string, number>,
): TripSpendingSummary {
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

/**
 * Summarize pre-aggregated signed raw-category totals (for example the
 * PostgreSQL set-based aggregate in TripsService). Reuses the same JS
 * normalization/merge/sort/drop-then-sum rules as `summarizeSpending`:
 * categories are normalized before merging, so `Food`/`food`/` food ` merge,
 * free-form labels keep their trimmed value, null/blank becomes `Other`, and
 * non-positive categories are dropped before summing totalSpent.
 */
export function summarizeCategoryTotals(
  rows: readonly AggregatedCategoryTotal[],
): TripSpendingSummary {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const category = normalizeCategoryLabel(row.category);
    totals.set(category, (totals.get(category) ?? 0) + Number(row.amount));
  }
  return finalizeCategoryTotals(totals);
}

/**
 * Summarise what the group actually spent together, mirroring the frontend
 * `summarizeSpending` rules:
 *
 * Only SHARED_EXPENSE events count as spending. LOAN, REPAYMENT, SETTLEMENT
 * and ADJUSTMENT move money between members or correct balances, so they are
 * excluded. A REFUND reduces spending only when it reverses a SHARED_EXPENSE;
 * it uses its own category when present, otherwise the original event's
 * category. Non-positive category totals are dropped.
 */
export function summarizeSpending(
  events: SummaryEventInput[],
): TripSpendingSummary {
  const byId = new Map(events.map((event) => [event.id, event]));
  const totals = new Map<string, number>();

  for (const event of events) {
    if (event.type === BusinessEventType.SHARED_EXPENSE) {
      if (event.amount <= 0) continue;
      const category = normalizeCategoryLabel(event.category);
      totals.set(category, (totals.get(category) ?? 0) + event.amount);
      continue;
    }

    if (event.type === BusinessEventType.REFUND) {
      if (event.amount <= 0) continue;
      const original =
        (event.refundOfId ? byId.get(event.refundOfId) : undefined) ??
        (event.refundOf?.id ? byId.get(event.refundOf.id) : undefined);
      const originalType = original?.type ?? event.refundOf?.type;
      if (originalType !== BusinessEventType.SHARED_EXPENSE) continue;

      const category = normalizeCategoryLabel(
        event.category ?? original?.category ?? event.refundOf?.category,
      );
      totals.set(category, (totals.get(category) ?? 0) - event.amount);
    }
  }

  return finalizeCategoryTotals(totals);
}

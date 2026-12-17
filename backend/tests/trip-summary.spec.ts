import { BusinessEventType } from '@prisma/client';
import {
  normalizeCategoryLabel,
  summarizeSpending,
  SummaryEventInput,
} from '../src/trips/trip-summary';

function makeEvent(
  overrides: Partial<SummaryEventInput> & {
    id: string;
    type: BusinessEventType;
    amount: number;
  },
): SummaryEventInput {
  return {
    category: null,
    refundOfId: null,
    ...overrides,
  };
}

describe('trip summary category helpers', () => {
  it('normalizes known categories case-insensitively and preserves others', () => {
    expect(normalizeCategoryLabel('food')).toBe('Food');
    expect(normalizeCategoryLabel('TRANSPORT')).toBe('Transport');
    expect(normalizeCategoryLabel(' shopping ')).toBe('Shopping');
    expect(normalizeCategoryLabel(null)).toBe('Other');
    expect(normalizeCategoryLabel(undefined)).toBe('Other');
    expect(normalizeCategoryLabel('')).toBe('Other');
    expect(normalizeCategoryLabel('Fuel')).toBe('Fuel');
  });
});

describe('trip summary summarizeSpending', () => {
  it('counts shared expenses and excludes loans, repayments, settlements and adjustments', () => {
    const events = [
      makeEvent({
        id: 'e1',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 10000,
        category: 'Food',
      }),
      makeEvent({
        id: 'e2',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 5000,
        category: 'food',
      }),
      makeEvent({
        id: 'e3',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 20000,
        category: 'Transport',
      }),
      makeEvent({
        id: 'e4',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 3000,
        category: null,
      }),
      makeEvent({
        id: 'e5',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 500,
        category: 'Shopping',
      }),
      makeEvent({
        id: 'l1',
        type: BusinessEventType.LOAN,
        amount: 50000,
        category: 'Food',
      }),
      makeEvent({
        id: 'r1',
        type: BusinessEventType.REPAYMENT,
        amount: 2000,
      }),
      makeEvent({
        id: 's1',
        type: BusinessEventType.SETTLEMENT,
        amount: 4000,
      }),
      makeEvent({
        id: 'a1',
        type: BusinessEventType.ADJUSTMENT,
        amount: 7000,
      }),
    ];

    const summary = summarizeSpending(events);

    expect(summary.totalSpent).toBe(38500);
    expect(summary.categories).toEqual([
      { category: 'Transport', amount: 20000 },
      { category: 'Food', amount: 15000 },
      { category: 'Other', amount: 3000 },
      { category: 'Shopping', amount: 500 },
    ]);
  });

  it('reduces spending for refunds of shared expenses and ignores other refunds', () => {
    const events = [
      makeEvent({
        id: 'eA',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 30000,
        category: 'Stay',
      }),
      makeEvent({
        id: 'rA',
        type: BusinessEventType.REFUND,
        amount: 10000,
        refundOfId: 'eA',
        refundOf: {
          id: 'eA',
          type: BusinessEventType.SHARED_EXPENSE,
          amount: 30000,
        },
      }),
      makeEvent({
        id: 'eB',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 10000,
        category: 'Food',
      }),
      makeEvent({
        id: 'rB',
        type: BusinessEventType.REFUND,
        amount: 2500,
        category: 'Food',
        refundOfId: 'eB',
        refundOf: {
          id: 'eB',
          type: BusinessEventType.SHARED_EXPENSE,
          amount: 10000,
        },
      }),
      makeEvent({
        id: 'eC',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 4000,
        category: 'Transport',
      }),
      makeEvent({
        id: 'rC',
        type: BusinessEventType.REFUND,
        amount: 4000,
        refundOfId: 'eC',
      }),
      makeEvent({
        id: 'l1',
        type: BusinessEventType.LOAN,
        amount: 50000,
      }),
      makeEvent({
        id: 'rLoan',
        type: BusinessEventType.REFUND,
        amount: 50000,
        refundOfId: 'l1',
        refundOf: {
          id: 'l1',
          type: BusinessEventType.LOAN,
          amount: 50000,
        },
      }),
      makeEvent({
        id: 'st1',
        type: BusinessEventType.SETTLEMENT,
        amount: 3000,
      }),
      // Original not present in the list: fall back to refundOf.type.
      makeEvent({
        id: 'rD',
        type: BusinessEventType.REFUND,
        amount: 1000,
        category: 'Food',
        refundOfId: 'missing-original',
        refundOf: {
          id: 'missing-original',
          type: BusinessEventType.SHARED_EXPENSE,
          amount: 5000,
        },
      }),
    ];

    const summary = summarizeSpending(events);

    expect(summary.totalSpent).toBe(26500);
    expect(summary.categories).toEqual([
      { category: 'Stay', amount: 20000 },
      { category: 'Food', amount: 6500 },
    ]);
    // Fully refunded categories disappear from the breakdown.
    expect(
      summary.categories.find((entry) => entry.category === 'Transport'),
    ).toBeUndefined();
  });

  it('drops categories that net to zero or less', () => {
    const events = [
      makeEvent({
        id: 'e1',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 5000,
        category: 'Food',
      }),
      makeEvent({
        id: 'r1',
        type: BusinessEventType.REFUND,
        amount: 5000,
        refundOfId: 'e1',
      }),
      makeEvent({
        id: 'e2',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 2000,
        category: 'Stay',
      }),
    ];
    const summary = summarizeSpending(events);
    expect(summary.totalSpent).toBe(2000);
    expect(summary.categories).toEqual([{ category: 'Stay', amount: 2000 }]);
  });

  it('uses a refund own category when present and original category otherwise', () => {
    const food = makeEvent({
      id: 'food',
      type: BusinessEventType.SHARED_EXPENSE,
      amount: 10000,
      category: 'Food',
    });
    const transport = makeEvent({
      id: 'transport',
      type: BusinessEventType.SHARED_EXPENSE,
      amount: 5000,
      category: 'Transport',
    });
    const events = [
      food,
      transport,
      makeEvent({
        id: 'refund-own',
        type: BusinessEventType.REFUND,
        amount: 1000,
        category: 'transport',
        refundOfId: 'food',
      }),
      makeEvent({
        id: 'refund-original',
        type: BusinessEventType.REFUND,
        amount: 2000,
        refundOfId: 'food',
      }),
    ];

    const summary = summarizeSpending(events);

    expect(summary.totalSpent).toBe(12000);
    expect(summary.categories).toEqual([
      { category: 'Food', amount: 8000 },
      { category: 'Transport', amount: 4000 },
    ]);
  });

  it('resolves a missing original through refundOfId then refundOf', () => {
    const events = [
      makeEvent({
        id: 'expense',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 10000,
        category: 'Food',
      }),
      makeEvent({
        id: 'refund-by-refundOf',
        type: BusinessEventType.REFUND,
        amount: 1000,
        refundOfId: 'missing',
        refundOf: {
          id: 'missing',
          type: BusinessEventType.SHARED_EXPENSE,
          amount: 5000,
          category: 'Food',
        },
      }),
      // Mismatched refundOfId resolves to a LOAN via refundOf fallback and is
      // ignored for spending.
      makeEvent({
        id: 'refund-of-loan',
        type: BusinessEventType.REFUND,
        amount: 500,
        refundOfId: 'missing-two',
        refundOf: {
          id: 'other-id',
          type: BusinessEventType.LOAN,
          amount: 5000,
        },
      }),
    ];

    const summary = summarizeSpending(events);

    expect(summary.totalSpent).toBe(9000);
    expect(summary.categories).toEqual([{ category: 'Food', amount: 9000 }]);
  });

  it('sorts tied category amounts by category name', () => {
    const events = [
      makeEvent({
        id: 'b',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 5000,
        category: 'Transport',
      }),
      makeEvent({
        id: 'a',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 5000,
        category: 'Food',
      }),
      makeEvent({
        id: 'c',
        type: BusinessEventType.SHARED_EXPENSE,
        amount: 5000,
        category: 'Stay',
      }),
    ];

    expect(summarizeSpending(events).categories).toEqual([
      { category: 'Food', amount: 5000 },
      { category: 'Stay', amount: 5000 },
      { category: 'Transport', amount: 5000 },
    ]);
  });

  it('returns an empty summary for a trip with no spending', () => {
    expect(summarizeSpending([])).toEqual({ totalSpent: 0, categories: [] });
  });
});

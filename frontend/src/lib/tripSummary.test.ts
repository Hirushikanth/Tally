import { describe, expect, it } from 'vitest';
import { getRecentEvents, summarizeSpending } from '@/lib/tripSummary';
import { categoryColor, normalizeCategoryLabel } from '@/lib/categories';
import type { BusinessEvent, BusinessEventType } from '@/api/types';

function makeEvent(overrides: Partial<BusinessEvent> & { id: string; type: BusinessEventType; amount: number }): BusinessEvent {
  return {
    tripId: 't1',
    notes: null,
    category: null,
    createdById: 'u1',
    createdAt: '2026-07-02T00:00:00.000Z',
    refundOfId: null,
    ...overrides,
  };
}

describe('category helpers', () => {
  it('normalizes known categories case-insensitively and preserves others', () => {
    expect(normalizeCategoryLabel('food')).toBe('Food');
    expect(normalizeCategoryLabel('TRANSPORT')).toBe('Transport');
    expect(normalizeCategoryLabel(' shopping ')).toBe('Shopping');
    expect(normalizeCategoryLabel(null)).toBe('Other');
    expect(normalizeCategoryLabel('')).toBe('Other');
    expect(normalizeCategoryLabel('Fuel')).toBe('Fuel');
  });

  it('returns template colours with a neutral fallback', () => {
    expect(categoryColor('Food')).toBe('var(--cat-food)');
    expect(categoryColor('Transport')).toBe('var(--cat-transport)');
    expect(categoryColor('Stay')).toBe('var(--cat-stay)');
    expect(categoryColor('Activities')).toBe('var(--cat-activities)');
    expect(categoryColor('Shopping')).toBe('var(--cat-shopping)');
    expect(categoryColor('Misc')).toBe('var(--cat-misc)');
    expect(categoryColor('Fuel')).toBe('var(--cat-misc)');
    expect(categoryColor(null)).toBe('var(--cat-misc)');
  });
});

describe('summarizeSpending', () => {
  it('counts shared expenses and excludes loans, repayments, settlements and adjustments', () => {
    const events: BusinessEvent[] = [
      makeEvent({ id: 'e1', type: 'SHARED_EXPENSE', amount: 10000, category: 'Food' }),
      makeEvent({ id: 'e2', type: 'SHARED_EXPENSE', amount: 5000, category: 'food' }),
      makeEvent({ id: 'e3', type: 'SHARED_EXPENSE', amount: 20000, category: 'Transport' }),
      makeEvent({ id: 'e4', type: 'SHARED_EXPENSE', amount: 3000, category: null }),
      makeEvent({ id: 'e5', type: 'SHARED_EXPENSE', amount: 500, category: 'Shopping' }),
      makeEvent({ id: 'l1', type: 'LOAN', amount: 50000, category: 'Food' }),
      makeEvent({ id: 'r1', type: 'REPAYMENT', amount: 2000 }),
      makeEvent({ id: 's1', type: 'SETTLEMENT', amount: 4000 }),
      makeEvent({ id: 'a1', type: 'ADJUSTMENT', amount: 7000 }),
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
    const events: BusinessEvent[] = [
      makeEvent({ id: 'eA', type: 'SHARED_EXPENSE', amount: 30000, category: 'Stay' }),
      makeEvent({
        id: 'rA',
        type: 'REFUND',
        amount: 10000,
        refundOfId: 'eA',
        refundOf: { id: 'eA', type: 'SHARED_EXPENSE', amount: 30000 },
      }),
      makeEvent({ id: 'eB', type: 'SHARED_EXPENSE', amount: 10000, category: 'Food' }),
      makeEvent({
        id: 'rB',
        type: 'REFUND',
        amount: 2500,
        category: 'Food',
        refundOfId: 'eB',
        refundOf: { id: 'eB', type: 'SHARED_EXPENSE', amount: 10000 },
      }),
      makeEvent({ id: 'eC', type: 'SHARED_EXPENSE', amount: 4000, category: 'Transport' }),
      makeEvent({
        id: 'rC',
        type: 'REFUND',
        amount: 4000,
        refundOfId: 'eC',
      }),
      makeEvent({ id: 'l1', type: 'LOAN', amount: 50000 }),
      makeEvent({
        id: 'rLoan',
        type: 'REFUND',
        amount: 50000,
        refundOfId: 'l1',
        refundOf: { id: 'l1', type: 'LOAN', amount: 50000 },
      }),
      makeEvent({ id: 'st1', type: 'SETTLEMENT', amount: 3000 }),
      // Original not present in the list: fall back to refundOf.type.
      makeEvent({
        id: 'rD',
        type: 'REFUND',
        amount: 1000,
        category: 'Food',
        refundOfId: 'missing-original',
        refundOf: { id: 'missing-original', type: 'SHARED_EXPENSE', amount: 5000 },
      }),
    ];

    const summary = summarizeSpending(events);

    expect(summary.totalSpent).toBe(26500);
    expect(summary.categories).toEqual([
      { category: 'Stay', amount: 20000 },
      { category: 'Food', amount: 6500 },
    ]);
    // Fully refunded categories disappear from the breakdown.
    expect(summary.categories.find((entry) => entry.category === 'Transport')).toBeUndefined();
  });

  it('drops categories that net to zero or less', () => {
    const events: BusinessEvent[] = [
      makeEvent({ id: 'e1', type: 'SHARED_EXPENSE', amount: 5000, category: 'Food' }),
      makeEvent({ id: 'r1', type: 'REFUND', amount: 5000, refundOfId: 'e1' }),
      makeEvent({ id: 'e2', type: 'SHARED_EXPENSE', amount: 2000, category: 'Stay' }),
    ];
    const summary = summarizeSpending(events);
    expect(summary.totalSpent).toBe(2000);
    expect(summary.categories).toEqual([{ category: 'Stay', amount: 2000 }]);
  });
});

describe('getRecentEvents', () => {
  it('returns the newest events first, limited to the requested count', () => {
    const events: BusinessEvent[] = [
      makeEvent({ id: 'old', type: 'SHARED_EXPENSE', amount: 1, createdAt: '2026-07-01T00:00:00.000Z' }),
      makeEvent({ id: 'newest', type: 'SHARED_EXPENSE', amount: 1, createdAt: '2026-07-03T00:00:00.000Z' }),
      makeEvent({ id: 'middle', type: 'SHARED_EXPENSE', amount: 1, createdAt: '2026-07-02T00:00:00.000Z' }),
    ];

    expect(getRecentEvents(events, 2).map((event) => event.id)).toEqual([
      'newest',
      'middle',
    ]);
    expect(events.map((event) => event.id)).toEqual(['old', 'newest', 'middle']);
  });
});

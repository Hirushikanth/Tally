import { describe, expect, it } from 'vitest';
import { buildBreakdown } from '@/lib/eventBreakdown';
import type { BusinessEvent } from '@/api/types';

// Amounts are in minor units: 400000 minor = Rs 4,000.00
function makeSharedExpense(overrides: Partial<BusinessEvent> = {}): BusinessEvent {
  return {
    id: 'e1',
    tripId: 't1',
    type: 'SHARED_EXPENSE',
    notes: 'Dinner at the lodge',
    category: 'Food',
    amount: 400000,
    createdById: 'u1',
    createdAt: '2026-07-02T00:00:00.000Z',
    refundOfId: null,
    metadata: {
      payers: [{ memberId: 'm1', amountPaid: 400000 }],
      split: { method: 'EQUAL', participantIds: ['m1'] },
    },
    ...overrides,
  };
}

describe('buildBreakdown', () => {
  it('uses the singular "person" label for a single-participant equal split', () => {
    const summary = buildBreakdown(makeSharedExpense(), 'LKR');

    expect(summary.method).toBe('Split equally');
    expect(summary.subline).toContain('Rs 4,000.00 each');
    expect(summary.subline.endsWith('1 person')).toBe(true);
    expect(summary.subline).not.toContain('1 people');
  });

  it('uses the plural "people" label for a multi-participant equal split', () => {
    const summary = buildBreakdown(
      makeSharedExpense({
        metadata: {
          payers: [{ memberId: 'm1', amountPaid: 400000 }],
          split: { method: 'EQUAL', participantIds: ['m1', 'm2', 'm3', 'm4'] },
        },
      }),
      'LKR',
    );

    expect(summary.method).toBe('Split equally');
    expect(summary.subline).toContain('Rs 1,000.00 each');
    expect(summary.subline.endsWith('4 people')).toBe(true);
  });

  it('returns an empty summary for non-shared-expense events', () => {
    const loan: BusinessEvent = {
      id: 'e2',
      tripId: 't1',
      type: 'LOAN',
      notes: 'Cash for entrance fee',
      category: null,
      amount: 5000,
      createdById: 'u1',
      createdAt: '2026-07-02T00:00:00.000Z',
      refundOfId: null,
      metadata: { lenderMemberId: 'm2', borrowerMemberId: 'm3' },
    };

    expect(buildBreakdown(loan, 'LKR')).toEqual({
      method: '',
      subline: '',
      people: [],
      derivedFromLedger: false,
    });
  });
});

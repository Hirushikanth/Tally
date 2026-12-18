/**
 * Format a minor-unit integer amount to display currency.
 * Backend stores amounts in integer minor units (e.g. 84200 = Rs 842.00 for
 * LKR). Display is the final presentation step only: every currency shows
 * international grouping and two fraction digits ("Rs 103,000.00",
 * "USD 150.00"); no money math ever uses formatted strings.
 */
export function formatAmount(minorUnits: number, currency = 'LKR'): string {
  const major = minorUnits / 100;
  const formatted = major.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (currency === 'LKR') {
    return `Rs ${formatted}`;
  }
  // Generic fallback: code prefix, same grouping and fraction digits.
  return `${currency} ${formatted}`;
}

/** Compact currency prefix for amount inputs (falls back to the currency code). */
export function currencySymbol(currency = 'LKR'): string {
  const map: Record<string, string> = {
    LKR: 'Rs',
    USD: '$',
    EUR: '€',
    GBP: '£',
    JPY: '¥',
    IDR: 'Rp',
  };
  const code = currency.trim().toUpperCase();
  return map[code] ?? code;
}

/** Format a signed minor-unit amount with the trip currency and a +/- sign. */
export function formatSignedAmount(minorUnits: number, currency = 'LKR'): string {
  if (minorUnits === 0) return formatAmount(0, currency);
  const sign = minorUnits > 0 ? '+' : '−';
  return `${sign} ${formatAmount(Math.abs(minorUnits), currency)}`;
}

/**
 * Get initials from a name (up to 2 characters).
 */
export function getInitials(name: string): string {
  return name
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/**
 * Format a date string to a human-readable relative time or short date.
 */
export function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;

  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/**
 * Map a BusinessEventType to a display label.
 */
export function eventTypeLabel(type: string): string {
  const map: Record<string, string> = {
    SHARED_EXPENSE: 'Shared expense',
    LOAN: 'Loan',
    REPAYMENT: 'Repayment',
    SETTLEMENT: 'Settlement',
    REFUND: 'Refund',
    ADJUSTMENT: 'Adjustment',
  };
  return map[type] ?? type;
}

/**
 * Label a count of all business events (expenses, settlements, loans,
 * repayments, refunds, adjustments) as activities, with correct
 * singular/plural. Counts stay all-event counts; only the label changes.
 */
export function activityCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'activity' : 'activities'}`;
}

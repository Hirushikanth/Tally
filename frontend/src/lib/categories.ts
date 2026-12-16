/**
 * Shared category labelling and colour helpers.
 *
 * Categories are free-form metadata on events, so we map the known template
 * categories case-insensitively to their canonical labels and keep any other
 * user-entered value visible, falling back to the neutral misc colour.
 */

export const KNOWN_CATEGORIES = [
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

export function normalizeCategoryLabel(
  category: string | null | undefined,
): string {
  const raw = category?.trim();
  if (!raw) return 'Other';
  return KNOWN_BY_LOWER.get(raw.toLowerCase()) ?? raw;
}

export function categoryColor(category: string | null | undefined): string {
  switch (normalizeCategoryLabel(category)) {
    case 'Food':
      return 'var(--cat-food)';
    case 'Transport':
      return 'var(--cat-transport)';
    case 'Stay':
      return 'var(--cat-stay)';
    case 'Activities':
      return 'var(--cat-activities)';
    case 'Shopping':
      return 'var(--cat-shopping)';
    default:
      return 'var(--cat-misc)';
  }
}

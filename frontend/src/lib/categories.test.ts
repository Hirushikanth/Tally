import { describe, expect, it } from 'vitest';
import { categoryColor, normalizeCategoryLabel } from '@/lib/categories';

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

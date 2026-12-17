import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const globalCss = readFileSync(
  resolve(import.meta.dirname, '../index.css'),
  'utf8',
);
const authCss = readFileSync(
  resolve(import.meta.dirname, '../pages/auth/AuthPages.css'),
  'utf8',
);

const touchTarget = globalCss.match(/--touch-target:\s*([^;]+);/)?.[1];

describe('auth page touch targets', () => {
  it('defines a 44px touch-target token', () => {
    expect(touchTarget).toBe('44px');
  });

  it('gives inline auth links a >=44px hit box in both dimensions', () => {
    const linkRule = authCss.match(/\.auth-link\s*\{([^}]*)\}/s)?.[1];
    expect(linkRule).toBeTruthy();
    expect(linkRule).toMatch(/display:\s*inline-flex;/);
    expect(linkRule).toMatch(/align-items:\s*center;/);
    expect(linkRule).toMatch(/min-width:\s*var\(--touch-target\);/);
    expect(linkRule).toMatch(/min-height:\s*var\(--touch-target\);/);
  });

  it('keeps text-button auth controls at least 44px square', () => {
    const buttonRule = authCss.match(/\.auth-text-button\s*\{([^}]*)\}/s)?.[1];
    expect(buttonRule).toBeTruthy();
    expect(buttonRule).toMatch(/min-width:\s*var\(--touch-target\);/);
    expect(buttonRule).toMatch(/min-height:\s*var\(--touch-target\);/);
  });
});

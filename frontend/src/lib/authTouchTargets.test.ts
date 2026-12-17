import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const authCss = readFileSync(
  resolve(import.meta.dirname, '../pages/auth/AuthPages.css'),
  'utf8',
);

describe('auth page touch targets', () => {
  it('gives inline auth links a >=44px hit box in both dimensions', () => {
    const linkRule = authCss.match(/\.auth-link\s*\{([^}]*)\}/s)?.[1];
    expect(linkRule).toBeTruthy();
    expect(linkRule).toMatch(/display:\s*inline-flex;/);
    expect(linkRule).toMatch(/align-items:\s*center;/);
    expect(linkRule).toMatch(/min-width:\s*44px;/);
    expect(linkRule).toMatch(/min-height:\s*44px;/);
  });

  it('keeps text-button auth controls at least 44px square', () => {
    const buttonRule = authCss.match(/\.auth-text-button\s*\{([^}]*)\}/s)?.[1];
    expect(buttonRule).toBeTruthy();
    expect(buttonRule).toMatch(/min-width:\s*44px;/);
    expect(buttonRule).toMatch(/min-height:\s*44px;/);
  });
});

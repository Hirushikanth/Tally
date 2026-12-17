import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(import.meta.dirname, '../index.css'), 'utf8');

describe('design tokens', () => {
  it('uses an opaque avatar background token in both themes', () => {
    expect(css.match(/--avatar-bg:\s*#[0-9a-f]{6};/gi)).toHaveLength(3);
    expect(css).toMatch(/\.avatar\s*\{[^}]*background:\s*var\(--avatar-bg\);/s);
  });
});

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (relativePath: string) =>
  readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');

const indexHtml = read('../../index.html');
const favicon = read('../../public/favicon.svg');

describe('branding assets', () => {
  it('uses the Paper & Copper / Night Teal BrandMark favicon', () => {
    expect(favicon).toContain('prefers-color-scheme: dark');
    expect(favicon).toContain('#a14e22');
    expect(favicon).toContain('#2e6f73');
    expect(favicon).toContain('#d2693c');
    expect(favicon).toContain('#7fb3b8');
    expect(favicon).not.toContain('#863bff');
    expect(favicon.match(/<rect\b/g)).toHaveLength(3);
  });

  it('declares light and dark theme-color metadata', () => {
    expect(indexHtml).toContain(
      '<meta name="theme-color" content="#fcf6ee" media="(prefers-color-scheme: light)" />',
    );
    expect(indexHtml).toContain(
      '<meta name="theme-color" content="#0a0f14" media="(prefers-color-scheme: dark)" />',
    );
    expect(indexHtml).toContain('href="/favicon.svg"');
  });
});

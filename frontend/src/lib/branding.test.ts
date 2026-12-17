import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (relativePath: string) =>
  readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');

const indexHtml = read('../../index.html');
const favicon = read('../../public/favicon.svg');
const themeInit = read('../../public/theme-init.js');

function runThemeInit(options: { stored?: string | null; osDark?: boolean }) {
  const attributes: Record<string, string> = {};
  const meta = {
    setAttribute: (name: string, value: string) => {
      attributes[name] = value;
    },
    getAttribute: (name: string) => attributes[name] ?? null,
  };
  const document = {
    documentElement: {
      dataset: {} as Record<string, string>,
      style: {} as Record<string, string>,
    },
    head: { appendChild: () => meta },
    querySelector: (selector: string) =>
      selector === 'meta[name="theme-color"]' ? meta : null,
    createElement: () => meta,
  };
  const window = {
    localStorage: { getItem: () => options.stored ?? null },
    matchMedia: () => ({ matches: options.osDark ?? false }),
  };
  // The prepaint script is plain JS served from public/; evaluate it against
  // a minimal DOM stand-in to verify the resolved theme-color matrix.
  new Function('window', 'document', themeInit)(window, document);
  return {
    theme: document.documentElement.dataset.theme,
    colorScheme: document.documentElement.style.colorScheme,
    themeColor: attributes.content,
  };
}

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

  it('declares a single resolved theme-color metadata without media queries', () => {
    expect(indexHtml).toContain(
      '<meta name="theme-color" content="#fcf6ee" />',
    );
    const themeColorMetas = indexHtml.match(/<meta\s+name="theme-color"[^>]*>/g);
    expect(themeColorMetas).toHaveLength(1);
    expect(themeColorMetas?.[0]).not.toContain('media=');
    expect(indexHtml).toContain('href="/favicon.svg"');
  });

  describe('theme-init prepaint script', () => {
    it('uses the light theme-color for OS light with no stored choice', () => {
      expect(runThemeInit({ osDark: false })).toEqual({
        theme: 'light',
        colorScheme: 'light',
        themeColor: '#fcf6ee',
      });
    });

    it('uses the dark theme-color for OS dark with no stored choice', () => {
      expect(runThemeInit({ osDark: true })).toEqual({
        theme: 'dark',
        colorScheme: 'dark',
        themeColor: '#0a0f14',
      });
    });

    it('uses the stored dark choice even when the OS is light', () => {
      expect(runThemeInit({ stored: 'dark', osDark: false })).toEqual({
        theme: 'dark',
        colorScheme: 'dark',
        themeColor: '#0a0f14',
      });
    });

    it('uses the stored light choice even when the OS is dark', () => {
      expect(runThemeInit({ stored: 'light', osDark: true })).toEqual({
        theme: 'light',
        colorScheme: 'light',
        themeColor: '#fcf6ee',
      });
    });

    it('uses the OS light theme for stored system', () => {
      expect(runThemeInit({ stored: 'system', osDark: false })).toEqual({
        theme: 'light',
        colorScheme: 'light',
        themeColor: '#fcf6ee',
      });
    });

    it('uses the OS dark theme for stored system', () => {
      expect(runThemeInit({ stored: 'system', osDark: true })).toEqual({
        theme: 'dark',
        colorScheme: 'dark',
        themeColor: '#0a0f14',
      });
    });

    it('ignores invalid stored values and falls back to the OS', () => {
      expect(runThemeInit({ stored: 'sepia', osDark: true })).toEqual({
        theme: 'dark',
        colorScheme: 'dark',
        themeColor: '#0a0f14',
      });
    });
  });
});

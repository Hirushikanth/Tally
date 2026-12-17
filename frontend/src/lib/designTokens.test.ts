import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const srcDir = resolve(import.meta.dirname, '..');
const css = readFileSync(join(srcDir, 'index.css'), 'utf8');
const eventDetailsCss = readFileSync(
  join(srcDir, 'components/events/EventDetailsModal.css'),
  'utf8',
);

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

function luminance(hex: string) {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset + 1, offset + 3), 16) / 255;
    return value <= 0.04045
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrast(foreground: string, background: string) {
  const foregroundLuminance = luminance(foreground);
  const backgroundLuminance = luminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('design tokens', () => {
  it('uses an opaque avatar background token in both themes', () => {
    expect(css.match(/--avatar-bg:\s*#[0-9a-f]{6};/gi)).toHaveLength(3);
    expect(css).toMatch(/\.avatar\s*\{[^}]*background:\s*var\(--avatar-bg\);/s);
  });

  it('uses a dark-theme accent text token that meets AA on glass', () => {
    expect(css.match(/--acc-text:\s*#[0-9a-f]{6};/gi)).toHaveLength(3);
    expect(eventDetailsCss).toMatch(
      /\.event-detail-flow-middle\s+\.mono-amount\s*\{[^}]*color:\s*var\(--acc-text\);/s,
    );
    const darkToken = css.match(
      /:root\[data-theme='dark'\][^}]*--acc-text:\s*(#[0-9a-f]{6});/s,
    )?.[1];
    expect(darkToken).toBeTruthy();
    // Dark glass over the modal panel composites to #17252b.
    expect(contrast(darkToken!, '#17252b')).toBeGreaterThanOrEqual(4.8);
  });

  it('defines theme-aware skeleton tokens and disables shimmer for reduced motion', () => {
    expect(css.match(/--skeleton-base:/g)).toHaveLength(3);
    expect(css.match(/--skeleton-highlight:/g)).toHaveLength(3);
    expect(css).toMatch(
      /\.skeleton\s*\{[^}]*background:\s*linear-gradient\([^}]*var\(--skeleton-base\)[^}]*var\(--skeleton-highlight\)/s,
    );
    expect(css).toMatch(/@keyframes tally-skeleton-shimmer\s*\{/);
    const reducedMotion = css.slice(
      css.indexOf('@media (prefers-reduced-motion: reduce)'),
    );
    expect(reducedMotion).toMatch(
      /\.skeleton\s*\{[^}]*animation:\s*none;[^}]*\}/s,
    );
  });

  it('gives skeleton heading containers a definite width', () => {
    const rules: Array<[string, RegExp]> = [
      [
        'pages/trips/TripDashboardPage.css',
        /\.dashboard-loading\s+\.dashboard-heading\s*\{[^}]*width:\s*100%;/s,
      ],
      [
        'pages/trips/BalancesPage.css',
        /\.balances-loading\s+\.balances-heading\s*\{[^}]*width:\s*100%;/s,
      ],
      [
        'pages/trips/LedgerPage.css',
        /\.ledger-loading\s+\.ledger-heading\s*\{[^}]*width:\s*100%;/s,
      ],
      [
        'pages/trips/SettleUpPage.css',
        /\.settle-loading-page\s+\.settle-heading\s*\{[^}]*width:\s*100%;/s,
      ],
    ];
    for (const [file, pattern] of rules) {
      expect(readFileSync(join(srcDir, file), 'utf8'), file).toMatch(pattern);
    }
  });

  it('keeps literal colour values inside index.css tokens', () => {
    const literalColour = /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i;
    for (const file of cssFiles(srcDir)) {
      if (file === join(srcDir, 'index.css')) continue;
      expect(readFileSync(file, 'utf8'), file).not.toMatch(literalColour);
    }
  });
});

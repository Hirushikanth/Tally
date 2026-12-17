import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(import.meta.dirname, '../index.css'), 'utf8');
const eventDetailsCss = readFileSync(
  resolve(import.meta.dirname, '../components/events/EventDetailsModal.css'),
  'utf8',
);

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
});

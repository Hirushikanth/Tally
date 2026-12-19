import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const globalCss = readFileSync(
  resolve(import.meta.dirname, '../index.css'),
  'utf8',
);
const balanceChartCss = readFileSync(
  resolve(import.meta.dirname, '../components/ledger/BalanceChart.css'),
  'utf8',
);

describe('iOS form controls (C4-01)', () => {
  it('keeps text-entry controls at 16px on iOS so focus never auto-zooms', () => {
    const iosBlock = globalCss.match(
      /@supports\s*\(-webkit-touch-callout:\s*none\)\s*\{([\s\S]*?)\n\}/,
    )?.[1];
    expect(iosBlock).toBeTruthy();
    for (const selector of ['.form-input', '.form-select', '.form-textarea']) {
      expect(iosBlock).toContain(selector);
    }
    expect(iosBlock).toMatch(/font-size:\s*16px;/);
  });
});

describe('BalanceChart narrow layout (C4-02)', () => {
  const narrowBlock =
    balanceChartCss.match(/@media\s*\(max-width:\s*560px\)\s*\{([\s\S]*?)\n\}/)?.[1] ??
    '';

  it('gives the amount column enough room for full signed LKR amounts', () => {
    const amountWidth = narrowBlock.match(
      /--zc-amount-w:\s*clamp\((\d+)px,\s*(\d+)vw,\s*(\d+)px\);/,
    );
    expect(amountWidth).toBeTruthy();
    expect(Number(amountWidth![1])).toBeGreaterThanOrEqual(100);
    expect(Number(amountWidth![2])).toBe(32);
    expect(Number(amountWidth![3])).toBeGreaterThanOrEqual(120);
  });
});

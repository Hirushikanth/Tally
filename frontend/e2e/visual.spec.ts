import { expect, test } from './fixtures/test';
import { projectMatrix, VIEW_CASES } from './fixtures/views';

/**
 * Tier 1 Playwright visual regression matrix (API-mocked production build).
 * Projects are `{theme}-{width}`; snapshots live in
 * `e2e/__screenshots__/{platform}/{projectName}/{view}.png` (per-platform).
 */
test.describe('Tier 1 visual snapshots', () => {
  for (const view of VIEW_CASES) {
    test(view.name, async ({ page }, testInfo) => {
      const { theme, width } = projectMatrix(testInfo);
      test.skip(
        !view.widths.includes(width),
        `${view.name} is not part of the Tier 1 matrix at ${width}px`,
      );

      await view.open(page, theme);
      // Viewport captures (not fullPage) keep fixed chrome — desktop sidebar,
      // mobile bottom nav, modal overlays and sheets — anchored as rendered.
      await expect(page).toHaveScreenshot(`${view.name}.png`);
    });
  }
});

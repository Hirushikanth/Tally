import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures/test';
import { projectMatrix, VIEW_CASES } from './fixtures/views';

const AXE_TAGS = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
];

/**
 * Real-browser accessibility scan for every Tier 1 view in both themes and at
 * each captured width. Fails only on critical/serious impact violations (no
 * disabled rules) — this is the colour-contrast and dark-theme gate that jsdom
 * cannot provide.
 */
test.describe('Tier 1 real-browser axe', () => {
  for (const view of VIEW_CASES) {
    test(view.name, async ({ page }, testInfo) => {
      const { theme, width } = projectMatrix(testInfo);
      test.skip(
        !view.widths.includes(width),
        `${view.name} is not part of the Tier 1 matrix at ${width}px`,
      );

      await view.open(page, theme);

      const results = await new AxeBuilder({ page })
        .withTags(AXE_TAGS)
        .analyze();

      const serious = results.violations.filter(
        (violation) =>
          violation.impact === 'critical' || violation.impact === 'serious',
      );
      const summary = serious.map((violation) => {
        const targets = violation.nodes
          .map((node) => node.target.join(' '))
          .join('; ');
        return `${violation.id} [${violation.impact}] ${violation.help} (${violation.nodes.length} node(s)): ${targets}`;
      });

      expect(
        summary,
        `Axe critical/serious violations on ${view.name} (${theme}, ${width}px):\n${summary.join('\n')}`,
      ).toEqual([]);
    });
  }
});

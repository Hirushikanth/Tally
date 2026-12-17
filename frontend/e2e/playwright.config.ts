import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const E2E_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(E2E_DIR, '..');

const HOST = '127.0.0.1';
const PORT = 4173;
const BASE_URL = `http://${HOST}:${PORT}`;

type Theme = 'light' | 'dark';
type Width = 390 | 820 | 1440;

const THEMES: readonly Theme[] = ['light', 'dark'];
const WIDTHS: readonly Width[] = [390, 820, 1440];
const VIEWPORTS: Record<Width, { width: number; height: number }> = {
  390: { width: 390, height: 844 },
  820: { width: 820, height: 1180 },
  1440: { width: 1440, height: 900 },
};

export default defineConfig({
  testDir: E2E_DIR,
  testMatch: '*.spec.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 45_000,

  outputDir: path.join(E2E_DIR, 'test-results'),

  reporter: [
    ['list'],
    [
      'html',
      {
        outputFolder: path.join(E2E_DIR, 'playwright-report'),
        open: 'never',
      },
    ],
  ],

  // Baselines are shared across OS (no platform/snapshotSuffix token) so the
  // Linux CI artifact can be committed and consumed locally. See the WP5 notes
  // in docs/planning/PHASE4_FRONTEND_FINISH_PLAN.md for cross-OS caveats.
  snapshotPathTemplate:
    '{testDir}/__screenshots__/{projectName}/{arg}{ext}',

  expect: {
    timeout: 10_000,
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.002,
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
    },
  },

  use: {
    baseURL: BASE_URL,
    locale: 'en-GB',
    timezoneId: 'Asia/Colombo',
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },

  // One project per { theme × viewport width }. Tests read `metadata.theme`
  // and `metadata.width`; `colorScheme` matches the explicit seeded theme.
  projects: THEMES.flatMap((theme) =>
    WIDTHS.map((width) => ({
      name: `${theme}-${width}`,
      metadata: { theme, width },
      use: {
        viewport: VIEWPORTS[width],
        colorScheme: theme,
      },
    })),
  ),

  webServer: {
    command: `pnpm build && pnpm exec vite preview --host ${HOST} --port ${PORT} --strictPort`,
    cwd: FRONTEND_DIR,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});

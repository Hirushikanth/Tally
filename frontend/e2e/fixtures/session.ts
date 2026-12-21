import { expect, type Page } from '@playwright/test';
import { CURRENT_USER, FIXED_NOW } from './data';

export type Theme = 'light' | 'dark';
export type ViewportWidth = 390 | 820 | 1440;

export const AUTH_STORAGE_KEY = 'tally-auth';
export const THEME_STORAGE_KEY = 'tally-theme';

/**
 * Exact zustand `persist` envelope for `useAuthStore` (see
 * src/store/auth.store.ts): `{ state: { user, token, refreshToken,
 * isAuthenticated }, version: 0 }`.
 */
export const AUTH_STORAGE = {
  state: {
    user: {
      id: CURRENT_USER.id,
      name: CURRENT_USER.name,
      email: CURRENT_USER.email,
    },
    token: 'e2e-access-token',
    refreshToken: 'e2e-refresh-token',
    isAuthenticated: true,
  },
  version: 0,
} as const;

export interface SessionOptions {
  theme: Theme;
  authenticated: boolean;
}

/**
 * Injected only for visual determinism: hide OS scrollbar chrome so the
 * layout width is identical across macOS/Linux. CSS animations and
 * transitions are left to `reducedMotion: 'reduce'` + Playwright's
 * `animations: 'disabled'` screenshot handling.
 */
export const TEST_CSS = `
  * {
    scrollbar-width: none !important;
  }
  *::-webkit-scrollbar {
    display: none !important;
  }
`;

/**
 * Freeze the clock and seed theme/auth localStorage before any app script runs.
 * Must be called before `page.goto`.
 */
export async function preparePage(
  page: Page,
  { theme, authenticated }: SessionOptions,
): Promise<void> {
  await page.clock.setFixedTime(FIXED_NOW);
  await page.addInitScript(
    ({ themeValue, authenticatedValue, authValue }) => {
      try {
        window.localStorage.setItem('tally-theme', themeValue);
        // Seed the session once for the initial document. Later navigations
        // (reload, logout+login, forced-401 redirect) must observe the
        // persisted auth state the app itself wrote, not be re-seeded.
        if (authenticatedValue) {
          if (window.localStorage.getItem('tally-auth') === null) {
            window.localStorage.setItem('tally-auth', authValue);
          }
        } else {
          window.localStorage.removeItem('tally-auth');
        }
      } catch {
        // Ignore storage errors on opaque origins; real pages run on http.
      }
    },
    {
      themeValue: theme,
      authenticatedValue: authenticated,
      authValue: JSON.stringify(AUTH_STORAGE),
    },
  );
}

export async function openView(
  page: Page,
  path: string,
  options: SessionOptions,
): Promise<void> {
  await preparePage(page, options);
  await page.goto(path, { waitUntil: 'load' });
  await page.addStyleTag({ content: TEST_CSS });
  await expect(page.locator('html')).toHaveAttribute('data-theme', options.theme);
}

/**
 * Wait until loading skeletons are gone, self-hosted fonts are ready, and all
 * finite CSS animations/transitions (page entrances, modals, chart bars) have
 * settled.
 */
export async function waitForStable(page: Page): Promise<void> {
  await expect(page.locator('.skeleton')).toHaveCount(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.evaluate(async () => {
    const isFiniteAnimation = (animation: Animation): boolean => {
      const timing = animation.effect?.getComputedTiming();
      return Boolean(
        timing &&
          typeof timing.endTime === 'number' &&
          Number.isFinite(timing.endTime) &&
          timing.endTime > 0,
      );
    };
    for (let pass = 0; pass < 2; pass += 1) {
      const animations = document
        .getAnimations()
        .filter(isFiniteAnimation);
      await Promise.all(
        animations.map((animation) =>
          animation.finished.catch(() => undefined),
        ),
      );
    }
  });
}

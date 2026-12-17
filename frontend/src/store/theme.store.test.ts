import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  THEME_STORAGE_KEY,
  applyTheme,
  getStoredTheme,
  initTheme,
  resolveInitialTheme,
  useThemeStore,
} from '@/store/theme.store';

type ChangeListener = (event: MediaQueryListEvent) => void;

let osDark = false;
const listeners = new Set<ChangeListener>();
const addEventListener = vi.fn((type: string, listener: ChangeListener) => {
  if (type === 'change') listeners.add(listener);
});
const removeEventListener = vi.fn((type: string, listener: ChangeListener) => {
  if (type === 'change') listeners.delete(listener);
});

function mockMatchMedia(matchesDark: boolean) {
  osDark = matchesDark;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      get matches() {
        return osDark && query.includes('dark');
      },
      media: query,
      onchange: null,
      addEventListener,
      removeEventListener,
      dispatchEvent: vi.fn(),
    })),
  });
}

function setOsDark(matchesDark: boolean) {
  osDark = matchesDark;
  for (const listener of [...listeners]) {
    listener({
      matches: matchesDark,
      media: '(prefers-color-scheme: dark)',
    } as MediaQueryListEvent);
  }
}

let cleanupTheme: (() => void) | null = null;

beforeEach(() => {
  cleanupTheme?.();
  cleanupTheme = null;
  window.localStorage.clear();
  listeners.clear();
  addEventListener.mockClear();
  removeEventListener.mockClear();
  mockMatchMedia(false);
  document.documentElement.dataset.theme = '';
  document.documentElement.style.colorScheme = '';
  document.head
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((meta) => meta.remove());
  const meta = document.createElement('meta');
  meta.setAttribute('name', 'theme-color');
  meta.setAttribute('content', '#fcf6ee');
  document.head.appendChild(meta);
  useThemeStore.setState({ theme: 'light', resolvedTheme: 'light' });
});

const themeColor = () =>
  document.querySelector('meta[name="theme-color"]')?.getAttribute('content');

afterEach(() => {
  cleanupTheme?.();
  cleanupTheme = null;
  vi.restoreAllMocks();
});

describe('theme store', () => {
  it('resolves the stored explicit choice before the OS preference', () => {
    mockMatchMedia(true);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    expect(getStoredTheme()).toBe('light');
    expect(resolveInitialTheme()).toBe('light');
  });

  it('accepts stored system and resolves it from the OS preference', () => {
    mockMatchMedia(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'system');
    expect(getStoredTheme()).toBe('system');
    expect(resolveInitialTheme()).toBe('light');

    mockMatchMedia(true);
    expect(getStoredTheme()).toBe('system');
    expect(resolveInitialTheme()).toBe('dark');
  });

  it('falls back to the OS preference on first visit', () => {
    mockMatchMedia(true);
    expect(getStoredTheme()).toBeNull();
    expect(resolveInitialTheme()).toBe('dark');

    mockMatchMedia(false);
    expect(resolveInitialTheme()).toBe('light');
  });

  it('ignores invalid stored values', () => {
    mockMatchMedia(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    expect(getStoredTheme()).toBeNull();
    expect(resolveInitialTheme()).toBe('light');
  });

  it('applies and persists an explicit theme choice', () => {
    applyTheme('light');
    useThemeStore.getState().setTheme('dark');

    expect(useThemeStore.getState().theme).toBe('dark');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(themeColor()).toBe('#0a0f14');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('resolves and persists system from the OS preference', () => {
    mockMatchMedia(true);
    useThemeStore.getState().setTheme('system');

    expect(useThemeStore.getState().theme).toBe('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(themeColor()).toBe('#0a0f14');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');

    mockMatchMedia(false);
    useThemeStore.getState().setTheme('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(themeColor()).toBe('#fcf6ee');
  });

  it('follows live OS changes while system is selected', () => {
    mockMatchMedia(false);
    cleanupTheme = initTheme();
    expect(addEventListener).toHaveBeenCalledTimes(1);

    window.localStorage.setItem(THEME_STORAGE_KEY, 'system');
    useThemeStore.getState().setTheme('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('light');

    setOsDark(true);
    expect(useThemeStore.getState().theme).toBe('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(themeColor()).toBe('#0a0f14');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');

    setOsDark(false);
    expect(useThemeStore.getState().resolvedTheme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(themeColor()).toBe('#fcf6ee');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
  });

  it('ignores OS changes while an explicit theme is selected', () => {
    mockMatchMedia(false);
    cleanupTheme = initTheme();
    useThemeStore.getState().setTheme('light');

    setOsDark(true);
    expect(useThemeStore.getState().theme).toBe('light');
    expect(useThemeStore.getState().resolvedTheme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(themeColor()).toBe('#fcf6ee');
  });

  it('switches to and from system without stale OS updates', () => {
    mockMatchMedia(true);
    cleanupTheme = initTheme();

    useThemeStore.getState().setTheme('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');

    useThemeStore.getState().setTheme('light');
    expect(useThemeStore.getState().resolvedTheme).toBe('light');

    setOsDark(false);
    setOsDark(true);
    expect(useThemeStore.getState().theme).toBe('light');
    expect(useThemeStore.getState().resolvedTheme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');

    useThemeStore.getState().setTheme('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('attaches one OS listener across init calls and removes it on cleanup', () => {
    mockMatchMedia(false);
    const cleanup = initTheme();
    const duplicateCleanup = initTheme();
    expect(addEventListener).toHaveBeenCalledTimes(1);

    cleanup();
    expect(removeEventListener).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);

    duplicateCleanup();
    expect(removeEventListener).toHaveBeenCalledTimes(1);

    cleanupTheme = initTheme();
    expect(addEventListener).toHaveBeenCalledTimes(2);
  });

  it('syncs the theme-color meta whenever applyTheme runs', () => {
    applyTheme('dark');
    expect(themeColor()).toBe('#0a0f14');
    applyTheme('light');
    expect(themeColor()).toBe('#fcf6ee');
  });

  it('creates the theme-color meta if it is missing', () => {
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((meta) => meta.remove());
    applyTheme('dark');
    expect(themeColor()).toBe('#0a0f14');
    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(
      1,
    );
  });

  it('toggles between light and dark and persists each change', () => {
    applyTheme('light');
    useThemeStore.setState({ theme: 'light', resolvedTheme: 'light' });

    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe('dark');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(themeColor()).toBe('#0a0f14');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe('light');
    expect(useThemeStore.getState().resolvedTheme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(themeColor()).toBe('#fcf6ee');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('toggles from system to the explicit opposite of the resolved theme', () => {
    mockMatchMedia(false);
    useThemeStore.getState().setTheme('system');
    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe('dark');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    mockMatchMedia(true);
    useThemeStore.getState().setTheme('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe('light');
    expect(useThemeStore.getState().resolvedTheme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('initializes from stored system and follows external OS changes', async () => {
    vi.resetModules();
    window.localStorage.setItem(THEME_STORAGE_KEY, 'system');
    mockMatchMedia(true);

    const fresh = await import('@/store/theme.store');
    expect(fresh.useThemeStore.getState().theme).toBe('system');
    expect(fresh.useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(themeColor()).toBe('#0a0f14');

    const cleanup = fresh.initTheme();
    setOsDark(false);
    expect(fresh.useThemeStore.getState().theme).toBe('system');
    expect(fresh.useThemeStore.getState().resolvedTheme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(themeColor()).toBe('#fcf6ee');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    cleanup();
  });
});

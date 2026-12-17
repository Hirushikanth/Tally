import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  THEME_STORAGE_KEY,
  applyTheme,
  getStoredTheme,
  resolveInitialTheme,
  useThemeStore,
} from '@/store/theme.store';

function mockMatchMedia(matchesDark: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: matchesDark && query.includes('dark'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.dataset.theme = '';
  document.documentElement.style.colorScheme = '';
  document.head
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((meta) => meta.remove());
  const meta = document.createElement('meta');
  meta.setAttribute('name', 'theme-color');
  meta.setAttribute('content', '#fcf6ee');
  document.head.appendChild(meta);
  useThemeStore.setState({ theme: 'light' });
});

const themeColor = () =>
  document.querySelector('meta[name="theme-color"]')?.getAttribute('content');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('theme store', () => {
  it('resolves the stored choice before the OS preference', () => {
    mockMatchMedia(true);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    expect(getStoredTheme()).toBe('light');
    expect(resolveInitialTheme()).toBe('light');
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
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(themeColor()).toBe('#0a0f14');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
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
    useThemeStore.setState({ theme: 'light' });

    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe('dark');
    expect(themeColor()).toBe('#0a0f14');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(themeColor()).toBe('#fcf6ee');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });
});

import { create } from 'zustand';

export type Theme = 'light' | 'dark';
export type ThemePreference = Theme | 'system';

export const THEME_STORAGE_KEY = 'tally-theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Browser toolbar color matching each resolved app theme's background. */
export const THEME_COLORS: Record<Theme, string> = {
  light: '#fcf6ee',
  dark: '#0a0f14',
};

function isThemePreference(value: string | null): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

/** Read the user's saved choice, if any. */
export function getStoredTheme(): ThemePreference | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : null;
  } catch {
    return null;
  }
}

/** Resolve the operating system preference (defaults to light). */
export function getSystemTheme(): Theme {
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(DARK_QUERY).matches
  ) {
    return 'dark';
  }
  return 'light';
}

function resolveTheme(preference: ThemePreference): Theme {
  return preference === 'system' ? getSystemTheme() : preference;
}

/** First visit or "System" follows the OS; an explicit choice always wins. */
export function resolveInitialTheme(): Theme {
  return resolveTheme(getStoredTheme() ?? 'system');
}

/** Apply the theme to the document root so CSS tokens switch. */
export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  let meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (!meta && document.head) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  if (meta) meta.setAttribute('content', THEME_COLORS[theme]);
}

interface ThemeState {
  theme: ThemePreference;
  resolvedTheme: Theme;
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: () => void;
}

const initialTheme = getStoredTheme() ?? 'system';

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: initialTheme,
  resolvedTheme: resolveTheme(initialTheme),

  setTheme: (theme) => {
    const resolvedTheme = resolveTheme(theme);
    applyTheme(resolvedTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage can be unavailable (private mode / blocked storage); the
      // choice still applies for the current session.
    }
    set({ theme, resolvedTheme });
  },

  toggleTheme: () => {
    const current = resolveTheme(get().theme);
    get().setTheme(current === 'dark' ? 'light' : 'dark');
  },
}));

// Keep the document in sync as soon as the store is imported.
applyTheme(useThemeStore.getState().resolvedTheme);

let detachSystemListener: (() => void) | null = null;

/**
 * Apply the resolved theme and follow OS changes while "System" is selected.
 * Called once from the app entry point; returns a cleanup for tests/HMR.
 */
export function initTheme(): () => void {
  applyTheme(useThemeStore.getState().resolvedTheme);

  if (detachSystemListener) return detachSystemListener;
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return () => {};
  }

  const mediaQuery = window.matchMedia(DARK_QUERY);
  if (typeof mediaQuery.addEventListener !== 'function') return () => {};

  const listener = (event: MediaQueryListEvent) => {
    if (useThemeStore.getState().theme !== 'system') return;
    const next: Theme = event.matches ? 'dark' : 'light';
    applyTheme(next);
    useThemeStore.setState({ resolvedTheme: next });
  };
  mediaQuery.addEventListener('change', listener);

  const cleanup = () => {
    if (detachSystemListener !== cleanup) return;
    mediaQuery.removeEventListener('change', listener);
    detachSystemListener = null;
  };
  detachSystemListener = cleanup;
  return cleanup;
}

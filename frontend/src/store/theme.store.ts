import { create } from 'zustand';

export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'tally-theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Browser toolbar color matching each resolved app theme's background. */
export const THEME_COLORS: Record<Theme, string> = {
  light: '#fcf6ee',
  dark: '#0a0f14',
};

function isTheme(value: string | null): value is Theme {
  return value === 'light' || value === 'dark';
}

/** Read the user's explicit choice, if any. */
export function getStoredTheme(): Theme | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(stored) ? stored : null;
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

/** First visit follows the OS; an explicit stored choice always wins. */
export function resolveInitialTheme(): Theme {
  return getStoredTheme() ?? getSystemTheme();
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
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: resolveInitialTheme(),

  setTheme: (theme) => {
    applyTheme(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage can be unavailable (private mode / blocked storage); the
      // choice still applies for the current session.
    }
    set({ theme });
  },

  toggleTheme: () => {
    get().setTheme(get().theme === 'dark' ? 'light' : 'dark');
  },
}));

// Keep the document in sync as soon as the store is imported.
applyTheme(useThemeStore.getState().theme);

let systemListenerAttached = false;

/**
 * Apply the resolved theme and follow OS changes until the user makes an
 * explicit choice. Called once from the app entry point.
 */
export function initTheme(): void {
  applyTheme(useThemeStore.getState().theme);

  if (
    systemListenerAttached ||
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return;
  }

  systemListenerAttached = true;
  const mediaQuery = window.matchMedia(DARK_QUERY);
  if (typeof mediaQuery.addEventListener !== 'function') return;

  mediaQuery.addEventListener('change', (event: MediaQueryListEvent) => {
    if (getStoredTheme() !== null) return;
    const next: Theme = event.matches ? 'dark' : 'light';
    applyTheme(next);
    useThemeStore.setState({ theme: next });
  });
}

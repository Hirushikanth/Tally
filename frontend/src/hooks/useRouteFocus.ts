import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

/**
 * Moves focus to the new page heading (or the main landmark) after a route
 * change, without stealing focus on initial load. Makes the skip-link target
 * and SPA navigation usable with keyboard and assistive technology.
 */
export function useRouteFocus() {
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const isFirstRender = useRef(true);
  const lastPathname = useRef(location.pathname);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      lastPathname.current = location.pathname;
      return;
    }
    if (lastPathname.current === location.pathname) return;
    lastPathname.current = location.pathname;

    const main = mainRef.current;
    if (!main) return;

    const heading = main.querySelector<HTMLElement>('h1');
    const target = heading ?? main;
    if (target === main) {
      main.focus({ preventScroll: true });
    } else {
      if (!heading?.hasAttribute('tabindex')) {
        heading?.setAttribute('tabindex', '-1');
      }
      heading?.focus({ preventScroll: true });
    }
  }, [location.pathname]);

  return mainRef;
}

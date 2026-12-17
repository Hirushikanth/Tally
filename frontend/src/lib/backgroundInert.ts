/**
 * Marks background app chrome `inert` while an overlay dialog is open.
 *
 * Each overlay registers the selectors of the app regions that sit behind it.
 * An element is inert while at least one active registration targets it, and
 * its prior inert state is restored once the last registration releases it.
 * This keeps chained/overlapping dialogs safe: closing one dialog while another
 * is still open never removes inertness from the background.
 */

interface BackgroundRegistration {
  selectors: readonly string[];
}

/** Background chrome hidden behind a desktop Modal (toasts are outside .app-shell). */
export const MODAL_BACKGROUND_SELECTORS = ['.skip-link', '.app-shell'] as const;

/**
 * Background chrome hidden behind the mobile More sheet. The sheet itself
 * lives inside Sidebar alongside these regions, so inert them individually
 * rather than their shared .app-shell ancestor.
 */
export const MORE_SHEET_BACKGROUND_SELECTORS = [
  '.skip-link',
  '.sidebar',
  '.app-main',
  '.bottom-nav',
] as const;

const registrations = new Set<BackgroundRegistration>();
/** Elements we have touched, with whether they were inert before we touched them. */
const previousInert = new Map<Element, boolean>();
let observer: MutationObserver | null = null;

function applyBackgroundInert() {
  if (typeof document === 'undefined') return;

  const desired = new Set<Element>();
  for (const registration of registrations) {
    for (const selector of registration.selectors) {
      document.querySelectorAll(selector).forEach((element) => {
        desired.add(element);
      });
    }
  }

  for (const [element, wasInert] of Array.from(previousInert)) {
    if (desired.has(element)) continue;
    if (wasInert) {
      element.setAttribute('inert', '');
    } else {
      element.removeAttribute('inert');
    }
    previousInert.delete(element);
  }

  for (const element of desired) {
    if (!previousInert.has(element)) {
      previousInert.set(element, element.hasAttribute('inert'));
    }
    element.setAttribute('inert', '');
  }
}

function startObserver() {
  if (observer || typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return;
  }
  if (!document.body) return;
  // Re-apply if background regions mount after a dialog opens (e.g. route or
  // shell remounts). Watch childList only so our own inert attribute writes
  // do not retrigger the observer.
  observer = new MutationObserver(() => applyBackgroundInert());
  observer.observe(document.body, { childList: true, subtree: true });
}

function stopObserver() {
  observer?.disconnect();
  observer = null;
}

/**
 * Register a background-inert scope. Returns a release function that is safe
 * to call more than once. Must be called from an effect and released on cleanup.
 */
export function inertBackground(selectors: readonly string[]): () => void {
  const registration: BackgroundRegistration = { selectors };
  registrations.add(registration);
  applyBackgroundInert();
  startObserver();

  let released = false;
  return () => {
    if (released) return;
    released = true;
    registrations.delete(registration);
    applyBackgroundInert();
    if (registrations.size === 0) stopObserver();
  };
}

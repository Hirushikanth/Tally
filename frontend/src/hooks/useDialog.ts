import { useEffect, useRef } from 'react';
import type { MouseEvent, RefObject } from 'react';
import { inertBackground } from '@/lib/backgroundInert';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

interface DialogStackEntry {
  id: symbol;
  getPanel: () => HTMLElement | null;
}

const dialogStack: DialogStackEntry[] = [];

/** Return the visually topmost open dialog (last in document order). */
function getTopmostDialog(): DialogStackEntry | null {
  const connected = dialogStack.filter((entry) => {
    const panel = entry.getPanel();
    return panel !== null && panel.isConnected;
  });
  if (connected.length === 0) return null;
  let top = connected[0]!;
  for (let i = 1; i < connected.length; i += 1) {
    const candidate = connected[i]!;
    const topPanel = top.getPanel();
    const candidatePanel = candidate.getPanel();
    if (
      topPanel &&
      candidatePanel &&
      (topPanel.compareDocumentPosition(candidatePanel) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
        0
    ) {
      top = candidate;
    }
  }
  return top;
}

let bodyScrollLockCount = 0;
let previousBodyOverflow: string | null = null;

function lockBodyScroll() {
  if (typeof document === 'undefined') return;
  if (bodyScrollLockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  bodyScrollLockCount += 1;
}

function unlockBodyScroll() {
  if (typeof document === 'undefined' || bodyScrollLockCount === 0) return;
  bodyScrollLockCount -= 1;
  if (bodyScrollLockCount === 0) {
    document.body.style.overflow = previousBodyOverflow ?? '';
    previousBodyOverflow = null;
  }
}

export interface UseDialogOptions {
  open: boolean;
  onClose: () => void;
  /** Background app regions to mark inert while the dialog is open. */
  inertSelectors: readonly string[];
  /** Element to focus when the dialog opens. Defaults to the dialog panel. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Optional explicit element to focus when the dialog closes. */
  returnFocusTo?: HTMLElement | null;
  /** Optional stable trigger element to focus when the dialog closes. */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

export interface UseDialogResult {
  panelRef: RefObject<HTMLDivElement | null>;
  overlayHandlers: {
    onMouseDown: (event: MouseEvent<HTMLElement>) => void;
    onClick: (event: MouseEvent<HTMLElement>) => void;
  };
}

/**
 * Shared dialog behaviour for modal overlays and sheets: focus trap, Escape
 * handling for the topmost dialog, initial focus and restore, body scroll
 * locking, drag-safe overlay dismissal, and background inert registration.
 */
export function useDialog({
  open,
  onClose,
  inertSelectors,
  initialFocusRef,
  returnFocusTo,
  returnFocusRef,
}: UseDialogOptions): UseDialogResult {
  const panelRef = useRef<HTMLDivElement>(null);
  const lastFocusedRef = useRef<Element | null>(null);
  const explicitReturnFocusRef = useRef<HTMLElement | null>(returnFocusTo ?? null);
  const initialFocusRefRef = useRef(initialFocusRef);
  const returnFocusRefRef = useRef(returnFocusRef);
  const overlayMouseDownRef = useRef(false);
  const wasOpenRef = useRef(false);
  const dialogIdRef = useRef<symbol>(Symbol('dialog'));
  const inertSelectorsRef = useRef(inertSelectors);
  const onCloseRef = useRef(onClose);
  explicitReturnFocusRef.current = returnFocusTo ?? null;
  initialFocusRefRef.current = initialFocusRef;
  returnFocusRefRef.current = returnFocusRef;
  inertSelectorsRef.current = inertSelectors;
  onCloseRef.current = onClose;

  // Lock background scrolling and make the app behind the dialog inert while it
  // is open. Each open dialog holds its own registration so chained dialogs
  // keep the background locked and inert until the last one closes.
  useEffect(() => {
    if (!open) return;
    lockBodyScroll();
    const releaseInert = inertBackground(inertSelectorsRef.current);
    return () => {
      releaseInert();
      unlockBodyScroll();
    };
  }, [open]);

  // Move focus into the dialog on open, and restore it on close. Prefer an
  // explicit target (e.g. when one dialog hands off to another), then the
  // supplied trigger ref, then the captured trigger if still connected, then
  // the main landmark as a safe fallback.
  useEffect(() => {
    if (open) {
      if (!wasOpenRef.current) {
        wasOpenRef.current = true;
        lastFocusedRef.current = document.activeElement;
      }
      overlayMouseDownRef.current = false;
      const target = initialFocusRefRef.current?.current ?? panelRef.current;
      if (target) {
        target.focus();
        return;
      }
      const id = window.setTimeout(() => {
        (initialFocusRefRef.current?.current ?? panelRef.current)?.focus();
      }, 0);
      return () => window.clearTimeout(id);
    }

    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;
    const explicit = explicitReturnFocusRef.current;
    const triggerRef = returnFocusRefRef.current?.current ?? null;
    const previous = lastFocusedRef.current;
    lastFocusedRef.current = null;
    const previousElement =
      previous instanceof HTMLElement &&
      previous !== document.body &&
      previous !== document.documentElement
        ? previous
        : null;
    const candidates = [
      explicit,
      triggerRef,
      previousElement,
      document.getElementById('main-content'),
    ];
    const toRestore = candidates.find(
      (candidate): candidate is HTMLElement =>
        candidate instanceof HTMLElement && candidate.isConnected,
    );
    if (toRestore) {
      toRestore.focus();
    }
  }, [open]);

  // Track open dialogs so only the topmost one handles Escape and Tab.
  useEffect(() => {
    if (!open) return;
    const entry: DialogStackEntry = {
      id: dialogIdRef.current,
      getPanel: () => panelRef.current,
    };
    dialogStack.push(entry);
    return () => {
      const index = dialogStack.indexOf(entry);
      if (index !== -1) dialogStack.splice(index, 1);
    };
  }, [open]);

  // Handle keys at the document level so Escape and focus containment still
  // work even if focus is outside the panel (e.g. after an async focus loss).
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (getTopmostDialog()?.id !== dialogIdRef.current) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;

      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusables.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement;
      const activeIndex =
        active instanceof HTMLElement ? focusables.indexOf(active) : -1;

      if (!panel.contains(active) || activeIndex === -1) {
        // Includes the non-tabbable dialog panel itself: Shift+Tab wraps to
        // the last focusable and Tab moves to the first, never to background.
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && activeIndex === 0) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeIndex === focusables.length - 1) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  // Recover focus if the browser drops it to <body> while the dialog is still
  // open. This happens when the focused submit button becomes disabled during
  // an async submit; keeping focus in the panel preserves dialog context even
  // when the request fails and the control re-enables.
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel || getTopmostDialog()?.id !== dialogIdRef.current) return;
    const active = document.activeElement;
    const activeIsDisabledControl =
      active instanceof HTMLElement &&
      active !== panel &&
      panel.contains(active) &&
      active.matches(':disabled');
    if (
      active === null ||
      active === document.body ||
      active === document.documentElement ||
      activeIsDisabledControl
    ) {
      panel.focus();
    }
  });

  const overlayHandlers: UseDialogResult['overlayHandlers'] = {
    onMouseDown: (event) => {
      overlayMouseDownRef.current = event.target === event.currentTarget;
    },
    onClick: (event) => {
      const startedOnOverlay = overlayMouseDownRef.current;
      overlayMouseDownRef.current = false;
      if (event.target === event.currentTarget && startedOnOverlay) {
        onCloseRef.current();
      }
    },
  };

  return { panelRef, overlayHandlers };
}

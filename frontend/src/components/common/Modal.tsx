import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { inertBackground, MODAL_BACKGROUND_SELECTORS } from '@/lib/backgroundInert';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  /** Accessible name — rendered as the modal's heading and aria-labelledby target. */
  title: string;
  /** Optional supplementary description wired to aria-describedby. */
  description?: string;
  children: ReactNode;
  panelStyle?: React.CSSProperties;
  /** Optional element to focus when this dialog closes (overrides the trigger captured on open). */
  returnFocusTo?: HTMLElement | null;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Must match the .modal transition-duration in index.css. */
const EXIT_MS = 280;

interface OpenModalEntry {
  id: symbol;
  getPanel: () => HTMLDivElement | null;
}

const openModalStack: OpenModalEntry[] = [];

/** Return the visually topmost open modal (last in document order). */
function getTopmostModal(): OpenModalEntry | null {
  const connected = openModalStack.filter((entry) => {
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

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  panelStyle,
  returnFocusTo,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const lastFocusedRef = useRef<Element | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const overlayMouseDownRef = useRef(false);
  const wasOpenRef = useRef(false);
  const modalIdRef = useRef<symbol>(Symbol('modal'));
  const onCloseRef = useRef(onClose);
  returnFocusRef.current = returnFocusTo ?? null;
  onCloseRef.current = onClose;

  // Lock background scrolling and make the app behind the dialog inert while it
  // is open. Each open dialog holds its own registration so chained dialogs
  // keep the background inert until the last one closes.
  useEffect(() => {
    if (!open) return;
    lockBodyScroll();
    const releaseInert = inertBackground(MODAL_BACKGROUND_SELECTORS);
    return () => {
      releaseInert();
      unlockBodyScroll();
    };
  }, [open]);
  const exitTimerRef = useRef<number | null>(null);
  const [mounted, setMounted] = useState(open);
  const [leaving, setLeaving] = useState(false);
  const titleId = useId();
  const descId = useId();

  // Mount/unmount with a CSS exit animation: keep the DOM around for EXIT_MS
  // after `open` flips to false so the transition can play.
  useEffect(() => {
    if (open) {
      if (exitTimerRef.current) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      lastFocusedRef.current = document.activeElement;
      setMounted(true);
      setLeaving(false);
      const id = window.setTimeout(() => panelRef.current?.focus(), 0);
      return () => window.clearTimeout(id);
    }
    setLeaving(true);
    exitTimerRef.current = window.setTimeout(() => {
      setMounted(false);
      setLeaving(false);
      exitTimerRef.current = null;
    }, EXIT_MS);
    return () => {
      if (exitTimerRef.current) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [open]);

  // Restore focus to the trigger as soon as the dialog starts closing.
  // Prefer an explicit parent-supplied target (e.g. when one dialog hands off
  // to another), then the captured trigger if it is still connected, then the
  // main landmark as a safe fallback.
  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      return;
    }
    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;
    const explicit = returnFocusRef.current;
    const previous = lastFocusedRef.current;
    lastFocusedRef.current = null;
    const previousElement =
      previous instanceof HTMLElement &&
      previous !== document.body &&
      previous !== document.documentElement
        ? previous
        : null;
    const candidates = [explicit, previousElement, document.getElementById('main-content')];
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
    const entry: OpenModalEntry = {
      id: modalIdRef.current,
      getPanel: () => panelRef.current,
    };
    openModalStack.push(entry);
    return () => {
      const index = openModalStack.indexOf(entry);
      if (index !== -1) openModalStack.splice(index, 1);
    };
  }, [open]);

  // Handle keys at the document level so Escape and focus containment still
  // work even if focus is outside the panel (e.g. after an async focus loss).
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (getTopmostModal()?.id !== modalIdRef.current) return;

      if (event.key === 'Escape') {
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
    if (!panel || getTopmostModal()?.id !== modalIdRef.current) return;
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

  if (!mounted) return null;

  // Portal to <body> so the fixed overlay is positioned against the viewport.
  // Route containers use CSS entrance animations that retain a transform, which
  // would otherwise become the containing block for position: fixed children.
  return createPortal(
    <div
      className={`modal-overlay${leaving ? ' modal-overlay-leaving' : ''}`}
      onMouseDown={(e) => {
        overlayMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const startedOnOverlay = overlayMouseDownRef.current;
        overlayMouseDownRef.current = false;
        if (e.target === e.currentTarget && startedOnOverlay) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        className={`modal${leaving ? ' modal-leaving' : ''}`}
        style={panelStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id={titleId} className="modal-title">
            {title}
          </h2>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        {description && (
          <p id={descId} className="sr-only">
            {description}
          </p>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

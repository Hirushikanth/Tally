import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';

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
  returnFocusRef.current = returnFocusTo ?? null;

  // Lock background scrolling while the dialog is open.
  useEffect(() => {
    if (!open) return;
    lockBodyScroll();
    return unlockBodyScroll;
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

  const trapFocus = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'Tab') return;
    const panel = panelRef.current;
    if (!panel) return;

    const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    if (focusables.length === 0) return;
    const first = focusables[0]!;
    const last = focusables[focusables.length - 1]!;

    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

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
        onKeyDown={trapFocus}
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

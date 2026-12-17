import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MODAL_BACKGROUND_SELECTORS } from '@/lib/backgroundInert';
import { CloseIcon } from '@/components/common/icons';
import { useDialog } from '@/hooks/useDialog';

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

/** Must match the .modal transition-duration in index.css. */
const EXIT_MS = 280;

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  panelStyle,
  returnFocusTo,
}: ModalProps) {
  const { panelRef, overlayHandlers } = useDialog({
    open,
    onClose,
    inertSelectors: MODAL_BACKGROUND_SELECTORS,
    returnFocusTo,
  });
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
      setMounted(true);
      setLeaving(false);
      return;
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

  if (!mounted) return null;

  // Portal to <body> so the fixed overlay is positioned against the viewport.
  // Route containers use CSS entrance animations that retain a transform, which
  // would otherwise become the containing block for position: fixed children.
  return createPortal(
    <div
      className={`modal-overlay${leaving ? ' modal-overlay-leaving' : ''}`}
      {...overlayHandlers}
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
            <CloseIcon size={16} />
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

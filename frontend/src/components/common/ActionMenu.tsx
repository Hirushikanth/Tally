import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import './ActionMenu.css';

export interface ActionMenuItem {
  id: string;
  label: ReactNode;
  onSelect: () => void;
  /** Danger items are rendered after a divider in the danger tone. */
  variant?: 'default' | 'danger';
  disabled?: boolean;
}

export interface ActionMenuProps {
  items: readonly ActionMenuItem[];
  /** Accessible trigger label; also names the menu. */
  label?: string;
  /** Optional trigger ref for callers that need to restore focus elsewhere. */
  triggerRef?: RefObject<HTMLButtonElement | null>;
  className?: string;
}

/**
 * Accessible "More actions" menu button following the WAI-ARIA menu button
 * pattern: aria-haspopup/expanded, role=menu/menuitem, roving focus with
 * arrow/Home/End keys, Escape and Tab close with focus restored to the
 * trigger, and click-outside dismissal.
 */
export function ActionMenu({
  items,
  label = 'More actions',
  triggerRef,
  className = '',
}: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? internalTriggerRef;
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const focusOnOpenRef = useRef<'first' | 'last'>('first');
  const menuId = useId();
  const triggerId = useId();

  // Secondary actions stay in call order; danger actions are grouped at the
  // bottom of the menu behind a divider.
  const orderedItems = useMemo(() => {
    const secondary = items.filter((item) => item.variant !== 'danger');
    const danger = items.filter((item) => item.variant === 'danger');
    return { secondary, danger, all: [...secondary, ...danger] };
  }, [items]);

  const enabledIndexes = orderedItems.all
    .map((item, index) => (item.disabled ? -1 : index))
    .filter((index) => index >= 0);

  // Close if permission changes remove every item while the menu is open.
  useEffect(() => {
    if (open && orderedItems.all.length === 0) setOpen(false);
  }, [open, orderedItems.all.length]);

  // Move focus into the menu after it mounts.
  useEffect(() => {
    if (!open) return;
    const targetIndex =
      focusOnOpenRef.current === 'last'
        ? enabledIndexes[enabledIndexes.length - 1]
        : enabledIndexes[0];
    if (targetIndex === undefined) {
      menuRef.current?.focus();
      return;
    }
    const target = itemRefs.current[targetIndex];
    if (target) {
      target.focus();
      setActiveIndex(targetIndex);
    }
    // Only run when the menu transitions to open; refs hold the fresh list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Click outside the trigger/menu closes the popover.
  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target)) return;
      if (trigger.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open, trigger]);

  const openMenu = (initialFocus: 'first' | 'last' = 'first') => {
    focusOnOpenRef.current = initialFocus;
    setOpen(true);
  };

  const focusItem = (index: number | undefined) => {
    if (index === undefined) return;
    const target = itemRefs.current[index];
    if (target) {
      target.focus();
      setActiveIndex(index);
    }
  };

  const handleTriggerClick = () => {
    if (open) {
      setOpen(false);
      return;
    }
    openMenu('first');
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openMenu('first');
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      openMenu('last');
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    }
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (enabledIndexes.length === 0) return;

    const currentPosition = enabledIndexes.indexOf(activeIndex);
    const moveToPosition = (position: number) => {
      event.preventDefault();
      focusItem(enabledIndexes[position]);
    };

    switch (event.key) {
      case 'ArrowDown':
        moveToPosition(
          currentPosition === -1 ? 0 : (currentPosition + 1) % enabledIndexes.length,
        );
        break;
      case 'ArrowUp':
        moveToPosition(
          currentPosition === -1
            ? enabledIndexes.length - 1
            : (currentPosition - 1 + enabledIndexes.length) % enabledIndexes.length,
        );
        break;
      case 'Home':
        moveToPosition(0);
        break;
      case 'End':
        moveToPosition(enabledIndexes.length - 1);
        break;
      default:
        break;
    }
  };

  const handleItemSelect = (item: ActionMenuItem) => {
    if (item.disabled) return;
    // Close first and hand focus back to the trigger before the consumer opens
    // a modal, so the dialog captures the trigger and restores focus to it.
    setOpen(false);
    trigger.current?.focus();
    item.onSelect();
  };

  if (items.length === 0) return null;

  return (
    <div className={`action-menu ${className}`.trim()}>
      <button
        ref={trigger}
        id={triggerId}
        type="button"
        className="btn action-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
      >
        <span>{label}</span>
        <svg
          className="action-menu-chevron"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          className="action-menu-list"
          role="menu"
          aria-labelledby={triggerId}
          tabIndex={-1}
          onKeyDown={handleMenuKeyDown}
        >
          {orderedItems.all.map((item, index) => {
            const isDanger = item.variant === 'danger';
            const showDivider =
              isDanger &&
              index === orderedItems.secondary.length &&
              orderedItems.secondary.length > 0;
            return (
              <Fragment key={item.id}>
                {showDivider && (
                  <div role="separator" className="action-menu-divider" />
                )}
                <button
                  ref={(node) => {
                    itemRefs.current[index] = node;
                  }}
                  type="button"
                  role="menuitem"
                  className={`action-menu-item${
                    isDanger ? ' action-menu-item--danger' : ''
                  }`}
                  tabIndex={index === activeIndex ? 0 : -1}
                  disabled={item.disabled}
                  aria-disabled={item.disabled ? true : undefined}
                  onFocus={() => setActiveIndex(index)}
                  onClick={() => handleItemSelect(item)}
                >
                  {item.label}
                </button>
              </Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}

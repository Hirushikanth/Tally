import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Modal } from '@/components/common/Modal';

function ModalHarness({ initialOpen = false }: { initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open modal
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Test dialog">
        <button type="button">First action</button>
        <button type="button">Last action</button>
      </Modal>
    </div>
  );
}

describe('Modal', () => {
  it('renders nothing when closed and does not steal focus', () => {
    const button = document.createElement('button');
    document.body.appendChild(button);
    button.focus();
    render(<Modal open={false} onClose={vi.fn()} title="T">content</Modal>);
    expect(screen.queryByText('content')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(button);
    button.remove();
  });

  it('renders content when open', () => {
    render(<Modal open onClose={vi.fn()} title="T">content</Modal>);
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('portals the dialog to document.body outside transformed ancestors', () => {
    const { container } = render(
      <div style={{ transform: 'translateY(0)' }}>
        <Modal open onClose={vi.fn()} title="T">
          content
        </Modal>
      </div>,
    );
    const dialog = screen.getByRole('dialog');
    expect(container.contains(dialog)).toBe(false);
    expect(dialog.parentElement?.parentElement).toBe(document.body);
  });

  it('exposes dialog semantics and a labelled heading', () => {
    render(<Modal open onClose={vi.fn()} title="Test dialog">content</Modal>);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const heading = screen.getByRole('heading', { name: 'Test dialog' });
    expect(dialog).toHaveAttribute('aria-labelledby', heading.id);
  });

  it('closes when the overlay is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Modal open onClose={onClose} title="T">content</Modal>);
    await user.click(screen.getByRole('dialog').parentElement!);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('does not close when content itself is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Modal open onClose={onClose} title="T">content</Modal>);
    await user.click(screen.getByText('content'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not close when a drag starts inside content and releases on the overlay', () => {
    const onClose = vi.fn();
    render(<Modal open onClose={onClose} title="T">content</Modal>);
    const overlay = screen.getByRole('dialog').parentElement!;
    fireEvent.mouseDown(screen.getByText('content'));
    fireEvent.click(overlay);
    expect(onClose).not.toHaveBeenCalled();

    // A normal overlay press still closes.
    fireEvent.mouseDown(overlay);
    fireEvent.click(overlay);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('locks body scroll while open and restores it on close', async () => {
    const user = userEvent.setup();
    document.body.style.overflow = 'auto';
    render(<ModalHarness />);
    await user.click(screen.getByRole('button', { name: 'Open modal' }));
    expect(document.body.style.overflow).toBe('hidden');
    await user.keyboard('{Escape}');
    expect(document.body.style.overflow).toBe('auto');
    document.body.style.overflow = '';
  });

  it('closes on Escape', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    await user.click(screen.getByRole('button', { name: 'Open modal' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });

  it('moves focus into the dialog when it opens', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    await user.click(screen.getByRole('button', { name: 'Open modal' }));
    expect(screen.getByRole('dialog')).toHaveFocus();
  });

  it('restores focus to the trigger when it closes', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    const trigger = screen.getByRole('button', { name: 'Open modal' });
    await user.click(trigger);
    expect(screen.getByRole('dialog')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(trigger).toHaveFocus();
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });

  it('wraps Shift+Tab from the dialog panel to the last control immediately after opening', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    const trigger = screen.getByRole('button', { name: 'Open modal' });
    trigger.focus();
    await user.keyboard('{Enter}');

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveFocus();

    // Shift+Tab from the non-tabbable panel must stay inside the dialog.
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Last action' })).toHaveFocus();
    expect(trigger).not.toHaveFocus();

    // Tab then wraps forward from the last control instead of escaping.
    await user.tab();
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(trigger).toHaveFocus();
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });

  it('returns focus to the dialog when a focused control is disabled and focus drops to body', async () => {
    const user = userEvent.setup();
    function PendingHarness() {
      const [open, setOpen] = useState(false);
      const [pending, setPending] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open modal
          </button>
          <Modal open={open} onClose={() => setOpen(false)} title="Async dialog">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setPending(true);
                (document.activeElement as HTMLElement | null)?.blur();
              }}
            >
              Submit action
            </button>
          </Modal>
        </div>
      );
    }
    render(<PendingHarness />);
    const trigger = screen.getByRole('button', { name: 'Open modal' });
    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'Submit action' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Submit action' })).toBeDisabled();

    await user.keyboard('{Escape}');
    expect(trigger).toHaveFocus();
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });

  it('closes on Escape even when focus has moved outside the dialog', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    const trigger = screen.getByRole('button', { name: 'Open modal' });
    await user.click(trigger);
    expect(screen.getByRole('dialog')).toHaveFocus();

    const background = document.createElement('button');
    background.type = 'button';
    background.textContent = 'Background control';
    document.body.appendChild(background);
    background.focus();
    expect(background).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(trigger).toHaveFocus();
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    background.remove();
  });

  it('only closes the topmost dialog on Escape when chained dialogs are open', async () => {
    const user = userEvent.setup();
    const onFirstClose = vi.fn();
    const onSecondClose = vi.fn();
    render(
      <>
        <Modal open onClose={onFirstClose} title="First dialog">
          <button type="button">First action</button>
        </Modal>
        <Modal open onClose={onSecondClose} title="Second dialog">
          <button type="button">Second action</button>
        </Modal>
      </>,
    );

    await user.keyboard('{Escape}');
    expect(onSecondClose).toHaveBeenCalledOnce();
    expect(onFirstClose).not.toHaveBeenCalled();
  });

  it('cycles focus within the dialog on Tab, wrapping at both ends', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    await user.click(screen.getByRole('button', { name: 'Open modal' }));

    const close = screen.getByRole('button', { name: 'Close' });
    const first = screen.getByRole('button', { name: 'First action' });
    const last = screen.getByRole('button', { name: 'Last action' });

    // Dialog → close → first action → last action → wraps back to close
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab();
    expect(first).toHaveFocus();
    await user.tab();
    expect(last).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();

    // Shift+Tab from close → wraps to the last action
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
  });

  it('restores focus to an explicit return target and falls back to main when the trigger is detached', async () => {
    const user = userEvent.setup();
    function ChainedHarness() {
      const [open, setOpen] = useState(false);
      const [showTrigger, setShowTrigger] = useState(false);
      return (
        <div>
          <main id="main-content" tabIndex={-1}>
            <p>Main content</p>
          </main>
          {showTrigger && <button type="button">Ephemeral trigger</button>}
          {!showTrigger && (
            <button type="button" onClick={() => setShowTrigger(true)}>
              Add trigger
            </button>
          )}
          <button type="button" onClick={() => setOpen(true)}>
            Open chained dialog
          </button>
          <button type="button" className="explicit-target">
            Explicit target
          </button>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            title="Chained dialog"
            returnFocusTo={document.querySelector<HTMLElement>('.explicit-target')}
          >
            content
          </Modal>
        </div>
      );
    }
    const first = render(<ChainedHarness />);
    await user.click(screen.getByRole('button', { name: 'Open chained dialog' }));
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Explicit target' }),
      ).toHaveFocus(),
    );
    first.unmount();

    // A detached captured trigger falls back to the main landmark.
    function DetachedHarness() {
      const [open, setOpen] = useState(false);
      const [showTrigger, setShowTrigger] = useState(true);
      return (
        <div>
          <main id="main-content" tabIndex={-1}>
            <p>Main content</p>
          </main>
          {showTrigger && (
            <button
              type="button"
              onClick={() => {
                setShowTrigger(false);
                setOpen(true);
              }}
            >
              Remove me
            </button>
          )}
          <Modal open={open} onClose={() => setOpen(false)} title="Detached">
            content
          </Modal>
        </div>
      );
    }
    const { unmount } = render(<DetachedHarness />);
    await user.click(screen.getByRole('button', { name: 'Remove me' }));
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(document.getElementById('main-content')).toHaveFocus(),
    );
    unmount();
  });

  it('renders a description wired to aria-describedby when provided', () => {
    render(
      <Modal open onClose={vi.fn()} title="T" description="This dialog does a thing">
        content
      </Modal>,
    );
    const dialog = screen.getByRole('dialog');
    const desc = document.getElementById(dialog.getAttribute('aria-describedby')!);
    expect(desc?.textContent).toBe('This dialog does a thing');
  });
});

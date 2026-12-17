import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastContainer } from '@/components/layout/ToastContainer';
import { TOAST_DURATION_MS, useUIStore } from '@/store/ui.store';

type ToastType = 'success' | 'error' | 'info' | 'slow';

function renderWithToasts(toasts: Array<{ id: string; message: string; type: ToastType }>) {
  useUIStore.setState({ toasts });
  return render(<ToastContainer />);
}

afterEach(() => {
  for (const toast of useUIStore.getState().toasts) {
    useUIStore.getState().removeToast(toast.id);
  }
  vi.useRealTimers();
});

describe('ToastContainer', () => {
  it('renders nothing when there are no toasts', () => {
    renderWithToasts([]);
    expect(document.querySelector('.toast-container')).toBeEmptyDOMElement();
  });

  it('renders the cold-start notice as a non-modal status with a dismiss control', async () => {
    const user = userEvent.setup();
    const message =
      "Tally's free server may be waking up — this can take up to a minute. Hang tight or try again shortly.";
    useUIStore.setState({ toasts: [] });
    useUIStore.getState().addToast({ message, type: 'slow' });
    render(<ToastContainer />);

    const status = screen.getByText(message).closest('.toast');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveClass('slow');
    expect(document.querySelector('.modal-overlay')).toBeNull();

    await user.click(
      screen.getByRole('button', { name: `Dismiss notification: ${message}` }),
    );

    expect(useUIStore.getState().toasts).toEqual([]);
    expect(screen.queryByText(message)).not.toBeInTheDocument();
  });

  it('announces success/info politely and errors as alerts', () => {
    renderWithToasts([
      { id: '1', message: 'Trip created', type: 'success' },
      { id: '2', message: 'Something broke', type: 'error' },
    ]);
    expect(document.querySelector('.toast-container')).not.toHaveAttribute('role');
    expect(screen.getByText('Trip created').closest('.toast')).toHaveAttribute(
      'role',
      'status',
    );
    expect(screen.getByText('Something broke').closest('.toast')).toHaveAttribute(
      'role',
      'alert',
    );
  });

  it('applies the toast type class', () => {
    renderWithToasts([{ id: '1', message: 'Broke', type: 'error' }]);
    const toast = screen.getByText('Broke').closest('.toast');
    expect(toast?.className).toContain('toast');
    expect(toast?.className).toContain('error');
  });

  it('removes a toast when its body is clicked', async () => {
    const user = userEvent.setup();
    renderWithToasts([{ id: '1', message: 'Dismiss me', type: 'info' }]);
    await user.click(screen.getByText('Dismiss me'));
    expect(useUIStore.getState().toasts).toEqual([]);
    expect(screen.queryByText('Dismiss me')).not.toBeInTheDocument();
  });

  it('offers an explicit dismiss button with an accessible name', async () => {
    const user = userEvent.setup();
    renderWithToasts([{ id: '1', message: 'Dismiss me', type: 'info' }]);
    await user.click(
      screen.getByRole('button', { name: 'Dismiss notification: Dismiss me' }),
    );
    expect(useUIStore.getState().toasts).toEqual([]);
  });

  it('pauses the auto-dismiss timer while hovered and resumes on leave', () => {
    vi.useFakeTimers();
    render(<ToastContainer />);
    act(() => {
      useUIStore.getState().addToast({ message: 'Error text', type: 'error' });
    });
    const toast = screen.getByText('Error text').closest('.toast')!;

    fireEvent.mouseEnter(toast);
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS.error + 1000));
    expect(screen.getByText('Error text')).toBeInTheDocument();

    fireEvent.mouseLeave(toast);
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS.error - 1));
    expect(screen.getByText('Error text')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('Error text')).not.toBeInTheDocument();
  });

  it('pauses the auto-dismiss timer while the dismiss button has focus', () => {
    vi.useFakeTimers();
    render(<ToastContainer />);
    act(() => {
      useUIStore.getState().addToast({ message: 'Read me', type: 'error' });
    });
    const dismiss = screen.getByRole('button', {
      name: 'Dismiss notification: Read me',
    });

    fireEvent.focus(dismiss);
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS.error + 1000));
    expect(screen.getByText('Read me')).toBeInTheDocument();

    fireEvent.blur(dismiss);
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS.error));
    expect(screen.queryByText('Read me')).not.toBeInTheDocument();
  });
});

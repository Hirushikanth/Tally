import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AuthLayout } from '@/pages/auth/AuthLayout';
import { useUIStore } from '@/store/ui.store';

const SLOW_MESSAGE =
  "Tally's free server may be waking up — this can take up to a minute. Hang tight or try again shortly.";

afterEach(() => {
  for (const toast of useUIStore.getState().toasts) {
    useUIStore.getState().removeToast(toast.id);
  }
});

describe('AuthLayout', () => {
  it('renders a slow-request toast from the ui store on auth pages', () => {
    useUIStore.setState({
      toasts: [{ id: 't1', type: 'slow', message: SLOW_MESSAGE }],
    });

    render(
      <AuthLayout>
        <p>Sign in</p>
      </AuthLayout>,
    );

    expect(screen.getByText('Sign in')).toBeInTheDocument();
    const status = screen.getByText(SLOW_MESSAGE).closest('.toast');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveClass('slow');
    expect(document.querySelectorAll('.toast-container')).toHaveLength(1);
  });

  it('renders no toast when the ui store has none', () => {
    useUIStore.setState({ toasts: [] });

    render(
      <AuthLayout>
        <p>Sign in</p>
      </AuthLayout>,
    );

    expect(document.querySelector('.toast-container')).toBeEmptyDOMElement();
  });
});

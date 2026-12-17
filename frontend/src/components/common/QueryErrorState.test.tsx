import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryErrorState } from '@/components/common/QueryErrorState';

describe('QueryErrorState', () => {
  it('renders an alert with the default message and a retry action', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<QueryErrorState onRetry={onRetry} />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong');
    expect(alert).toHaveTextContent(
      'We could not load this data. Check your connection and try again.',
    );
    expect(alert).not.toHaveAttribute('style');
    expect(alert.querySelector('.state-message-icon svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('shows a custom message and omits retry when no handler is given', () => {
    render(<QueryErrorState message="We could not load this trip." />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'We could not load this trip.',
    );
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });
});

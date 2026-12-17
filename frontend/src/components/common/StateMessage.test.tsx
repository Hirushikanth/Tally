import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StateMessage } from '@/components/common/StateMessage';
import { MapIcon } from '@/components/common/icons';

describe('StateMessage', () => {
  it('renders a decorative icon badge, title, description, and action', () => {
    const { container } = render(
      <StateMessage
        icon={<MapIcon size={24} />}
        title="No trips yet"
        description="Create your first trip."
        action={<button type="button">Create trip</button>}
      />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveClass('empty-state', 'state-message');
    expect(screen.getByText('No trips yet')).toBeInTheDocument();
    expect(screen.getByText('Create your first trip.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create trip' })).toBeInTheDocument();

    const iconBadge = root.querySelector('.state-message-icon');
    expect(iconBadge).toHaveAttribute('aria-hidden', 'true');
    const svg = iconBadge?.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
  });

  it('supports an error alert, start alignment, and a labelled section heading', () => {
    const { rerender } = render(
      <StateMessage
        tone="error"
        role="alert"
        title="Something went wrong"
        description="Try again."
      />,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveClass('state-message--error');
    expect(alert).not.toHaveAttribute('style');

    rerender(
      <StateMessage
        as="section"
        align="start"
        className="glass settle-empty"
        title="Everyone is square"
        titleAs="h2"
        titleId="settle-empty-title"
        description="Nothing needs settling."
      />,
    );

    const section = screen.getByRole('region', { name: 'Everyone is square' });
    expect(section).toHaveClass('state-message--start', 'glass', 'settle-empty');
    expect(screen.getByRole('heading', { level: 2, name: 'Everyone is square' })).toHaveAttribute(
      'id',
      'settle-empty-title',
    );
  });

  it('omits optional regions when they are not provided', () => {
    const { container } = render(<StateMessage title="Nothing yet" />);
    expect(screen.getByText('Nothing yet')).toBeInTheDocument();
    expect(container.querySelector('.state-message-icon')).toBeNull();
    expect(container.querySelector('.state-message-desc')).toBeNull();
    expect(container.querySelector('.state-message-action')).toBeNull();
  });
});

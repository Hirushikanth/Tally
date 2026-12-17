import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LoadingState, Skeleton } from '@/components/common/Skeleton';

describe('Skeleton', () => {
  it('renders decorative shapes hidden from assistive technology', () => {
    const { container } = render(<Skeleton className="custom-shape" />);
    const shape = container.querySelector('.skeleton');
    expect(shape).toBeInTheDocument();
    expect(shape).toHaveClass('skeleton', 'custom-shape');
    expect(shape).toHaveAttribute('aria-hidden', 'true');
  });

  it('announces a loading status while keeping skeleton shapes hidden', () => {
    render(
      <LoadingState className="loading-region" label="Loading things…">
        <Skeleton className="first-shape" />
        <Skeleton className="second-shape" />
      </LoadingState>,
    );

    const status = screen.getByRole('status');
    expect(status).toHaveClass('loading-region');
    expect(screen.getByText('Loading things…')).toHaveClass('sr-only');

    const shapes = status.querySelectorAll('.skeleton');
    expect(shapes).toHaveLength(2);
    for (const shape of shapes) {
      expect(shape).toHaveAttribute('aria-hidden', 'true');
    }
  });
});

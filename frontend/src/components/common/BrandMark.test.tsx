import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { BrandMark } from '@/components/common/BrandMark';

describe('BrandMark', () => {
  it('renders a decorative mark using the owe/owed tokens', () => {
    const { container } = render(<BrandMark />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg?.querySelectorAll('rect')).toHaveLength(3);
    expect(svg?.querySelector('rect[fill="var(--owe)"]')).toBeInTheDocument();
    expect(svg?.querySelector('rect[fill="var(--owed)"]')).toBeInTheDocument();
  });
});

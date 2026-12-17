import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import {
  AlertTriangleIcon,
  BookOpenIcon,
  CheckCircleIcon,
  CheckIcon,
  CloseIcon,
  InfoIcon,
  LockIcon,
  MapIcon,
  MoonIcon,
  ReceiptIcon,
  SettingsIcon,
  SignOutIcon,
  SunIcon,
} from '@/components/common/icons';

const ICONS = {
  AlertTriangleIcon,
  BookOpenIcon,
  CheckCircleIcon,
  CheckIcon,
  CloseIcon,
  InfoIcon,
  LockIcon,
  MapIcon,
  MoonIcon,
  ReceiptIcon,
  SettingsIcon,
  SignOutIcon,
  SunIcon,
};

describe('icon set', () => {
  for (const [name, Icon] of Object.entries(ICONS)) {
    it(`${name} renders a decorative currentColor line SVG`, () => {
      const { container } = render(<Icon />);
      const svg = container.querySelector('svg');

      expect(svg).not.toBeNull();
      expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg).toHaveAttribute('focusable', 'false');
      expect(svg).toHaveAttribute('stroke', 'currentColor');
      expect(svg).toHaveAttribute('stroke-width', '1.8');
      expect(svg).toHaveAttribute('stroke-linecap', 'round');
      expect(svg).toHaveAttribute('stroke-linejoin', 'round');
      expect(svg).toHaveAttribute('fill', 'none');
      expect(svg).toHaveAttribute('width', '18');
      expect(svg).toHaveAttribute('height', '18');
    });
  }

  it('honours a custom size while keeping icons decorative', () => {
    render(<CheckIcon size={24} className="custom-icon" />);
    const svg = document.querySelector('svg');
    expect(svg).toHaveAttribute('width', '24');
    expect(svg).toHaveAttribute('height', '24');
    expect(svg).toHaveClass('custom-icon');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('lets callers override stroke details without losing accessibility', () => {
    render(
      <AlertTriangleIcon
        aria-hidden={false}
        focusable="true"
        strokeWidth={2}
      />,
    );
    const svg = document.querySelector('svg');
    expect(svg).toHaveAttribute('stroke-width', '2');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
  });

  it('renders no text content of its own', () => {
    const { container } = render(
      <div>
        {Object.entries(ICONS).map(([name, Icon]) => (
          <Icon key={name} />
        ))}
      </div>,
    );
    expect(container.textContent).toBe('');
  });
});

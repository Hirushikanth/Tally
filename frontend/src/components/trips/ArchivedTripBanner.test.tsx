import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ArchivedTripBanner } from '@/components/trips/ArchivedTripBanner';

describe('ArchivedTripBanner', () => {
  it('renders nothing for active trips', () => {
    const { container } = render(<ArchivedTripBanner status="ACTIVE" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('explains archived trips are read-only while reads stay viewable', () => {
    render(<ArchivedTripBanner status="ARCHIVED" />);

    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent('This trip is archived and read-only');
    expect(banner).toHaveTextContent(
      'You can still view expenses, balances, settle up, and the ledger.',
    );
  });
});

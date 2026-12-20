import { describe, expect, it, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TripsListPage } from '@/pages/trips/TripsListPage';
import { mockTrip } from '@/test/fixtures';
import { renderWithProviders } from '@/test/testUtils';

vi.mock('@/hooks/useTrips', () => ({
  useTrips: vi.fn(),
  useCreateTrip: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));

import { useTrips } from '@/hooks/useTrips';

const mockedUseTrips = vi.mocked(useTrips);

beforeEach(() => {
  mockedUseTrips.mockReset();
});

describe('TripsListPage', () => {
  it('renders trips from the query', () => {
    mockedUseTrips.mockReturnValue({
      data: [
        mockTrip({ id: 't1', name: 'Kandy → Ella', status: 'ACTIVE' }),
        mockTrip({
          id: 't2',
          name: 'Old Trip',
          status: 'ARCHIVED',
          description: null,
        }),
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderWithProviders(<TripsListPage />);

    expect(screen.getByRole('heading', { name: 'Your Trips' })).toBeInTheDocument();
    expect(screen.getByText('Kandy → Ella')).toBeInTheDocument();
    expect(screen.getByText('Old Trip')).toBeInTheDocument();
    expect(screen.getByText('Active trips')).toBeInTheDocument();
    // "Archived" appears as the section label and the archived card's badge.
    expect(screen.getAllByText('Archived').length).toBeGreaterThan(0);
    expect(screen.queryByText('No trips yet')).not.toBeInTheDocument();

    const activeLink = screen.getByRole('link', { name: /Kandy → Ella/ });
    expect(activeLink).toHaveAttribute('href', '/trips/t1');
    expect(activeLink).toHaveTextContent('Active');
    expect(activeLink).toHaveTextContent('LKR');
    expect(activeLink).toHaveTextContent('1 traveler');
    expect(activeLink).toHaveTextContent('0 activities');
  });

  it('renders compact trip payloads with the same visible counts', () => {
    mockedUseTrips.mockReturnValue({
      data: [
        {
          id: 't1',
          name: 'Compact Trip',
          description: 'Summary fields only',
          currency: 'LKR',
          status: 'ACTIVE',
          createdAt: '2026-07-01T00:00:00.000Z',
          createdById: 'u1',
          memberCount: 4,
          activityCount: 12,
        },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderWithProviders(<TripsListPage />);

    const link = screen.getByRole('link', { name: /Compact Trip/ });
    expect(link).toHaveTextContent('4 travelers');
    expect(link).toHaveTextContent('12 activities');
  });

  it('shows an accessible skeleton grid while trips load', () => {
    mockedUseTrips.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: vi.fn(),
    } as never);
    const { container } = renderWithProviders(<TripsListPage />);

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Loading trips…');
    const skeletons = container.querySelectorAll('.skeleton');
    expect(skeletons.length).toBeGreaterThan(0);
    for (const shape of skeletons) {
      expect(shape).toHaveAttribute('aria-hidden', 'true');
    }
    expect(container.querySelectorAll('.trip-card--skeleton')).toHaveLength(3);
  });

  it('shows the empty state when there are no trips', () => {
    mockedUseTrips.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    renderWithProviders(<TripsListPage />);
    expect(screen.getByText('No trips yet')).toBeInTheDocument();
  });

  it('shows the error state with a working retry instead of the empty state', async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockedUseTrips.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    } as never);
    renderWithProviders(<TripsListPage />);

    expect(
      screen.getByText(
        'We could not load your trips. Check your connection and try again.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('No trips yet')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledOnce();
  });
});

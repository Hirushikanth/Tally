import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { Sidebar } from '@/components/layout/Sidebar';
import { authApi } from '@/api/auth';
import { useAuthStore } from '@/store/auth.store';
import { THEME_STORAGE_KEY, applyTheme, useThemeStore } from '@/store/theme.store';
import { createTestQueryClient } from '@/test/testUtils';
import { mockAuthResponse, mockTrip } from '@/test/fixtures';

vi.mock('@/hooks/useTrips', () => ({
  useTrips: vi.fn(),
}));

vi.mock('@/api/auth', () => ({
  authApi: {
    logout: vi.fn(),
  },
}));

import { useTrips } from '@/hooks/useTrips';

const mockedUseTrips = vi.mocked(useTrips);
const mockedLogout = vi.mocked(authApi.logout);

const TRIPS = [
  mockTrip({ id: 't1', name: 'Kandy → Ella', currency: 'LKR' }),
  mockTrip({
    id: 't2',
    name: 'Galle weekend',
    currency: 'USD',
    _count: { businessEvents: 4 },
  }),
];

beforeEach(() => {
  mockedUseTrips.mockReset();
  mockedLogout.mockReset();
  mockedUseTrips.mockReturnValue({
    data: TRIPS,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
  mockedLogout.mockResolvedValue(undefined);
  useAuthStore.setState({
    user: mockAuthResponse.user,
    token: 'access-token',
    refreshToken: 'refresh-token',
    isAuthenticated: true,
  });
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  useThemeStore.setState({ theme: 'light' });
  applyTheme('light');
  document.body.style.overflow = '';
});

afterEach(() => {
  document.body.style.overflow = '';
});

function renderSidebar(path = '/trips/t1') {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/trips" element={<Sidebar />} />
          <Route path="/trips/:tripId/*" element={<Sidebar />} />
          <Route path="/settings" element={<Sidebar />} />
          <Route path="/login" element={<div>Login marker</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Sidebar navigation', () => {
  it('shows Trips always and trip sections in the required order', () => {
    renderSidebar('/trips/t1');

    const primary = screen.getByRole('navigation', { name: 'Primary' });
    const links = within(primary).getAllByRole('link');
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      'Trips',
      'Overview',
      'Expenses',
      'Balances',
      'Settle up',
      'Ledger',
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/trips',
      '/trips/t1',
      '/trips/t1/expenses',
      '/trips/t1/balances',
      '/trips/t1/settle',
      '/trips/t1/ledger',
    ]);
  });

  it('keeps distinct active states for settle and ledger', () => {
    const { unmount } = renderSidebar('/trips/t1/settle');
    let primary = screen.getByRole('navigation', { name: 'Primary' });
    expect(
      within(primary).getByRole('link', { name: 'Settle up' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(
      within(primary).getByRole('link', { name: 'Ledger' }),
    ).not.toHaveAttribute('aria-current');
    unmount();

    renderSidebar('/trips/t1/ledger');
    primary = screen.getByRole('navigation', { name: 'Primary' });
    expect(
      within(primary).getByRole('link', { name: 'Ledger' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(
      within(primary).getByRole('link', { name: 'Settle up' }),
    ).not.toHaveAttribute('aria-current');
    expect(
      within(primary).getByRole('link', { name: 'Trips' }),
    ).not.toHaveAttribute('aria-current');
  });

  it('only shows Trips outside a trip and disables trip-only bottom nav items', () => {
    renderSidebar('/trips');

    const primary = screen.getByRole('navigation', { name: 'Primary' });
    expect(within(primary).getAllByRole('link')).toHaveLength(1);
    expect(within(primary).getByRole('link', { name: 'Trips' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    const mobile = screen.getByRole('navigation', { name: 'Mobile navigation' });
    expect(within(mobile).getByRole('link', { name: 'Trips' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(mobile).queryByRole('link', { name: 'Overview' })).toBeNull();
    expect(within(mobile).getByText('Overview')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(within(mobile).getByText('Settle')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(within(mobile).getByRole('button', { name: 'More' })).toBeInTheDocument();
  });

  it('links the mobile bottom nav directly inside a trip', () => {
    renderSidebar('/trips/t1/expenses');
    const mobile = screen.getByRole('navigation', { name: 'Mobile navigation' });

    expect(within(mobile).getByRole('link', { name: 'Trips' })).toHaveAttribute(
      'href',
      '/trips',
    );
    expect(within(mobile).getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'href',
      '/trips/t1',
    );
    expect(
      within(mobile).getByRole('link', { name: 'Expenses' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(within(mobile).getByRole('link', { name: 'Settle' })).toHaveAttribute(
      'href',
      '/trips/t1/settle',
    );
  });

  it('opens the More sheet with focus management, scroll lock, Escape and backdrop close', async () => {
    const user = userEvent.setup();
    const { container } = renderSidebar('/trips/t1/expenses');

    const moreButton = screen.getByRole('button', { name: 'More' });
    await user.click(moreButton);

    const dialog = screen.getByRole('dialog', { name: 'More' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(moreButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');

    expect(
      within(dialog).getByRole('link', { name: 'Balances' }),
    ).toHaveAttribute('href', '/trips/t1/balances');
    expect(
      within(dialog).getByRole('link', { name: 'Ledger' }),
    ).toHaveAttribute('href', '/trips/t1/ledger');
    expect(
      within(dialog).getByRole('link', { name: 'Settings' }),
    ).toHaveAttribute('href', '/settings');

    // Focus wraps inside the dialog.
    await user.tab({ shift: true });
    expect(
      within(dialog).getByRole('button', { name: 'Sign out' }),
    ).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'More' })).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(moreButton).toHaveFocus();
    expect(moreButton).toHaveAttribute('aria-expanded', 'false');

    // Backdrop click also closes.
    await user.click(moreButton);
    expect(screen.getByRole('dialog', { name: 'More' })).toBeInTheDocument();
    const backdrop = container.querySelector('.more-backdrop') as HTMLElement;
    await user.click(backdrop);
    expect(screen.queryByRole('dialog', { name: 'More' })).toBeNull();
  });

  it('toggles the theme from the More sheet', async () => {
    const user = userEvent.setup();
    renderSidebar('/trips/t1');

    await user.click(screen.getByRole('button', { name: 'More' }));
    const dialog = screen.getByRole('dialog', { name: 'More' });
    await user.click(
      within(dialog).getByRole('button', {
        name: 'Switch to Night Teal (dark theme)',
      }),
    );

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(
      within(dialog).getByRole('button', {
        name: 'Switch to Paper & Copper (light theme)',
      }),
    ).toBeInTheDocument();
  });

  it('revokes the session on sign out', async () => {
    const user = userEvent.setup();
    renderSidebar('/trips/t1');

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(mockedLogout).toHaveBeenCalledWith('refresh-token'));
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(await screen.findByText('Login marker')).toBeInTheDocument();
  });
});

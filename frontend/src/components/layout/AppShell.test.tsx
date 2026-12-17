import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { useAuthStore } from '@/store/auth.store';
import { createTestQueryClient } from '@/test/testUtils';
import { mockAuthResponse } from '@/test/fixtures';

vi.mock('@/hooks/useTrips', () => ({
  useTrips: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
}));

function renderShell() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={['/trips']}>
        <Routes>
          <Route element={<AppShell />}>
            <Route
              path="/trips"
              element={
                <div>
                  <h1>Your Trips</h1>
                  <Link to="/settings">Open settings</Link>
                </div>
              }
            />
            <Route
              path="/settings"
              element={
                <div>
                  <h1>Settings</h1>
                </div>
              }
            />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  useAuthStore.setState({
    user: mockAuthResponse.user,
    token: 'access-token',
    refreshToken: 'refresh-token',
    isAuthenticated: true,
  });
});

describe('AppShell keyboard and route focus', () => {
  it('makes the skip-link target focusable and does not focus it on initial load', () => {
    renderShell();
    const skipLink = screen.getByRole('link', { name: 'Skip to content' });
    const main = document.getElementById('main-content');
    expect(skipLink).toHaveAttribute('href', '#main-content');
    expect(main).toHaveAttribute('tabindex', '-1');
    expect(document.activeElement).not.toBe(main);
    main?.focus();
    expect(main).toHaveFocus();
  });

  it('moves focus to the new page heading after a route change', async () => {
    const user = userEvent.setup();
    renderShell();
    const initialHeading = screen.getByRole('heading', { name: 'Your Trips' });
    expect(document.activeElement).not.toBe(initialHeading);

    await user.click(screen.getByRole('link', { name: 'Open settings' }));
    const nextHeading = await screen.findByRole('heading', { name: 'Settings' });
    await waitFor(() => expect(document.activeElement).toBe(nextHeading));
    expect(nextHeading).toHaveAttribute('tabindex', '-1');
  });

  it('falls back to focusing main when a page has no h1', async () => {
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/trips']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route
                path="/trips"
                element={<Link to="/settings">Open settings</Link>}
              />
              <Route path="/settings" element={<div>No heading here</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const link = screen.getByRole('link', { name: 'Open settings' });
    fireEvent.click(link);
    await screen.findByText('No heading here');
    await waitFor(() =>
      expect(document.activeElement).toBe(document.getElementById('main-content')),
    );
  });
});

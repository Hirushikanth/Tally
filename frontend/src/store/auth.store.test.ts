import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/store/auth.store';
import { queryClient } from '@/lib/queryClient';
import { queryKeys } from '@/lib/queryKeys';
import { mockAuthResponse } from '@/test/fixtures';

beforeEach(() => {
  useAuthStore.setState({
    user: null,
    token: null,
    refreshToken: null,
    isAuthenticated: false,
  });
  queryClient.clear();
  localStorage.clear();
});

describe('auth.store', () => {
  it('login stores user, tokens and auth flag', () => {
    useAuthStore.getState().login(mockAuthResponse);
    const s = useAuthStore.getState();
    expect(s.user).toEqual(mockAuthResponse.user);
    expect(s.token).toBe('access-token');
    expect(s.refreshToken).toBe('refresh-token');
    expect(s.isAuthenticated).toBe(true);
  });

  it('setAuth stores the same shape as login', () => {
    useAuthStore.getState().setAuth(mockAuthResponse);
    const s = useAuthStore.getState();
    expect(s.token).toBe('access-token');
    expect(s.refreshToken).toBe('refresh-token');
    expect(s.isAuthenticated).toBe(true);
  });

  it('logout clears auth state', () => {
    useAuthStore.getState().login(mockAuthResponse);
    useAuthStore.getState().logout();
    const s = useAuthStore.getState();
    expect(s.user).toBeNull();
    expect(s.token).toBeNull();
    expect(s.refreshToken).toBeNull();
    expect(s.isAuthenticated).toBe(false);
  });

  // C4-03: cached queries from one account must never be served to the next.
  it('logout clears the query cache so the next account sees no prior data', () => {
    useAuthStore.getState().login(mockAuthResponse);
    queryClient.setQueryData(queryKeys.trips.all, [
      { id: 'owner-trip', name: 'Owner trip', description: 'private' },
    ]);
    queryClient.setQueryData(queryKeys.trips.summary('owner-trip'), {
      totalSpent: 100000,
    });

    useAuthStore.getState().logout();

    expect(queryClient.getQueryData(queryKeys.trips.all)).toBeUndefined();
    expect(
      queryClient.getQueryData(queryKeys.trips.summary('owner-trip')),
    ).toBeUndefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it('login clears the query cache before the new account loads its own data', () => {
    queryClient.setQueryData(queryKeys.trips.all, [{ id: 'owner-trip' }]);
    useAuthStore.getState().login(mockAuthResponse);
    expect(queryClient.getQueryData(queryKeys.trips.all)).toBeUndefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  // C4-03 with the WP4 trip list/detail keys: switching accounts on the same
  // tab inside the longer stable-data TTL must never serve the prior user's
  // cached trips.
  it('sign-out then sign-in as another account never shows the prior user cached trips', () => {
    useAuthStore.getState().login(mockAuthResponse);
    queryClient.setQueryData(queryKeys.trips.list('compact'), [
      { id: 'alice-trip', name: 'Alice private trip' },
    ]);
    queryClient.setQueryData(queryKeys.trips.detail('alice-trip'), {
      id: 'alice-trip',
      name: 'Alice private trip',
    });
    queryClient.setQueryData(queryKeys.trips.list('full'), [
      { id: 'alice-trip', name: 'Alice private trip' },
    ]);

    useAuthStore.getState().logout();
    expect(
      queryClient.getQueryData(queryKeys.trips.list('compact')),
    ).toBeUndefined();
    expect(
      queryClient.getQueryData(queryKeys.trips.detail('alice-trip')),
    ).toBeUndefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);

    useAuthStore.getState().login({
      ...mockAuthResponse,
      accessToken: 'bob-access-token',
      refreshToken: 'bob-refresh-token',
      user: { id: 'u2', name: 'Bob', email: 'bob@example.com' },
    });
    expect(
      queryClient.getQueryData(queryKeys.trips.list('compact')),
    ).toBeUndefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(useAuthStore.getState().user?.email).toBe('bob@example.com');
  });

  it('setAuth (token refresh) keeps cached queries', () => {
    useAuthStore.getState().login(mockAuthResponse);
    queryClient.setQueryData(queryKeys.trips.all, [{ id: 'my-trip' }]);
    useAuthStore.getState().setAuth(mockAuthResponse);
    expect(queryClient.getQueryData(queryKeys.trips.all)).toEqual([
      { id: 'my-trip' },
    ]);
  });

  it('updateUser replaces the user', () => {
    useAuthStore.getState().login(mockAuthResponse);
    useAuthStore.getState().updateUser({
      id: 'u1',
      name: 'Alice B.',
      email: 'alice@example.com',
    });
    expect(useAuthStore.getState().user?.name).toBe('Alice B.');
  });

  it('persists auth state to localStorage', () => {
    useAuthStore.getState().login(mockAuthResponse);
    const raw = localStorage.getItem('tally-auth');
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as { state: { isAuthenticated: boolean; token: string } };
    expect(parsed.state.isAuthenticated).toBe(true);
    expect(parsed.state.token).toBe('access-token');
  });

  it('rehydrates auth state from localStorage on a fresh page load', async () => {
    useAuthStore.getState().login(mockAuthResponse);
    const raw = localStorage.getItem('tally-auth');
    expect(raw).toBeTruthy();

    // Simulate a page reload: fresh module → fresh store → rehydrates from storage.
    vi.resetModules();
    const { useAuthStore: freshStore } = await import('@/store/auth.store');
    await freshStore.persist.rehydrate();

    const s = freshStore.getState();
    expect(s.isAuthenticated).toBe(true);
    expect(s.token).toBe('access-token');
    expect(s.refreshToken).toBe('refresh-token');
    expect(s.user?.email).toBe('alice@example.com');
  });
});

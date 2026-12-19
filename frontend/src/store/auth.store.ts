import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthResponse } from '@/api/types';
import { queryClient } from '@/lib/queryClient';

interface AuthUser {
  id: string;
  name: string;
  email: string;
}

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  login: (response: AuthResponse) => void;
  setAuth: (response: AuthResponse) => void;
  logout: () => void;
  updateUser: (user: AuthUser) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,

      login: (response: AuthResponse) => {
        // Start every signed-in session with an empty cache so cached data
        // from any previous account can never render for the new account
        // (C4-03). setAuth is token refresh only and must keep the cache.
        queryClient.clear();
        set({
          user: response.user,
          token: response.accessToken,
          refreshToken: response.refreshToken,
          isAuthenticated: true,
        });
      },

      setAuth: (response: AuthResponse) => {
        set({
          user: response.user,
          token: response.accessToken,
          refreshToken: response.refreshToken,
          isAuthenticated: true,
        });
      },

      logout: () => {
        // Covers both the explicit sign-out button and forced 401 sign-out:
        // drop all cached queries from the departing account (C4-03).
        queryClient.clear();
        set({
          user: null,
          token: null,
          refreshToken: null,
          isAuthenticated: false,
        });
      },

      updateUser: (user: AuthUser) => {
        set({ user });
      },
    }),
    {
      name: 'tally-auth',
      // Only persist user and tokens — not callbacks
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        refreshToken: state.refreshToken,
        isAuthenticated: state.isAuthenticated,
      }),
    },
  ),
);

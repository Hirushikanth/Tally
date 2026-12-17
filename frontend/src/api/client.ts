import axios, { AxiosError } from 'axios';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { authApi } from './auth';

// Axios instance pointing at Vite dev proxy or direct backend
export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Public auth endpoints where a 401 is an expected form error, not an expired
// session: do not attempt refresh or redirect to /login.
const AUTH_EXEMPT_URLS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/verify-answers',
  '/auth/reset-password',
];

// ── Slow-request tracking (free-tier cold starts) ──
// Show a notice when a request is still pending after the threshold. The
// notice stays until every slow request settles, or the user dismisses it.
export const SLOW_REQUEST_THRESHOLD_MS = 8000;

const SLOW_REQUEST_MESSAGE =
  "Tally's free server may be waking up — this can take up to a minute. Hang tight or try again shortly.";

let slowRequestCount = 0;
let slowNoticeId = '';

function trackRequestStart(config: { __slow?: ReturnType<typeof setTimeout> | 0 }) {
  config.__slow = setTimeout(() => {
    config.__slow = 0;
    if (++slowRequestCount === 1) {
      slowNoticeId = useUIStore
        .getState()
        .addToast({ message: SLOW_REQUEST_MESSAGE, type: 'slow' });
    }
  }, SLOW_REQUEST_THRESHOLD_MS);
}

function trackRequestEnd(config?: { __slow?: ReturnType<typeof setTimeout> | 0 }) {
  const state = config?.__slow;
  if (state === undefined) return;
  config!.__slow = undefined;
  if (state) {
    clearTimeout(state);
  } else if (--slowRequestCount === 0 && slowNoticeId) {
    useUIStore.getState().removeToast(slowNoticeId);
    slowNoticeId = '';
  }
}

// ── Request interceptor: inject JWT from Zustand auth store ──
apiClient.interceptors.request.use(
  (config) => {
    trackRequestStart(config);
    const token = useAuthStore.getState().token;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// ── Response interceptor: single-flight refresh on 401 ──
// Concurrent 401s share one refresh call via a queued promise.
let refreshPromise: Promise<string | null> | null = null;

function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = useAuthStore.getState().refreshToken;
      if (!refreshToken) {
        return null;
      }
      try {
        // /auth/refresh is in AUTH_EXEMPT_URLS, so this can't loop
        const data = await authApi.refresh(refreshToken);
        useAuthStore.getState().setAuth(data);
        return data.accessToken;
      } catch {
        useAuthStore.getState().logout();
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

apiClient.interceptors.response.use(
  (response) => {
    trackRequestEnd(response.config);
    return response;
  },
  async (error: AxiosError) => {
    const { response, config } = error;
    trackRequestEnd(config);
    const url = config?.url ?? '';
    const isAuthExempt = AUTH_EXEMPT_URLS.some((u) => url.includes(u));

    if (
      response?.status === 401 &&
      !isAuthExempt &&
      config &&
      !config.__isRetry
    ) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        config.__isRetry = true;
        config.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(config);
      }
      useAuthStore.getState().logout();
      window.location.href = '/login';
    }
    return Promise.reject(error);
  },
);

declare module 'axios' {
  interface InternalAxiosRequestConfig {
    __isRetry?: boolean;
    __slow?: ReturnType<typeof setTimeout> | 0;
  }
}

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { apiClient, SLOW_REQUEST_THRESHOLD_MS } from '@/api/client';
import { authApi } from '@/api/auth';
import { queryClient } from '@/lib/queryClient';
import { queryKeys } from '@/lib/queryKeys';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { mockAuthResponse } from '@/test/fixtures';

const originalAdapter = apiClient.defaults.adapter;
const originalLocationDescriptor = Object.getOwnPropertyDescriptor(
  window,
  'location',
);

function makeResponse<T>(
  config: InternalAxiosRequestConfig,
  status: number,
  data: T,
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    headers: {},
    config,
  };
}

function rejectWith(
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown,
): Promise<never> {
  return Promise.reject(
    new AxiosError(
      `Request failed with status code ${status}`,
      AxiosError.ERR_BAD_REQUEST,
      config,
      null,
      makeResponse(config, status, data),
    ),
  );
}

function stubLocation(href = 'http://localhost/forgot-password') {
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: { href },
  });
}

beforeEach(() => {
  stubLocation();
  useAuthStore.setState({
    user: null,
    token: null,
    refreshToken: null,
    isAuthenticated: false,
  });
  useUIStore.setState({ toasts: [] });
  localStorage.clear();
});

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

afterAll(() => {
  if (originalLocationDescriptor) {
    Object.defineProperty(window, 'location', originalLocationDescriptor);
  }
});

describe('apiClient 401 interceptor', () => {
  describe.each([
    {
      endpoint: '/auth/forgot-password',
      call: () => authApi.forgotPassword({ email: 'alice@example.com' }),
    },
    {
      endpoint: '/auth/verify-answers',
      call: () =>
        authApi.verifyAnswers({
          email: 'alice@example.com',
          answers: [{ questionId: 'q1', answer: 'wrong' }],
        }),
    },
    {
      endpoint: '/auth/reset-password',
      call: () =>
        authApi.resetPassword({
          token: 'reset-token',
          password: 'newpassword123',
        }),
    },
  ])('$endpoint', ({ endpoint, call }) => {
    it('does not refresh or redirect to /login on 401', async () => {
      useAuthStore.getState().login(mockAuthResponse);
      const requestedUrls: string[] = [];
      apiClient.defaults.adapter = ((
        config: InternalAxiosRequestConfig,
      ): Promise<never> => {
        requestedUrls.push(config.url ?? '');
        return rejectWith(config, 401, {
          message: 'Invalid email or security answers',
        });
      }) as AxiosAdapter;
      const refreshSpy = vi.spyOn(authApi, 'refresh');

      await expect(call()).rejects.toMatchObject({
        response: {
          status: 401,
          data: { message: 'Invalid email or security answers' },
        },
      });

      expect(refreshSpy).not.toHaveBeenCalled();
      expect(requestedUrls).toEqual([endpoint]);
      expect(window.location.href).toBe(
        'http://localhost/forgot-password',
      );
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    });
  });

  it('still refreshes and retries protected endpoints on 401', async () => {
    useAuthStore.getState().login(mockAuthResponse);
    apiClient.defaults.adapter = ((config: InternalAxiosRequestConfig) => {
      if (config.url === '/auth/refresh') {
        return Promise.resolve(
          makeResponse(config, 200, {
            ...mockAuthResponse,
            accessToken: 'new-access-token',
            refreshToken: 'new-refresh-token',
          }),
        );
      }
      if (
        config.url === '/auth/security-questions' &&
        config.headers.Authorization !== 'Bearer new-access-token'
      ) {
        return rejectWith(config, 401, { message: 'Unauthorized' });
      }
      return Promise.resolve(
        makeResponse(config, 200, [
          { id: 'q1', question: 'What was the name of your first pet?' },
        ]),
      );
    }) as AxiosAdapter;

    await expect(authApi.getSecurityQuestions()).resolves.toEqual([
      { id: 'q1', question: 'What was the name of your first pet?' },
    ]);
    expect(useAuthStore.getState().token).toBe('new-access-token');
    expect(window.location.href).toBe(
      'http://localhost/forgot-password',
    );
  });

  it('forced 401 with failed refresh signs out and clears all cached trips', async () => {
    useAuthStore.getState().login(mockAuthResponse);
    queryClient.setQueryData(queryKeys.trips.list('compact'), [
      { id: 'owner-trip', name: 'Owner private trip' },
    ]);
    queryClient.setQueryData(queryKeys.trips.detail('owner-trip'), {
      id: 'owner-trip',
      name: 'Owner private trip',
    });
    expect(queryClient.getQueryCache().getAll().length).toBeGreaterThan(0);

    apiClient.defaults.adapter = ((config: InternalAxiosRequestConfig) =>
      rejectWith(config, 401, { message: 'Unauthorized' })) as AxiosAdapter;

    await expect(apiClient.get('/trips')).rejects.toBeDefined();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(window.location.href).toBe('/login');
  });
});

describe('apiClient slow-request notice', () => {
  function deferredAdapter() {
    let config!: InternalAxiosRequestConfig;
    let resolveAdapter!: (response: AxiosResponse) => void;
    let rejectAdapter!: (reason?: unknown) => void;
    apiClient.defaults.adapter = ((requestConfig: InternalAxiosRequestConfig) => {
      config = requestConfig;
      return new Promise<AxiosResponse>((resolve, reject) => {
        resolveAdapter = resolve;
        rejectAdapter = reject;
      });
    }) as AxiosAdapter;
    return {
      getConfig: () => config,
      resolve: (data: unknown = []) =>
        resolveAdapter(makeResponse(config, 200, data)),
      reject: (status = 500) =>
        rejectAdapter(
          new AxiosError(
            `Request failed with status code ${status}`,
            AxiosError.ERR_BAD_RESPONSE,
            config,
            null,
            makeResponse(config, status, {}),
          ),
        ),
    };
  }

  it('shows the notice only after the threshold and clears on completion', async () => {
    vi.useFakeTimers();
    const adapter = deferredAdapter();

    const pending = apiClient.get('/trips');
    await vi.advanceTimersByTimeAsync(0);
    expect(adapter.getConfig()).toBeDefined();

    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_THRESHOLD_MS - 1);
    expect(useUIStore.getState().toasts).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(useUIStore.getState().toasts).toHaveLength(1);
    expect(useUIStore.getState().toasts[0]).toMatchObject({ type: 'slow' });
    expect(useUIStore.getState().toasts[0]!.message).toMatch(
      /free server may be waking up/i,
    );

    adapter.resolve([]);
    await expect(pending).resolves.toMatchObject({ status: 200 });
    expect(useUIStore.getState().toasts).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the notice until the last slow request settles', async () => {
    vi.useFakeTimers();
    let tripConfig!: InternalAxiosRequestConfig;
    let ledgerConfig!: InternalAxiosRequestConfig;
    let resolveTrips!: (response: AxiosResponse) => void;
    let resolveLedger!: (response: AxiosResponse) => void;
    apiClient.defaults.adapter = ((config: InternalAxiosRequestConfig) => {
      if (config.url === '/trips') {
        tripConfig = config;
        return new Promise<AxiosResponse>((resolve) => {
          resolveTrips = resolve;
        });
      }
      ledgerConfig = config;
      return new Promise<AxiosResponse>((resolve) => {
        resolveLedger = resolve;
      });
    }) as AxiosAdapter;

    const trips = apiClient.get('/trips');
    const ledger = apiClient.get('/ledger');
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_THRESHOLD_MS);
    expect(useUIStore.getState().toasts).toHaveLength(1);

    resolveTrips(makeResponse(tripConfig, 200, []));
    await expect(trips).resolves.toMatchObject({ status: 200 });
    expect(useUIStore.getState().toasts).toHaveLength(1);

    resolveLedger(makeResponse(ledgerConfig, 200, []));
    await expect(ledger).resolves.toMatchObject({ status: 200 });
    expect(useUIStore.getState().toasts).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the notice and timer when a slow request errors', async () => {
    vi.useFakeTimers();
    const adapter = deferredAdapter();

    const pending = apiClient.get('/trips');
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_THRESHOLD_MS);
    expect(useUIStore.getState().toasts).toHaveLength(1);

    adapter.reject(500);
    await expect(pending).rejects.toBeDefined();
    expect(useUIStore.getState().toasts).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('never shows the notice or leaks timers for fast requests', async () => {
    vi.useFakeTimers();
    apiClient.defaults.adapter = ((config: InternalAxiosRequestConfig) =>
      Promise.resolve(makeResponse(config, 200, []))) as AxiosAdapter;

    await expect(apiClient.get('/trips')).resolves.toMatchObject({
      status: 200,
    });
    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_THRESHOLD_MS * 2);

    expect(useUIStore.getState().toasts).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

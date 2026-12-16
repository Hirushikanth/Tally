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
import { apiClient } from '@/api/client';
import { authApi } from '@/api/auth';
import { useAuthStore } from '@/store/auth.store';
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
  localStorage.clear();
});

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter;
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
});

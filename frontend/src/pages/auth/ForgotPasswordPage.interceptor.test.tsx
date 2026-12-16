import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { apiClient } from '@/api/client';
import { authApi } from '@/api/auth';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { useAuthStore } from '@/store/auth.store';
import { createTestQueryClient } from '@/test/testUtils';

const QUESTIONS = [
  { id: 'q1', question: 'What was the name of your first pet?' },
  { id: 'q2', question: 'In which city were you born?' },
];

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

beforeEach(() => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: { href: 'http://localhost/forgot-password' },
  });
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

describe('ForgotPasswordPage with the real Axios client', () => {
  it('shows an inline error and stays on the recovery page for wrong answers', async () => {
    const user = userEvent.setup();
    apiClient.defaults.adapter = ((config: InternalAxiosRequestConfig) => {
      if (config.url === '/auth/forgot-password') {
        return Promise.resolve(
          makeResponse(config, 200, { found: true, questions: QUESTIONS }),
        );
      }
      if (config.url === '/auth/verify-answers') {
        return rejectWith(config, 401, {
          message: 'Invalid email or security answers',
        });
      }
      return Promise.reject(new Error(`Unexpected request: ${config.url}`));
    }) as AxiosAdapter;
    const refreshSpy = vi.spyOn(authApi, 'refresh');

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/forgot-password']}>
          <Routes>
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/login" element={<div>Login marker</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByText('What was the name of your first pet?'),
    ).toBeInTheDocument();

    const answers = screen.getAllByPlaceholderText('Your answer');
    await user.type(answers[0]!, 'Wrong');
    await user.type(answers[1]!, 'AlsoWrong');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByText('Invalid email or security answers'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Answer your security questions' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Login marker')).not.toBeInTheDocument();
    expect(window.location.href).toBe(
      'http://localhost/forgot-password',
    );
    expect(refreshSpy).not.toHaveBeenCalled();
  });
});

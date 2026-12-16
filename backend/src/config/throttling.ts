export const DEFAULT_THROTTLE = {
  name: 'default',
  ttl: 60_000,
  limit: 100,
} as const;

export const AUTH_THROTTLE = {
  name: 'auth',
  ttl: 60_000,
  limit: 5,
} as const;

export const AUTH_CONTROLLER_NAME = 'AuthController';

/**
 * Global DoS guard; disabled only under test so e2e suites can run fast.
 */
export function shouldSkipDefaultThrottler(
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  return nodeEnv === 'test';
}

/**
 * Brute-force protection on auth endpoints in production only. Non-production
 * environments skip the auth bucket; the global throttler still applies
 * outside test.
 */
export function shouldSkipAuthThrottler(
  controllerName: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  return nodeEnv !== 'production' || controllerName !== AUTH_CONTROLLER_NAME;
}

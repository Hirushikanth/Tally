import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AUTH_CONTROLLER_NAME,
  shouldSkipAuthThrottler,
  shouldSkipDefaultThrottler,
} from '../src/config/throttling';

const repoRoot = join(__dirname, '..', '..');
const read = (relativePath: string) =>
  readFileSync(join(repoRoot, relativePath), 'utf8');

describe('Production ops config (P1.3B)', () => {
  describe('NODE_ENV=production deployment configs', () => {
    it('Render blueprint sets NODE_ENV=production for the API service', () => {
      const render = read('render.yaml');
      expect(render).toMatch(/- key: NODE_ENV\s*\n\s*value: production/);
    });

    it('backend Dockerfile defaults NODE_ENV=production', () => {
      const dockerfile = read('backend/Dockerfile');
      expect(dockerfile).toMatch(/ENV NODE_ENV=production\b/);
    });

    it('docker-compose backend service sets NODE_ENV=production', () => {
      const compose = read('docker-compose.yml');
      const backendService = compose.match(
        /^  backend:\n([\s\S]*?)(?=\n  \w|\nvolumes:)/m,
      );
      expect(backendService?.[1]).toMatch(/NODE_ENV:\s*production/);
    });
  });

  describe('Throttler skip rules', () => {
    it('disables the global throttler only in test', () => {
      expect(shouldSkipDefaultThrottler('test')).toBe(true);
      expect(shouldSkipDefaultThrottler('development')).toBe(false);
      expect(shouldSkipDefaultThrottler('production')).toBe(false);
      expect(shouldSkipDefaultThrottler('staging')).toBe(false);
    });

    it('enables the auth throttler only for AuthController in production', () => {
      expect(shouldSkipAuthThrottler(AUTH_CONTROLLER_NAME, 'production')).toBe(
        false,
      );
      expect(shouldSkipAuthThrottler('TripsController', 'production')).toBe(
        true,
      );
      expect(shouldSkipAuthThrottler(AUTH_CONTROLLER_NAME, 'development')).toBe(
        true,
      );
      expect(shouldSkipAuthThrottler(AUTH_CONTROLLER_NAME, 'test')).toBe(true);
      expect(shouldSkipAuthThrottler(AUTH_CONTROLLER_NAME, 'staging')).toBe(
        true,
      );
    });
  });
});

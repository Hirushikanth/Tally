import { test as base, expect } from '@playwright/test';
import { installApiMocks, type ApiMocks } from './api';

/**
 * Extended `test` that installs deterministic /api/** fixtures before each test
 * and fails it if any request fell through without a fixture.
 */
export const test = base.extend<{ apiMocks: ApiMocks }>({
  apiMocks: [
    async ({ page }, use) => {
      const apiMocks = await installApiMocks(page);
      await use(apiMocks);
      apiMocks.assertNoUnmockedRequests();
    },
    { auto: true },
  ],
});

export { expect };

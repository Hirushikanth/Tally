/**
 * Shared constants for the v1.2 backend performance fixtures and benchmark.
 * All fixture users are additive, synthetic, and prefixed `v12perf_`.
 */
export const FIXTURE_USER_PREFIX = 'v12perf_';
export const FIXTURE_PASSWORD_ENV = 'V12_PERF_PASSWORD';
export const DEFAULT_FIXTURE_PASSWORD = 'V12PerfLocalOnly!2026';
export const FIXTURE_HOT_TRIP_NAME = 'V12 Fixture Hot Trip';

export interface FixtureDatasetContract {
  key: FixtureDatasetKey;
  email: string;
  hotTripId: string;
  emailPrefix: string;
  tripIdPrefix: string;
}

export const FIXTURE_DATASETS = {
  small: {
    key: 'small',
    email: 'v12perf_small@example.test',
    hotTripId: 'v12perf_small_hot',
    emailPrefix: 'v12perf_small',
    tripIdPrefix: 'v12perf_small_',
  },
  representative: {
    key: 'representative',
    email: 'v12perf_rep@example.test',
    hotTripId: 'v12perf_rep_hot',
    emailPrefix: 'v12perf_rep',
    tripIdPrefix: 'v12perf_rep_',
  },
} as const satisfies Record<string, FixtureDatasetContract>;

export type FixtureDatasetKey = keyof typeof FIXTURE_DATASETS;

export const FIXTURE_DATASET_KEYS: FixtureDatasetKey[] = [
  'small',
  'representative',
];

import { writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import {
  DEFAULT_FIXTURE_PASSWORD,
  FIXTURE_DATASETS,
  FIXTURE_DATASET_KEYS,
  FIXTURE_HOT_TRIP_NAME,
  FIXTURE_PASSWORD_ENV,
  type FixtureDatasetKey,
} from './fixture-contract';
import {
  QUERY_COUNT_HEADER,
  QUERY_DURATION_HEADER,
} from '../src/common/observability/query-metrics';

const DEFAULT_BASE_URL = 'http://127.0.0.1:3000';
const DEFAULT_WARMUPS = 5;
const DEFAULT_MEASURED = 30;

interface ScheduledRoute {
  route: string;
  expectedSql: number | null;
  path: string;
}

interface Sample {
  wallMs: number;
  sqlCount: number;
  sqlDurationMs: number;
  responseBytes: number;
}

interface RouteResult {
  route: string;
  expectedSql: number | null;
  samples: number;
  warmups: number;
  sqlStatementCount: number;
  sqlStatementCountMin: number;
  sqlStatementCountMax: number;
  sqlDeviation: boolean | null;
  wallMs: { p50: number; p95: number; max: number };
  sqlMs: { p50: number; p95: number; max: number };
  responseBytes: number;
  responseBytesMin: number;
  responseBytesMax: number;
}

interface DatasetResult {
  dataset: FixtureDatasetKey;
  warmups: number;
  samples: number;
  routes: RouteResult[];
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function percentile(sorted: number[], p: number): number {
  const rank = Math.ceil((p / 100) * sorted.length);
  const index = Math.min(Math.max(rank - 1, 0), sorted.length - 1);
  return sorted[index];
}

function summary(values: number[]): { p50: number; p95: number; max: number } {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    p50: round(percentile(sorted, 50)),
    p95: round(percentile(sorted, 95)),
    max: round(sorted[sorted.length - 1] ?? 0),
  };
}

function parseArgs(argv: string[]): {
  baseUrl: string;
  datasets: FixtureDatasetKey[];
  warmups: number;
  measured: number;
  output: string | null;
  help: boolean;
} {
  let baseUrl = DEFAULT_BASE_URL;
  const datasets: FixtureDatasetKey[] = [];
  let warmups = DEFAULT_WARMUPS;
  let measured = DEFAULT_MEASURED;
  let output: string | null = null;
  let help = false;

  const requireValue = (flag: string, index: number): string => {
    const value = argv[index + 1];
    if (!value) throw new Error(`${flag} requires a value`);
    return value;
  };

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--base-url') {
      baseUrl = requireValue(arg, index).replace(/\/+$/, '');
      index += 1;
      continue;
    }
    if (arg === '--dataset') {
      const value = requireValue(arg, index);
      index += 1;
      if (value === 'all') {
        datasets.push(...FIXTURE_DATASET_KEYS);
      } else if (value === 'small' || value === 'representative') {
        datasets.push(value);
      } else {
        throw new Error(
          `Unknown dataset "${value}" (expected small, representative, all)`,
        );
      }
      continue;
    }
    if (arg === '--warmups') {
      warmups = Number(requireValue(arg, index));
      index += 1;
      if (!Number.isInteger(warmups) || warmups < 0) {
        throw new Error('--warmups must be a non-negative integer');
      }
      continue;
    }
    if (arg === '--measured') {
      measured = Number(requireValue(arg, index));
      index += 1;
      if (!Number.isInteger(measured) || measured < 1) {
        throw new Error('--measured must be a positive integer');
      }
      continue;
    }
    if (arg === '--output') {
      output = requireValue(arg, index);
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument(s): ${arg}`);
  }

  return {
    baseUrl,
    datasets:
      datasets.length > 0
        ? Array.from(new Set(datasets))
        : FIXTURE_DATASET_KEYS,
    warmups,
    measured,
    output,
    help,
  };
}

function printUsage(): void {
  console.log(
    [
      'Usage: pnpm --filter backend exec tsx scripts/benchmark-api.ts [options]',
      '',
      'Requires a running instrumented local API build and seeded v1.2 fixtures.',
      'Options:',
      `  --base-url <url>   API base URL (default ${DEFAULT_BASE_URL})`,
      '  --dataset <value>  small | representative | all (default all)',
      `  --warmups <n>      warmup requests per route (default ${DEFAULT_WARMUPS})`,
      `  --measured <n>     measured requests per route (default ${DEFAULT_MEASURED})`,
      '  --output <path>    write summarized JSON results to a local file',
      '',
      'Outputs only route labels and aggregated counts/timings; never tokens,',
      'credentials, emails, response bodies, or parameter values.',
    ].join('\n'),
  );
}

async function authenticate(
  baseUrl: string,
  dataset: FixtureDatasetKey,
): Promise<{ accessToken: string; userId: string }> {
  const contract = FIXTURE_DATASETS[dataset];
  const password =
    process.env[FIXTURE_PASSWORD_ENV] ?? DEFAULT_FIXTURE_PASSWORD;

  const registerRes = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'V12 Perf Benchmark',
      email: contract.email,
      password,
      securityQuestions: [
        { question: 'V12 fixture question one?', answer: 'Fixture answer one' },
        { question: 'V12 fixture question two?', answer: 'Fixture answer two' },
      ],
    }),
  });
  await registerRes.arrayBuffer();
  if (registerRes.status !== 201 && registerRes.status !== 409) {
    throw new Error(
      `Register failed for dataset ${dataset} with status ${registerRes.status}`,
    );
  }

  const loginRes = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: contract.email, password }),
  });
  if (loginRes.status !== 200) {
    await loginRes.arrayBuffer();
    throw new Error(
      `Login failed for dataset ${dataset} with status ${loginRes.status}`,
    );
  }
  const loginBody = (await loginRes.json()) as {
    accessToken?: string;
    user?: { id?: string };
  };
  if (!loginBody.accessToken || !loginBody.user?.id) {
    throw new Error(`Login response for dataset ${dataset} was incomplete`);
  }
  return {
    accessToken: loginBody.accessToken,
    userId: loginBody.user.id,
  };
}

async function getJson<T>(
  url: string,
  accessToken: string,
  context: string,
): Promise<T> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (response.status !== 200) {
    await response.arrayBuffer();
    throw new Error(`${context} failed with status ${response.status}`);
  }
  return (await response.json()) as T;
}

async function discoverTargets(
  baseUrl: string,
  dataset: FixtureDatasetKey,
  accessToken: string,
  userId: string,
): Promise<{ tripId: string; eventId: string; memberId: string }> {
  const trips = await getJson<Array<{ id: string; name: string }>>(
    `${baseUrl}/trips`,
    accessToken,
    'Trip discovery',
  );
  const hotTrip = trips.find((trip) => trip.name === FIXTURE_HOT_TRIP_NAME);
  if (!hotTrip) {
    throw new Error(
      `Fixture hot trip not found for dataset ${dataset}; run scripts/seed-fixture.ts first`,
    );
  }

  const eventsPage = await getJson<{ items?: Array<{ id: string }> }>(
    `${baseUrl}/trips/${hotTrip.id}/events?page=1`,
    accessToken,
    'Event discovery',
  );
  const eventId = eventsPage.items?.[0]?.id;
  if (!eventId) {
    throw new Error(`Fixture event not found for dataset ${dataset}`);
  }

  const members = await getJson<Array<{ id: string; user: { id: string } }>>(
    `${baseUrl}/trips/${hotTrip.id}/members`,
    accessToken,
    'Member discovery',
  );
  const memberId =
    members.find((member) => member.user.id === userId)?.id ?? members[0]?.id;
  if (!memberId) {
    throw new Error(`Fixture member not found for dataset ${dataset}`);
  }

  return { tripId: hotTrip.id, eventId, memberId };
}

function buildRoutes(targets: {
  tripId: string;
  eventId: string;
  memberId: string;
}): ScheduledRoute[] {
  const { tripId, eventId, memberId } = targets;
  return [
    { route: 'GET /trips', expectedSql: 1, path: '/trips' },
    { route: 'GET /trips/:id', expectedSql: 2, path: `/trips/${tripId}` },
    {
      route: 'GET /trips/:id/summary',
      expectedSql: 4,
      path: `/trips/${tripId}/summary`,
    },
    {
      route: 'GET /trips/:tripId/events?page=1',
      expectedSql: 4,
      path: `/trips/${tripId}/events?page=1`,
    },
    {
      route: 'GET /trips/:tripId/events/:id',
      expectedSql: 3,
      path: `/trips/${tripId}/events/${eventId}`,
    },
    {
      route: 'GET /trips/:tripId/members',
      expectedSql: null,
      path: `/trips/${tripId}/members`,
    },
    {
      route: 'GET /trips/:tripId/ledger/balances',
      expectedSql: 4,
      path: `/trips/${tripId}/ledger/balances`,
    },
    {
      route: 'GET /trips/:tripId/ledger/members/:memberId?page=1',
      expectedSql: 5, // WP3 window rewrite: matches the WP1 suite's locked constant (6 -> 5)
      path: `/trips/${tripId}/ledger/members/${memberId}?page=1`,
    },
    {
      route: 'GET /trips/:tripId/ledger/members/:memberId?page=20',
      expectedSql: 5, // WP3 window rewrite: matches the WP1 suite's locked constant (6 -> 5)
      path: `/trips/${tripId}/ledger/members/${memberId}?page=20`,
    },
    {
      route: 'GET /trips/:tripId/ledger',
      expectedSql: 4,
      path: `/trips/${tripId}/ledger`,
    },
    {
      route: 'GET /trips/:tripId/settlements/suggestions',
      expectedSql: 4,
      path: `/trips/${tripId}/settlements/suggestions`,
    },
  ];
}

async function measureOnce(
  baseUrl: string,
  route: ScheduledRoute,
  accessToken: string,
): Promise<Sample> {
  const startedAt = performance.now();
  const response = await fetch(`${baseUrl}${route.path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const body = await response.arrayBuffer();
  const wallMs = performance.now() - startedAt;

  if (response.status !== 200) {
    throw new Error(`${route.route} failed with status ${response.status}`);
  }
  const countHeader = response.headers.get(QUERY_COUNT_HEADER);
  const durationHeader = response.headers.get(QUERY_DURATION_HEADER);
  if (countHeader === null || durationHeader === null) {
    throw new Error(
      `Query instrumentation headers missing on ${route.route}; run the API with NODE_ENV != production`,
    );
  }
  const sqlCount = Number(countHeader);
  const sqlDurationMs = Number(durationHeader);
  if (!Number.isFinite(sqlCount) || !Number.isFinite(sqlDurationMs)) {
    throw new Error(`Invalid query instrumentation headers on ${route.route}`);
  }

  return {
    wallMs,
    sqlCount,
    sqlDurationMs,
    responseBytes: body.byteLength,
  };
}

async function runDataset(
  baseUrl: string,
  dataset: FixtureDatasetKey,
  warmups: number,
  measured: number,
): Promise<DatasetResult> {
  const { accessToken, userId } = await authenticate(baseUrl, dataset);
  const targets = await discoverTargets(baseUrl, dataset, accessToken, userId);
  const routes = buildRoutes(targets);
  const results: RouteResult[] = [];

  for (const route of routes) {
    for (let index = 0; index < warmups; index++) {
      await measureOnce(baseUrl, route, accessToken);
    }
    const samples: Sample[] = [];
    for (let index = 0; index < measured; index++) {
      samples.push(await measureOnce(baseUrl, route, accessToken));
    }

    const wallValues = samples.map((sample) => sample.wallMs);
    const sqlMsValues = samples.map((sample) => sample.sqlDurationMs);
    const sqlCounts = samples.map((sample) => sample.sqlCount);
    const byteValues = samples.map((sample) => sample.responseBytes);
    const sqlMin = Math.min(...sqlCounts);
    const sqlMax = Math.max(...sqlCounts);
    const byteSorted = [...byteValues].sort((a, b) => a - b);

    results.push({
      route: route.route,
      expectedSql: route.expectedSql,
      samples: measured,
      warmups,
      sqlStatementCount: sqlCounts[0],
      sqlStatementCountMin: sqlMin,
      sqlStatementCountMax: sqlMax,
      sqlDeviation:
        route.expectedSql === null
          ? null
          : sqlMin !== route.expectedSql || sqlMax !== route.expectedSql,
      wallMs: summary(wallValues),
      sqlMs: summary(sqlMsValues),
      responseBytes: byteSorted[Math.floor(byteSorted.length / 2)] ?? 0,
      responseBytesMin: byteSorted[0] ?? 0,
      responseBytesMax: byteSorted[byteSorted.length - 1] ?? 0,
    });
  }

  return { dataset, warmups, samples: measured, routes: results };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const datasets: DatasetResult[] = [];
  for (const dataset of args.datasets) {
    datasets.push(
      await runDataset(args.baseUrl, dataset, args.warmups, args.measured),
    );
  }

  const report = {
    node: process.version,
    warmups: args.warmups,
    samples: args.measured,
    percentileMethod: 'nearest-rank',
    datasets,
  };
  const json = JSON.stringify(report, null, 2);
  if (args.output) {
    writeFileSync(args.output, `${json}\n`, 'utf8');
  }
  console.log(json);
}

if (require.main === module) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[benchmark] FAILED: ${message}`);
    process.exitCode = 1;
  });
}

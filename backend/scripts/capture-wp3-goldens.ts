import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { PrismaClient } from '@prisma/client';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { EventsService } from '../src/events/events.service';
import { LedgerService } from '../src/ledger/ledger.service';
import { TripsService } from '../src/trips/trips.service';
import type { PaginationQueryDto } from '../src/common/pagination/pagination.dto';
import { assertLocalDatabaseUrl } from './seed-fixture';

/**
 * WP3 golden capture (must be run against the pre-WP3 implementation).
 *
 * Captures exact serialized JSON for:
 *  - trip summary output for every fixture trip (small, representative,
 *    differential),
 *  - member-ledger page output for representative and differential members
 *    (pages 1, 2, 20, past-the-end/empty, plus one non-default page size tie),
 *  - default (non-compact) trip-list and event-list responses.
 *
 * Output is stored under backend/tests/fixtures/wp3/ for the differential
 * suite. Only counts are logged; no credentials, tokens, emails, or response
 * bodies are printed.
 */

const OUTPUT_DIR = resolve(__dirname, '../tests/fixtures/wp3');
const PAGES = [1, 2, 20, 1000] as const;

interface LedgerGoldenCase {
  key: string;
  tripId: string;
  memberId: string;
  query: PaginationQueryDto;
}

function loadBackendEnvIfNeeded(): void {
  if (process.env.DATABASE_URL) return;
  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), 'backend', '.env'),
    resolve(__dirname, '..', '.env'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      return;
    }
  }
}

function normalizeJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function writeJson(fileName: string, value: unknown): void {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const filePath = resolve(OUTPUT_DIR, fileName);
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  console.log(`[wp3-goldens] wrote ${fileName} (${filePath})`);
}

async function main(): Promise<void> {
  loadBackendEnvIfNeeded();
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error(
      'DATABASE_URL is not set (and no backend/.env was found). Seed the local compose fixtures first.',
    );
  }
  assertLocalDatabaseUrl(dbUrl);

  const prisma = new PrismaClient();
  const prismaService = prisma as unknown as PrismaService;
  const tripsService = new TripsService(prismaService);
  const ledgerService = new LedgerService(prismaService);
  const eventsService = new EventsService(
    prismaService,
    {} as never,
  );
  const startedAt = performance.now();

  try {
    const summaryBuckets: Array<{
      key: string;
      prefix: string;
      expectedCount: number;
    }> = [
      { key: 'small', prefix: 'v12perf_small_', expectedCount: 2 },
      { key: 'representative', prefix: 'v12perf_rep_', expectedCount: 25 },
      { key: 'differential', prefix: 'v12wp3_', expectedCount: 3 },
    ];

    const summaries: Record<string, Record<string, unknown>> = {};
    let summaryCaseCount = 0;
    for (const bucket of summaryBuckets) {
      const trips = await prisma.trip.findMany({
        where: { id: { startsWith: bucket.prefix } },
        select: { id: true },
        orderBy: { id: 'asc' },
      });
      if (trips.length !== bucket.expectedCount) {
        throw new Error(
          `Expected ${bucket.expectedCount} ${bucket.key} fixture trips, found ${trips.length}. Run scripts/seed-fixture.ts first.`,
        );
      }
      summaries[bucket.key] = {};
      for (const trip of trips) {
        const summary = await tripsService.getTripSummary(trip.id);
        summaries[bucket.key][trip.id] = normalizeJson(summary);
        summaryCaseCount += 1;
      }
    }
    writeJson('summary-goldens.json', summaries);

    const ledgerCases: LedgerGoldenCase[] = [];
    const addPages = (
      prefix: string,
      tripId: string,
      memberId: string,
      pages: readonly number[],
    ) => {
      for (const page of pages) {
        ledgerCases.push({
          key: `${prefix}_page_${page}`,
          tripId,
          memberId,
          query: { page, pageSize: 50 },
        });
      }
    };
    addPages('rep_owner', 'v12perf_rep_hot', 'v12perf_rep_hot_mem_00', PAGES);
    addPages('rep_member1', 'v12perf_rep_hot', 'v12perf_rep_hot_mem_01', PAGES);
    addPages('diff_main_owner', 'v12wp3_main', 'v12wp3_main_mem_owner', PAGES);
    addPages('diff_main_m1', 'v12wp3_main', 'v12wp3_main_mem_m1', PAGES);
    addPages(
      'diff_ledger_owner',
      'v12wp3_ledger',
      'v12wp3_ledger_mem_owner',
      [1, 2, 20, 21],
    );
    addPages(
      'diff_ledger_m1',
      'v12wp3_ledger',
      'v12wp3_ledger_mem_m1',
      [1, 2, 20, 21],
    );
    addPages(
      'diff_empty_owner',
      'v12wp3_empty',
      'v12wp3_empty_mem_owner',
      PAGES,
    );
    ledgerCases.push({
      key: 'diff_ledger_owner_ps7_page_2',
      tripId: 'v12wp3_ledger',
      memberId: 'v12wp3_ledger_mem_owner',
      query: { page: 2, pageSize: 7 },
    });

    const ledgerGoldens: Record<string, unknown> = {};
    for (const goldenCase of ledgerCases) {
      const result = await ledgerService.getMemberLedger(
        goldenCase.tripId,
        goldenCase.memberId,
        goldenCase.query,
      );
      ledgerGoldens[goldenCase.key] = {
        tripId: goldenCase.tripId,
        memberId: goldenCase.memberId,
        query: goldenCase.query,
        result: normalizeJson(result),
      };
    }
    writeJson('member-ledger-goldens.json', ledgerGoldens);

    const tripsByUser: Record<string, unknown> = {};
    for (const target of [
      { key: 'small', userId: 'v12perf_small_owner' },
      { key: 'representative', userId: 'v12perf_rep_owner' },
      { key: 'differential', userId: 'v12wp3_owner' },
    ]) {
      const trips = await tripsService.findUserTrips(target.userId);
      tripsByUser[target.key] = normalizeJson(trips);
    }

    const eventsPage: Record<string, unknown> = {};
    for (const target of [
      { key: 'small_hot', tripId: 'v12perf_small_hot' },
      { key: 'representative_hot', tripId: 'v12perf_rep_hot' },
      { key: 'differential_main', tripId: 'v12wp3_main' },
    ]) {
      const page = await eventsService.findTripEvents(target.tripId, {
        page: 1,
        pageSize: 50,
      });
      eventsPage[target.key] = normalizeJson(page);
    }
    writeJson('default-responses-goldens.json', {
      tripsByUser,
      eventsPage,
    });

    console.log(
      [
        `[wp3-goldens] summaryCases=${summaryCaseCount}`,
        `ledgerCases=${ledgerCases.length}`,
        `tripListUsers=${Object.keys(tripsByUser).length}`,
        `eventPages=${Object.keys(eventsPage).length}`,
        `durationMs=${Math.round((performance.now() - startedAt) * 100) / 100}`,
      ].join(' '),
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[wp3-goldens] FAILED: ${message}`);
    process.exitCode = 1;
  });
}

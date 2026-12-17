import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import {
  DEFAULT_DEMO_EMAIL,
  DEFAULT_DEMO_PASSWORD,
  seedDemo,
} from '../src/demo-seed/seed-demo';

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

function parseArgs(argv: string[]): { recreate: boolean; help: boolean } {
  const known = new Set(['--recreate', '--help', '-h']);
  const unknown = argv.filter((arg) => !known.has(arg));
  if (unknown.length > 0) {
    throw new Error(`Unknown argument(s): ${unknown.join(', ')}`);
  }
  return {
    recreate: argv.includes('--recreate'),
    help: argv.includes('--help') || argv.includes('-h'),
  };
}

function printUsage(): void {
  console.log(
    [
      'Usage: pnpm --filter backend seed:demo [--recreate]',
      '',
      'Seeds the public read-only demo account and one archived demo trip.',
      'Environment overrides: DEMO_EMAIL, DEMO_PASSWORD, DATABASE_URL.',
      '--recreate  seed a new dated demo trip and leave existing trips intact.',
    ].join('\n'),
  );
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  loadBackendEnvIfNeeded();
  if (!process.env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is not set (and no backend/.env was found). Point it at the local or target database.',
    );
  }

  const prisma = new PrismaClient();
  try {
    const report = await seedDemo(prisma, {
      email: process.env.DEMO_EMAIL ?? DEFAULT_DEMO_EMAIL,
      password: process.env.DEMO_PASSWORD ?? DEFAULT_DEMO_PASSWORD,
      recreate: args.recreate,
    });

    console.log(`[demo-seed] ${report.message}`);
    console.log(`  account: ${report.email}`);
    console.log(
      `  trip: ${report.tripName} (${report.tripId}) — ${report.tripStatus}, ${report.currency}`,
    );
    console.log(
      `  members: ${report.memberCount}, events: ${report.eventCount}`,
    );
    console.log('  balances (minor units):');
    for (const balance of report.balances) {
      console.log(
        `    ${balance.role.padEnd(6)} ${balance.name} (${balance.email}): ${balance.balance}`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[demo-seed] FAILED: ${message}`);
  process.exitCode = 1;
});

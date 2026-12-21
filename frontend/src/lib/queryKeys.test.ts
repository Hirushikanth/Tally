import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { queryKeys } from '@/lib/queryKeys';

const SRC_DIR = dirname(fileURLToPath(import.meta.url)).replace(/\/lib$/, '');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    if (full.endsWith('/lib/queryKeys.test.ts')) {
      return [];
    }
    if (!/\.(ts|tsx)$/.test(entry)) {
      return [];
    }
    return [full];
  });
}

describe('centralized query keys', () => {
  it('exposes trip list/detail roots with list views kept separate from details', () => {
    expect(queryKeys.trips.all).toEqual(['trips']);
    expect(queryKeys.trips.lists()).toEqual(['trips', 'list']);
    expect(queryKeys.trips.list('compact')).toEqual([
      'trips',
      'list',
      'compact',
    ]);
    expect(queryKeys.trips.list('full')).toEqual(['trips', 'list', 'full']);
    expect(queryKeys.trips.list('compact')).not.toEqual(
      queryKeys.trips.list('full'),
    );
    expect(queryKeys.trips.lists()).not.toEqual(
      queryKeys.trips.detail('t1'),
    );
    expect(queryKeys.trips.detail('t1')).toEqual(['trips', 't1']);
    expect(queryKeys.trips.summary('t1')).toEqual(['trips', 't1', 'summary']);
    expect(queryKeys.trips.members('t1')).toEqual(['trips', 't1', 'members']);
  });

  it('keeps every resource factory under the trip root with stable shapes', () => {
    expect(queryKeys.events.all('t1')).toEqual(['trips', 't1', 'events']);
    expect(queryKeys.events.list('t1')).toEqual([
      'trips',
      't1',
      'events',
      'list',
      'compact',
      1,
      50,
    ]);
    expect(queryKeys.events.list('t1', 2, 25, 'full')).toEqual([
      'trips',
      't1',
      'events',
      'list',
      'full',
      2,
      25,
    ]);
    expect(queryKeys.events.infinite('t1')).toEqual([
      'trips',
      't1',
      'events',
      'infinite',
      'compact',
    ]);
    expect(queryKeys.events.infinite('t1', 'full')).toEqual([
      'trips',
      't1',
      'events',
      'infinite',
      'full',
    ]);
    expect(queryKeys.events.detail('t1', 'e1')).toEqual([
      'trips',
      't1',
      'events',
      'detail',
      'e1',
    ]);
    expect(queryKeys.ledger.balances('t1')).toEqual([
      'trips',
      't1',
      'balances',
    ]);
    expect(queryKeys.ledger.all('t1')).toEqual(['trips', 't1', 'ledger']);
    expect(queryKeys.ledger.memberLedger('t1', 'm1')).toEqual([
      'trips',
      't1',
      'ledger',
      'm1',
    ]);
    expect(queryKeys.settlements.suggestions('t1')).toEqual([
      'trips',
      't1',
      'suggestions',
    ]);
    expect(queryKeys.auth.securityQuestions()).toEqual(['security-questions']);
  });

  it('leaves no inline query-key array literals outside the central module', () => {
    const inlineKeyFiles: string[] = [];
    const rawTripKeyFiles: string[] = [];
    for (const file of sourceFiles(SRC_DIR)) {
      const content = readFileSync(file, 'utf8');
      if (/queryKey\s*:\s*\[/.test(content)) {
        inlineKeyFiles.push(file);
      }
      if (
        !file.endsWith('/lib/queryKeys.ts') &&
        /\[\s*(['"])(?:trips|security-questions)\1\s*(?:,|\])/.test(content)
      ) {
        rawTripKeyFiles.push(file);
      }
    }
    expect(inlineKeyFiles).toEqual([]);
    expect(rawTripKeyFiles).toEqual([]);
  });
});

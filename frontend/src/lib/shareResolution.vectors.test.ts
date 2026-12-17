import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { SplitDto } from '@/api/types';
import { resolveShares } from './eventBreakdown';

interface ShareResolutionVector {
  id: string;
  name: string;
  totalAmount: number;
  split: SplitDto;
  expected: Record<string, number>;
}

const vectorsPath = '../../../docs/testing/vectors/share-resolution.json';
const read = (relativePath: string) =>
  readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
const vectors = (
  JSON.parse(read(vectorsPath)) as {
    cases: ShareResolutionVector[];
  }
).cases;

describe('resolveShares shared vectors (W6)', () => {
  it.each(vectors)('$id: $name', ({ totalAmount, split, expected }) => {
    expect(
      Object.fromEntries(resolveShares(totalAmount, split)),
    ).toEqual(expected);
  });
});

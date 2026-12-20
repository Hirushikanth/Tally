import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';
import type { NextFunction, Request, Response } from 'express';

export interface RequestQueryMetrics {
  statementCount: number;
  durationMs: number;
}

export const QUERY_COUNT_HEADER = 'x-query-count';
export const QUERY_DURATION_HEADER = 'x-query-duration-ms';

const queryMetricsStorage = new AsyncLocalStorage<RequestQueryMetrics>();

/**
 * Query instrumentation is test/development-only and never active when
 * NODE_ENV=production. Only query counts and total query duration are exposed;
 * SQL text and parameter values are never logged or returned.
 */
export function isQueryInstrumentationEnabled(
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  return nodeEnv !== 'production';
}

export async function measurePrismaQuery<T>(
  operation: () => Promise<T>,
): Promise<T> {
  const metrics = queryMetricsStorage.getStore();
  if (!metrics) return operation();
  const startedAt = performance.now();
  try {
    return await operation();
  } finally {
    metrics.statementCount += 1;
    metrics.durationMs += performance.now() - startedAt;
  }
}

export function queryDurationMetricsMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  const metrics: RequestQueryMetrics = { statementCount: 0, durationMs: 0 };
  queryMetricsStorage.run(metrics, () => {
    const originalWriteHead = res.writeHead;
    res.writeHead = function (
      this: Response,
      ...args: Parameters<typeof originalWriteHead>
    ) {
      if (!this.headersSent) {
        this.setHeader(QUERY_COUNT_HEADER, String(metrics.statementCount));
        this.setHeader(QUERY_DURATION_HEADER, String(metrics.durationMs));
      }
      return originalWriteHead.apply(this, args);
    } as typeof res.writeHead;
    next();
  });
}

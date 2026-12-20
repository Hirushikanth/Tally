import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import {
  isQueryInstrumentationEnabled,
  measurePrismaQuery,
} from '../observability/query-metrics';

interface PrismaRequestInternals {
  _request: (params: unknown) => Promise<unknown>;
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    super();
    if (isQueryInstrumentationEnabled()) {
      // Prisma client request hook: correlates with the active AsyncLocalStorage
      // request context (unlike engine query log events, which are emitted from
      // the engine callback context). Only counts and duration are recorded.
      const internals = this as unknown as PrismaRequestInternals;
      const originalRequest = internals._request.bind(this);
      internals._request = (params: unknown) =>
        measurePrismaQuery(() => originalRequest(params));
    }
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

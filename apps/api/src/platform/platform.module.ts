import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { ENV, type Env, loadEnv } from './env';
import { PrismaService } from './prisma.service';
import { createCacheRedis } from './redis';

export const CACHE_REDIS = Symbol('CACHE_REDIS');

@Global()
@Module({
  providers: [
    { provide: ENV, useFactory: () => loadEnv() },
    { provide: CACHE_REDIS, inject: [ENV], useFactory: (env: Env) => createCacheRedis(env.REDIS_URL) },
    PrismaService,
  ],
  exports: [ENV, CACHE_REDIS, PrismaService],
})
export class PlatformModule implements OnApplicationShutdown {
  constructor(@Inject(CACHE_REDIS) private readonly redis: Redis) {}

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}

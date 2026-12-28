import { Redis } from 'ioredis';

/** For cache and rate limit: gives up fast, because a slow cache is worse than no cache. */
export function createCacheRedis(url: string): Redis {
  const redis = new Redis(url, { maxRetriesPerRequest: 1, commandTimeout: 300, enableOfflineQueue: false });
  redis.on('error', () => undefined); // Each caller already handles the failure.
  return redis;
}

/** For BullMQ workers and Pub/Sub: must wait for Redis to come back. */
export function createDurableRedis(url: string): Redis {
  const redis = new Redis(url, { maxRetriesPerRequest: null });
  redis.on('error', () => undefined);
  return redis;
}

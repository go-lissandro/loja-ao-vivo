import type { Redis } from 'ioredis';
import type { CacheStore } from '../application/swr-cache';

export class RedisCacheStore implements CacheStore {
  constructor(private readonly redis: Redis) {}

  get(key: string) {
    return this.redis.get(`cache:${key}`);
  }
  async set(key: string, value: string, ttlMs: number) {
    await this.redis.set(`cache:${key}`, value, 'PX', ttlMs);
  }
  async delete(key: string) {
    await this.redis.del(`cache:${key}`);
  }
  async lock(key: string, ttlMs: number) {
    return (await this.redis.set(`lock:${key}`, '1', 'PX', ttlMs, 'NX')) === 'OK';
  }
  async unlock(key: string) {
    await this.redis.del(`lock:${key}`);
  }
}

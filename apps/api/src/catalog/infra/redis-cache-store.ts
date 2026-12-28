import type { Redis } from 'ioredis';
import type { CacheStore } from '../application/swr-cache';

/** Comparing and saving must be one step, or the price could change exactly between the two. */
const SET_IF_CURRENT = `
  if (redis.call('GET', KEYS[2]) or '0') == ARGV[3] then
    redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
  end`;

export class RedisCacheStore implements CacheStore {
  constructor(private readonly redis: Redis) {}

  get(key: string) {
    return this.redis.get(`cache:${key}`);
  }
  async version(key: string) {
    return Number((await this.redis.get(`version:${key}`)) ?? 0);
  }
  async set(key: string, value: string, ttlMs: number, version: number) {
    await this.redis.eval(SET_IF_CURRENT, 2, `cache:${key}`, `version:${key}`, value, ttlMs, version);
  }
  async invalidate(key: string) {
    await this.redis.multi().incr(`version:${key}`).del(`cache:${key}`).exec();
  }
  async lock(key: string, ttlMs: number) {
    return (await this.redis.set(`lock:${key}`, '1', 'PX', ttlMs, 'NX')) === 'OK';
  }
  async unlock(key: string) {
    await this.redis.del(`lock:${key}`);
  }
}

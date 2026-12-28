import { describe, expect, it, vi } from 'vitest';
import { type CacheStore, SwrCache } from './swr-cache';

const options = { freshMs: 100, staleMs: 1_000, lockMs: 500, waitMs: 200 };

class MemoryStore implements CacheStore {
  readonly data = new Map<string, string>();
  readonly locks = new Set<string>();
  readonly versions = new Map<string, number>();
  version = (key: string) => Promise.resolve(this.versions.get(key) ?? 0);
  get = (key: string) => Promise.resolve(this.data.get(key) ?? null);
  set = (key: string, value: string, _ttl: number, version: number) => {
    if ((this.versions.get(key) ?? 0) === version) this.data.set(key, value);
    return Promise.resolve();
  };
  invalidate = (key: string) => {
    this.versions.set(key, (this.versions.get(key) ?? 0) + 1);
    this.data.delete(key);
    return Promise.resolve();
  };
  unlock = (key: string) => Promise.resolve(void this.locks.delete(key));
  lock = (key: string) => {
    if (this.locks.has(key)) return Promise.resolve(false);
    this.locks.add(key);
    return Promise.resolve(true);
  };
}
const slow = (value: string) => vi.fn(() => new Promise<string>((r) => setTimeout(() => r(value), 40)));

describe('SwrCache', () => {
  it('goes to the source once for many simultaneous readers, even across processes', async () => {
    const store = new MemoryStore();
    const load = slow('a');
    const [one, two] = [new SwrCache(store, options), new SwrCache(store, options)];
    const reads = Array.from({ length: 200 }, (_, i) => (i % 2 ? one : two).get('k', load));
    expect(new Set(await Promise.all(reads))).toEqual(new Set(['a']));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('serves the previous value at once and refreshes in the background', async () => {
    let now = 0;
    const cache = new SwrCache(new MemoryStore(), options, () => now);
    await cache.get('k', slow('old'));
    now = 150;
    const load = slow('new');
    expect(await cache.get('k', load)).toBe('old');
    await vi.waitFor(async () => expect(await cache.get('k', load)).toBe('new'));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps serving the previous value when the refresh fails', async () => {
    let now = 0;
    const cache = new SwrCache(new MemoryStore(), options, () => now);
    await cache.get('k', slow('old'));
    now = 150;
    expect(await cache.get('k', () => Promise.reject(new Error('db down')))).toBe('old');
  });

  it('lets the next reader try again right after a failed refresh', async () => {
    let now = 0;
    const store = new MemoryStore();
    const cache = new SwrCache(store, options, () => now);
    await cache.get('k', slow('old'));
    now = 150;
    await cache.get('k', () => Promise.reject(new Error('db down')));
    await vi.waitFor(() => expect(store.locks.size).toBe(0));
  });

  it('R16: a slow refresh that read before the change does not bring the old value back', async () => {
    let now = 0;
    const cache = new SwrCache(new MemoryStore(), options, () => now);
    await cache.get('k', slow('100'));
    now = 150;
    await cache.get('k', slow('100')); // Starts a refresh that already read the old price...
    await cache.invalidate('k'); // ...and the price changes before it finishes.
    await new Promise((r) => setTimeout(r, 80));
    expect(await cache.get('k', slow('50'))).toBe('50');
  });

  it('answers from the source when the cache is down', async () => {
    const down = () => Promise.reject(new Error('redis down'));
    const cache = new SwrCache({ get: down, set: down, version: down, invalidate: down, lock: down, unlock: down }, options);
    expect(await cache.get('k', slow('a'))).toBe('a');
  });
});

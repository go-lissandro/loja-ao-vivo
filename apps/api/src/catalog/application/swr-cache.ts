/** What the cache needs from the outside. Redis in production, memory in tests. */
export interface CacheStore {
  get(key: string): Promise<string | null>;
  /** Counts the invalidations of this key. */
  version(key: string): Promise<number>;
  /** Saves only if the key was not invalidated since `version` was read. */
  set(key: string, value: string, ttlMs: number, version: number): Promise<void>;
  invalidate(key: string): Promise<void>;
  /** Gives a token to only one caller until the lock expires, and null to the others. */
  lock(key: string, ttlMs: number): Promise<string | null>;
  /** Does nothing if the lock already belongs to another token. */
  unlock(key: string, token: string): Promise<void>;
}

type Entry<T> = { value: T; freshUntil: number };
export type SwrOptions = { freshMs: number; staleMs: number; lockMs: number; waitMs: number };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Stale-while-revalidate with protection against the stampede: when the entry expires
 * during a live, everyone keeps getting the previous value while ONE caller refreshes it.
 */
export class SwrCache {
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly store: CacheStore,
    private readonly options: SwrOptions,
    private readonly now: () => number = Date.now,
  ) {}

  async get<T>(key: string, load: () => Promise<T>): Promise<T> {
    const entry = await this.read<T>(key);
    if (!entry) return this.once(key, () => this.fill(key, load));
    if (entry.freshUntil <= this.now()) {
      // Nobody waits for the refresh. If it fails, the next reader tries again.
      void this.once(`${key}:refresh`, () => this.refresh(key, load)).catch(() => undefined);
    }
    return entry.value;
  }

  async invalidate(key: string): Promise<void> {
    await this.store.invalidate(key).catch(() => undefined);
  }

  /** Inside one process, identical requests share the same promise. */
  private once<T>(key: string, run: () => Promise<T>): Promise<T> {
    const current = this.inFlight.get(key) as Promise<T> | undefined;
    if (current) return current;
    const promise = run().finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);
    return promise;
  }

  /**
   * Between processes, whoever takes the lock goes to the database; the others wait a little.
   * They keep trying the lock too: the owner may finish without leaving a value.
   */
  private async fill<T>(key: string, load: () => Promise<T>): Promise<T> {
    const deadline = this.now() + this.options.waitMs;
    while (this.now() < deadline) {
      const lock = await this.store.lock(key, this.options.lockMs).catch(() => 'cache down' as const);
      if (lock === 'cache down') break;
      if (lock) return this.loadAndUnlock(key, lock, load);
      await sleep(25);
      const entry = await this.read<T>(key);
      if (entry) return entry.value;
    }
    return this.loadAndStore(key, load);
  }

  private async refresh<T>(key: string, load: () => Promise<T>): Promise<void> {
    const token = await this.store.lock(key, this.options.lockMs);
    if (token) await this.loadAndUnlock(key, token, load);
  }

  /** Only who took the lock gives it back, also when the load fails. */
  private async loadAndUnlock<T>(key: string, token: string, load: () => Promise<T>): Promise<T> {
    try {
      return await this.loadAndStore(key, load);
    } finally {
      await this.store.unlock(key, token).catch(() => undefined);
    }
  }

  private async loadAndStore<T>(key: string, load: () => Promise<T>): Promise<T> {
    // Read before the load: if the product changes in the middle, this value is already old.
    const version = await this.store.version(key).catch(() => null);
    const value = await load();
    if (version !== null) {
      const entry: Entry<T> = { value, freshUntil: this.now() + this.options.freshMs };
      const ttl = this.options.freshMs + this.options.staleMs;
      await this.store.set(key, JSON.stringify(entry), ttl, version).catch(() => undefined);
    }
    return value;
  }

  /** Cache out of the air counts as empty: the page still opens, straight from the database. */
  private async read<T>(key: string): Promise<Entry<T> | null> {
    const raw = await this.store.get(key).catch(() => null);
    return raw ? (JSON.parse(raw) as Entry<T>) : null;
  }
}

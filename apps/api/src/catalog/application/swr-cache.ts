/** What the cache needs from the outside. Redis in production, memory in tests. */
export interface CacheStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlMs: number): Promise<void>;
  delete(key: string): Promise<void>;
  /** Returns true for only one caller until the lock expires. */
  lock(key: string, ttlMs: number): Promise<boolean>;
  unlock(key: string): Promise<void>;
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
      void this.once(key, () => this.refresh(key, load)).catch(() => undefined);
    }
    return entry.value;
  }

  async invalidate(key: string): Promise<void> {
    await this.store.delete(key).catch(() => undefined);
  }

  /** Inside one process, identical requests share the same promise. */
  private once<T>(key: string, run: () => Promise<T>): Promise<T> {
    const current = this.inFlight.get(key) as Promise<T> | undefined;
    if (current) return current;
    const promise = run().finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);
    return promise;
  }

  /** Between processes, whoever takes the lock goes to the database; the others wait a little. */
  private async fill<T>(key: string, load: () => Promise<T>): Promise<T> {
    const locked = await this.store.lock(key, this.options.lockMs).catch(() => true);
    if (!locked) {
      const deadline = this.now() + this.options.waitMs;
      while (this.now() < deadline) {
        await sleep(25);
        const entry = await this.read<T>(key);
        if (entry) return entry.value;
      }
    }
    return this.loadAndStore(key, load);
  }

  private async refresh<T>(key: string, load: () => Promise<T>): Promise<void> {
    if (await this.store.lock(key, this.options.lockMs)) await this.loadAndStore(key, load);
  }

  private async loadAndStore<T>(key: string, load: () => Promise<T>): Promise<T> {
    const value = await load();
    const entry: Entry<T> = { value, freshUntil: this.now() + this.options.freshMs };
    await this.store
      .set(key, JSON.stringify(entry), this.options.freshMs + this.options.staleMs)
      .then(() => this.store.unlock(key))
      .catch(() => undefined);
    return value;
  }

  /** Cache out of the air counts as empty: the page still opens, straight from the database. */
  private async read<T>(key: string): Promise<Entry<T> | null> {
    const raw = await this.store.get(key).catch(() => null);
    return raw ? (JSON.parse(raw) as Entry<T>) : null;
  }
}

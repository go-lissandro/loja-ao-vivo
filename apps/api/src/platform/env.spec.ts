import { describe, expect, it } from 'vitest';
import { loadEnv } from './env';

const valid = {
  DATABASE_URL: 'postgresql://x',
  REDIS_URL: 'redis://x',
  JWT_SECRET: 'a'.repeat(32),
  WEBHOOK_SECRET: 'b'.repeat(32),
};

describe('loadEnv', () => {
  it('fills the defaults', () => expect(loadEnv(valid)).toMatchObject({ PORT: 4000, CATALOG_CACHE: 'on' }));
  it('refuses a short secret', () => expect(() => loadEnv({ ...valid, JWT_SECRET: 'short' })).toThrow('JWT_SECRET'));
  it('refuses the example secrets in production', () =>
    expect(() => loadEnv({ ...valid, NODE_ENV: 'production', JWT_SECRET: `dev-only-${'x'.repeat(32)}` })).toThrow('produção'));
});

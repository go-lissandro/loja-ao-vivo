import { defineConfig } from '@playwright/test';

/** Needs the store running (API, worker and web). See "Testes" in the README. */
export default defineConfig({
  testDir: 'e2e',
  workers: 1, // The cases share the same stock.
  retries: 0,
  use: { baseURL: process.env.WEB_URL ?? 'http://localhost:3000', trace: 'retain-on-failure' },
});

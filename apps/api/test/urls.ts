export const testUrls = {
  database: process.env.TEST_DATABASE_URL ?? 'postgresql://loja:loja@localhost:5432/loja_test?schema=public',
  redis: process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15',
};

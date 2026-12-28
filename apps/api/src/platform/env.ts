import { existsSync } from 'node:fs';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL: z.coerce.number().int().positive().default(10),
  REDIS_URL: z.string().min(1),
  PORT: z.coerce.number().int().default(4000),
  JWT_SECRET: z.string().min(32),
  WEBHOOK_SECRET: z.string().min(32),
  LOG_LEVEL: z.string().default('info'),
  ERP_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
  ERP_LOST_REPLY_RATE: z.coerce.number().min(0).max(1).default(0),
  ERP_LATENCY_MS: z.coerce.number().int().min(0).default(0),
  LIVE_HEARTBEAT_MS: z.coerce.number().int().positive().default(15_000),
  CATALOG_CACHE: z.enum(['on', 'off']).default('on'),
});
export type Env = z.infer<typeof EnvSchema>;
export const ENV = Symbol('ENV');

/** Fails at boot with the name of what is wrong, instead of failing later in a request. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (source === process.env && existsSync('.env')) process.loadEnvFile('.env');
  const env = EnvSchema.parse(source);
  if (env.NODE_ENV === 'production' && `${env.JWT_SECRET}${env.WEBHOOK_SECRET}`.includes('dev-only')) {
    throw new Error('Segredo de desenvolvimento não pode ir para produção.');
  }
  return env;
}

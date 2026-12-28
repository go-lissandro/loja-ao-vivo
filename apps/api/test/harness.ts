import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import type { INestApplicationContext } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Redis } from 'ioredis';
import request from 'supertest';
import { seed } from '../prisma/seed-data';
import { createApp } from '../src/create-app';
import { PrismaService } from '../src/platform/prisma.service';
import { testUrls } from './urls';

Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: testUrls.database,
  REDIS_URL: testUrls.redis,
  JWT_SECRET: 'test-secret-with-more-than-32-characters',
  WEBHOOK_SECRET: 'test-webhook-with-more-than-32-chars',
  LOG_LEVEL: 'silent',
  LIVE_HEARTBEAT_MS: '300',
  ERP_FAILURE_RATE: '0',
  ERP_LOST_REPLY_RATE: '0',
  ERP_LATENCY_MS: '0',
});

export type Harness = Awaited<ReturnType<typeof startApp>>;

export async function startApp() {
  const redis = new Redis(testUrls.redis);
  await redis.flushdb();
  const app: NestExpressApplication = await createApp();
  await app.listen(0);
  const prisma = app.get(PrismaService);
  const http = request(app.getHttpServer());
  const prices = new Map<string, number>();
  type Items = { productId: string; quantity: number }[];
  const total = (items: Items) => items.reduce((sum, i) => sum + (prices.get(i.productId) ?? 0) * i.quantity, 0);

  return {
    app, prisma, redis, http,
    async reset() {
      await prisma.$executeRaw`TRUNCATE "OutboxEvent", "WebhookEvent", "ErpSalesOrder", "Order", "Product", "User" CASCADE`;
      await redis.flushdb();
      await seed(prisma);
      prices.clear();
      for (const p of await prisma.product.findMany()) prices.set(p.id, p.priceCents);
    },
    async login(email: string): Promise<string> {
      const res = await http.post('/session').send({ email, password: 'demo1234' }).expect(200);
      return String(res.headers['set-cookie']?.[0]).split(';')[0] ?? '';
    },
    async product(slug = 'camomila-do-campo') {
      return prisma.product.findUniqueOrThrow({ where: { slug } });
    },
    buy(cookie: string, productId: string, quantity = 1, key: string = randomUUID()) {
      return this.buyCart(cookie, [{ productId, quantity }], key);
    },
    buyCart(cookie: string, items: Items, key: string = randomUUID()) {
      return http.post('/orders').set('Cookie', cookie).set('Idempotency-Key', key).send({ items, totalCents: total(items) });
    },
    async stop() {
      await app.close();
      redis.disconnect();
    },
  };
}

/** The worker is loaded late so it reads the ERP behaviour that the test chose. */
export async function startWorker(erp: Partial<Record<'ERP_FAILURE_RATE' | 'ERP_LOST_REPLY_RATE', string>> = {}): Promise<INestApplicationContext> {
  Object.assign(process.env, { ERP_FAILURE_RATE: '0', ERP_LOST_REPLY_RATE: '0' }, erp);
  const { WorkerModule } = await import('../src/worker.module');
  return NestFactory.createApplicationContext(WorkerModule, { logger: false });
}

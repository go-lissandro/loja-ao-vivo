import { get, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplicationContext } from '@nestjs/common';
import { Queue } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sweeper } from '../src/integration/infra/sweeper';
import { sign } from '../src/marketplace/application/signature';
import { type Harness, startApp, startWorker } from './harness';

const FIVE_MINUTES = 5 * 60_000;
let h: Harness;
let worker: INestApplicationContext | undefined;
beforeAll(async () => {
  h = await startApp();
});
beforeEach(() => h.reset());
afterEach(async () => {
  vi.restoreAllMocks();
  await worker?.close();
  worker = undefined;
});
afterAll(() => h.stop());

const eventually = (check: () => Promise<void> | void) => vi.waitFor(check, { timeout: 15_000, interval: 50 });
async function placeOrder(): Promise<string> {
  const res = await h.buy(await h.login('ana@loja.test'), (await h.product()).id).expect(201);
  return (res.body as { id: string }).id;
}

describe('R12 stuck order', () => {
  it('returns to the queue by itself after Redis lost everything', async () => {
    const id = await placeOrder();
    await h.prisma.outboxEvent.updateMany({ data: { publishedAt: new Date() } }); // Was sent, and Redis lost it.
    const sweeper = new Sweeper(h.prisma);
    expect(await sweeper.sweep(FIVE_MINUTES)).toBe(0); // Too recent: may still be in the queue.
    await h.prisma.order.update({ where: { id }, data: { announcedAt: new Date(Date.now() - FIVE_MINUTES - 1) } });
    const swept = await Promise.all([sweeper.sweep(FIVE_MINUTES), sweeper.sweep(FIVE_MINUTES)]);
    expect(swept[0] + swept[1]).toBe(1); // Two workers do not announce it twice.
    worker = await startWorker();
    await eventually(async () => expect((await h.prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe('INTEGRATED'));
  });
});

describe('R13 marketplace notice', () => {
  it('is redone until it becomes an order, and then never again', async () => {
    const body = JSON.stringify({ eventId: 'e1', orderId: 'MKT-9', state: 'ready-for-handling' });
    await h.http.post('/webhooks/marketplace').set('Content-Type', 'application/json')
      .set('x-signature', sign(body, 'test-webhook-with-more-than-32-chars')).send(body).expect(202);
    const past = new Date(Date.now() - FIVE_MINUTES - 1);
    await h.prisma.outboxEvent.updateMany({ data: { publishedAt: past } }); // All the attempts failed.
    await h.prisma.webhookEvent.updateMany({ data: { announcedAt: past } });
    expect(await new Sweeper(h.prisma).sweep(FIVE_MINUTES)).toBe(1);
    worker = await startWorker();
    await eventually(async () => expect(await h.prisma.order.count({ where: { channel: 'MARKETPLACE', status: 'INTEGRATED' } })).toBe(1));
    await h.prisma.webhookEvent.updateMany({ data: { announcedAt: past } });
    expect(await new Sweeper(h.prisma).sweep(FIVE_MINUTES)).toBe(0);
  });
});

describe('busy database', () => {
  it('asks to try again instead of answering "internal error"', async () => {
    const { id } = await h.product();
    const cookie = await h.login('ana@loja.test');
    vi.spyOn(h.prisma, '$transaction').mockRejectedValue(Object.assign(new Error('pool'), { code: 'P2028' }));
    const res = await h.buy(cookie, id);
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ code: 'BUSY' });
  });
});

describe('R15 login flood', () => {
  it('limits one address even when each e-mail is different', async () => {
    const attempt = (i: number) => h.http.post('/session').send({ email: `x${i}@loja.test`, password: 'x' });
    const results = await Promise.all(Array.from({ length: 80 }, (_, i) => attempt(i)));
    expect(results.filter((r) => r.status === 401).length).toBeLessThanOrEqual(60);
    expect(results.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(20);
  });
});

describe('R15 password guessing', () => {
  it('stops at the account even when the address changes every time', async () => {
    const attempt = (i: number, password: string) =>
      h.http.post('/session').set('x-forwarded-for', `203.0.113.${i}`).send({ email: 'ana@loja.test', password });
    for (let i = 0; i < 10; i++) await attempt(i, 'wrong').expect(401);
    await attempt(99, 'wrong').expect(429);
  });

  it('forgives the wrong attempts after the right password', async () => {
    const attempt = (password: string) => h.http.post('/session').send({ email: 'ana@loja.test', password });
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 8; i++) await attempt('wrong').expect(401);
      await attempt('demo1234').expect(200);
    }
  });
});

describe('R17 lost live notice', () => {
  it('still reaches the page', async () => {
    const id = await placeOrder();
    const page = await openLive(h, id);
    await eventually(() => expect(page.received()).toContain('"RECEIVED"'));
    await h.prisma.order.update({ where: { id }, data: { status: 'INTEGRATED', erpReference: 'ERP-1' } }); // Nobody was told.
    await eventually(() => expect(page.received()).toContain('"INTEGRATED"'));
    page.close();
  });
});

describe('R18 panel without Redis', () => {
  it('shows the orders and says that the queue is unavailable', async () => {
    await placeOrder();
    const cookie = await h.login('equipe@loja.test');
    vi.spyOn(h.app.get(Queue), 'getJobCounts').mockReturnValue(new Promise(() => undefined));
    const res = await h.http.get('/admin/overview').set('Cookie', cookie).expect(200);
    expect(res.body).toMatchObject({ orders: { RECEIVED: 1 }, queue: null });
  });
});

describe('strange input', () => {
  it('never becomes an internal error', async () => {
    const cookie = await h.login('equipe@loja.test');
    const { id } = await h.product();
    expect((await h.buy(cookie, '\u0000')).status).toBe(400);
    await h.http.get('/orders/%00').set('Cookie', cookie).expect(404);
    await h.http.post('/admin/orders/%00/retry').set('Cookie', cookie).expect(404);
    await h.http.patch(`/admin/products/${id}`).set('Cookie', cookie).send({ priceCents: 100_000_000 }).expect(400);
  });
});

describe('R14 shutdown', () => {
  it('ends in time with a live page open', async () => {
    const other = await startApp();
    await other.reset();
    const res = await other.buy(await other.login('ana@loja.test'), (await other.product()).id).expect(201);
    const page = await openLive(other, (res.body as { id: string }).id);
    await eventually(() => expect(page.received()).toContain('"RECEIVED"'));
    const start = Date.now();
    await other.stop();
    expect(Date.now() - start).toBeLessThan(5_000);
    page.close();
  });
});

async function openLive(harness: Harness, id: string) {
  const { port } = harness.app.getHttpServer().address() as AddressInfo;
  const cookie = await harness.login('ana@loja.test');
  let text = '';
  const onResponse = (res: IncomingMessage) => {
    res.on('data', (chunk: Buffer) => {
      text += chunk.toString();
    });
    res.on('error', () => undefined);
  };
  const req = get({ port, path: `/orders/${id}/events`, headers: { cookie } }, onResponse);
  req.on('error', () => undefined);
  return { received: () => text, close: () => req.destroy() };
}

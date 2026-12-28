import { get } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplicationContext } from '@nestjs/common';
import { Queue } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntegrateOrderUseCase } from '../src/integration/application/integrate-order.usecase';
import { JOB_OPTIONS, QUEUE_NAME } from '../src/integration/infra/integration-queue';
import { OutboxRelay } from '../src/integration/infra/outbox-relay';
import { PrismaIntegrationOrders } from '../src/integration/infra/prisma-integration-orders';
import { SimulatedErpGateway } from '../src/integration/infra/simulated-erp.gateway';
import { sign } from '../src/marketplace/application/signature';
import { type Harness, startApp, startWorker } from './harness';

let h: Harness;
let worker: INestApplicationContext | undefined;
const original = { ...JOB_OPTIONS };
beforeAll(async () => {
  h = await startApp();
});
beforeEach(async () => {
  Object.assign(JOB_OPTIONS, { attempts: 3, backoff: { type: 'fixed', delay: 20 } });
  await h.reset();
});
afterEach(async () => {
  await worker?.close();
  worker = undefined;
});
afterAll(async () => {
  Object.assign(JOB_OPTIONS, original);
  await h.stop();
});

const eventually = (check: () => Promise<void>) => vi.waitFor(check, { timeout: 15_000, interval: 50 });
const statusOf = async (id: string) => (await h.prisma.order.findUniqueOrThrow({ where: { id } })).status;
async function placeOrder(): Promise<string> {
  const res = await h.buy(await h.login('ana@loja.test'), (await h.product()).id).expect(201);
  return (res.body as { id: string }).id;
}

describe('R6 ERP down', () => {
  it('accepts the purchase without the worker and integrates when it comes back', async () => {
    const id = await placeOrder();
    expect(await statusOf(id)).toBe('RECEIVED');
    worker = await startWorker();
    await eventually(async () => expect(await statusOf(id)).toBe('INTEGRATED'));
  });

  it('parks the order after the last attempt, and the team can retry it', async () => {
    worker = await startWorker({ ERP_FAILURE_RATE: '1' });
    const id = await placeOrder();
    await eventually(async () => expect(await statusOf(id)).toBe('NEEDS_ATTENTION'));
    await worker.close();

    const admin = await h.login('equipe@loja.test');
    const clicks = await Promise.all([1, 2].map(() => h.http.post(`/admin/orders/${id}/retry`).set('Cookie', admin)));
    expect(new Set(clicks.map((c) => c.status))).toEqual(new Set([202, 409]));
    worker = await startWorker();
    await eventually(async () => expect(await statusOf(id)).toBe('INTEGRATED'));
  });
});

describe('R7 repeated delivery', () => {
  it('keeps one sales order when the ERP saves but the answer is lost', async () => {
    const id = await placeOrder();
    const replies = [1, 0, 1, 1]; // 1st: works, answer lost. 2nd: works.
    const erp = new SimulatedErpGateway(h.prisma, { failureRate: 0.5, lostReplyRate: 0.5, latencyMs: 0 }, () => replies.shift() ?? 1);
    const integrate = new IntegrateOrderUseCase(new PrismaIntegrationOrders(h.prisma), erp, { orderChanged: () => Promise.resolve() });
    await expect(integrate.execute(id)).rejects.toThrow('não respondeu');
    await integrate.execute(id);
    await integrate.execute(id);
    expect(await h.prisma.erpSalesOrder.count()).toBe(1);
    expect(await statusOf(id)).toBe('INTEGRATED');
  });

  it('moves each event to the queue once, even with two relays', async () => {
    const queue = new Queue(QUEUE_NAME, { connection: { url: process.env.REDIS_URL ?? '' } });
    await h.prisma.outboxEvent.createMany({
      data: Array.from({ length: 50 }, (_, i) => ({ type: 'order.placed', payload: { orderId: `o${i}` } })),
    });
    const moved = await Promise.all([new OutboxRelay(h.prisma, queue).flush(), new OutboxRelay(h.prisma, queue).flush()]);
    expect(moved[0] + moved[1]).toBe(50);
    expect(await queue.getWaitingCount()).toBe(50);
    await queue.close();
  });
});

describe('R8 marketplace webhook', () => {
  const secret = 'test-webhook-with-more-than-32-chars';
  const send = (event: object, signature?: string) => {
    const body = JSON.stringify(event);
    return h.http.post('/webhooks/marketplace').set('Content-Type', 'application/json')
      .set('x-signature', signature ?? sign(body, secret)).send(body);
  };
  const event = { eventId: 'evt-1', orderId: 'MKT-1', state: 'ready-for-handling' };

  it('creates one order for the same event delivered 5 times', async () => {
    const { stock } = await h.product();
    const answers = await Promise.all(Array.from({ length: 5 }, () => send(event)));
    expect(answers.every((a) => a.status === 202)).toBe(true);
    await send({ ...event, eventId: 'evt-2' }).expect(202); // Another event about the same order.
    worker = await startWorker();
    await eventually(async () => {
      const orders = await h.prisma.order.findMany();
      expect(orders).toHaveLength(1);
      expect(orders[0]).toMatchObject({ channel: 'MARKETPLACE', status: 'INTEGRATED' });
    });
    expect((await h.product()).stock).toBe(stock - 1);
  });

  it('records the sale without stock and releases it when stock arrives', async () => {
    const { id } = await h.product();
    await h.prisma.product.update({ where: { id }, data: { stock: 0 } });
    await send(event).expect(202);
    worker = await startWorker();
    await eventually(async () =>
      expect(await h.prisma.order.findFirst()).toMatchObject({ status: 'NEEDS_ATTENTION', attentionReason: 'OUT_OF_STOCK' }));
    const order = await h.prisma.order.findFirstOrThrow();
    const admin = await h.login('equipe@loja.test');
    const retry = () => h.http.post(`/admin/orders/${order.id}/retry`).set('Cookie', admin);
    await retry().expect(409);
    await h.prisma.product.update({ where: { id }, data: { stock: 5 } });
    await retry().expect(202);
    await eventually(async () => expect(await statusOf(order.id)).toBe('INTEGRATED'));
    expect((await h.product()).stock).toBe(4);
  });

  it('refuses a bad signature and ignores states that are not ours', async () => {
    await send(event, 'nope').expect(401);
    await send({ ...event, state: 'canceled' }).expect(202);
    expect(await h.prisma.outboxEvent.count()).toBe(0);
  });
});

describe('R9 live status', () => {
  it('pushes the new status to the open page', async () => {
    const id = await placeOrder();
    const { port } = h.app.getHttpServer().address() as AddressInfo;
    const cookie = await h.login('ana@loja.test');
    let received = '';
    const req = get({ port, path: `/orders/${id}/events`, headers: { cookie } }, (res) => {
      res.on('data', (chunk: Buffer) => (received += chunk.toString()));
    });
    await vi.waitFor(() => expect(received).toContain('"RECEIVED"'), 5_000);
    worker = await startWorker();
    await vi.waitFor(() => expect(received).toContain('"INTEGRATED"'), 10_000);
    req.destroy();
  });
});

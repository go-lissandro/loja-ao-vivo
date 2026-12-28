import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaCheckoutStore } from '../src/checkout/infra/prisma-checkout.store';
import { type Harness, startApp } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await startApp();
});
beforeEach(() => h.reset());
afterAll(() => h.stop());

describe('R1/R2 catalog', () => {
  it('queries the database once for 200 simultaneous readers', async () => {
    const query = vi.spyOn(h.prisma.product, 'findMany');
    const answers = await Promise.all(Array.from({ length: 200 }, () => h.http.get('/products')));
    expect(answers.every((a) => a.status === 200)).toBe(true);
    expect(query).toHaveBeenCalledTimes(1);
    query.mockRestore();
  });

  it('shows the new price right after the team changes it', async () => {
    await h.http.get('/products').expect(200);
    const { id, slug } = await h.product();
    const admin = await h.login('equipe@loja.test');
    await h.http.patch(`/admin/products/${id}`).set('Cookie', admin).send({ priceCents: 100 }).expect(200);
    const res = await h.http.get(`/products/${slug}`).expect(200);
    expect(res.body).toMatchObject({ priceCents: 100 });
  });
});

describe('R3 stock', () => {
  it('sells exactly 10 when 50 people buy 10 units at once', async () => {
    const { id } = await h.product();
    await h.prisma.product.update({ where: { id }, data: { stock: 10 } });
    const ana = await h.login('ana@loja.test');
    const results = await Promise.all(Array.from({ length: 50 }, () => h.buy(ana, id)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(10);
    expect(results.filter((r) => r.status === 409)).toHaveLength(40);
    expect((await h.product()).stock).toBe(0);
    expect(await h.prisma.order.count()).toBe(10);
  });

  it('gives everything back when one of the products is missing', async () => {
    const [a, b] = [await h.product('camomila-do-campo'), await h.product('menta-e-boldo')];
    const ana = await h.login('ana@loja.test');
    await h.http.post('/orders').set('Cookie', ana).set('Idempotency-Key', randomUUID())
      .send({ items: [{ productId: a.id, quantity: 2 }, { productId: b.id, quantity: 9 }] }).expect(409);
    expect((await h.product('camomila-do-campo')).stock).toBe(a.stock);
    expect((await h.product('menta-e-boldo')).stock).toBe(b.stock);
    expect(await h.prisma.order.count()).toBe(0);
    expect(await h.prisma.outboxEvent.count()).toBe(0);
  });

  it('does not deadlock when carts have the same products in opposite order', async () => {
    const [a, b] = [await h.product('camomila-do-campo'), await h.product('hibisco-da-serra')];
    const ana = await h.login('ana@loja.test');
    const cart = (ids: string[]) => h.http.post('/orders').set('Cookie', ana).set('Idempotency-Key', randomUUID())
      .send({ items: ids.map((productId) => ({ productId, quantity: 1 })) });
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) => cart(i % 2 ? [a.id, b.id] : [b.id, a.id])));
    expect(results.every((r) => r.status === 201)).toBe(true);
  });

  it('is protected by the database even if the code is wrong', async () => {
    const { id } = await h.product();
    await expect(h.prisma.product.update({ where: { id }, data: { stock: -1 } })).rejects.toThrow();
  });
});

describe('R4 repeated click', () => {
  it('creates one order for 10 simultaneous requests with the same key', async () => {
    const { id, stock } = await h.product();
    const ana = await h.login('ana@loja.test');
    const key = randomUUID();
    const results = await Promise.all(Array.from({ length: 10 }, () => h.buy(ana, id, 1, key)));
    expect(new Set(results.map((r) => (r.body as { id: string }).id)).size).toBe(1);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 200)).toHaveLength(9);
    expect((await h.product()).stock).toBe(stock - 1);
  });

  it('refuses the same key for a different purchase', async () => {
    const { id } = await h.product();
    const ana = await h.login('ana@loja.test');
    const key = randomUUID();
    await h.buy(ana, id, 1, key).expect(201);
    await h.buy(ana, id, 2, key).expect(422);
  });

  it('does not mix two customers that use the same key', async () => {
    const { id } = await h.product();
    const key = randomUUID();
    await h.buy(await h.login('ana@loja.test'), id, 1, key).expect(201);
    await h.buy(await h.login('bia@loja.test'), id, 1, key).expect(201);
  });

  it('requires the key', async () => {
    const { id } = await h.product();
    await h.http.post('/orders').set('Cookie', await h.login('ana@loja.test'))
      .send({ items: [{ productId: id, quantity: 1 }] }).expect(400);
  });
});

describe('R5 order and event together', () => {
  it('leaves neither when the transaction fails at the end', async () => {
    const store = new PrismaCheckoutStore(h.prisma);
    await expect(
      store.transaction(async (tx) => {
        await tx.createOrder({ id: randomUUID(), channel: 'STORE', userId: null, dedupeKey: 'x', requestHash: 'x', totalCents: 1, lines: [] });
        await tx.announce({ type: 'order.placed', payload: { orderId: 'x' } });
        throw new Error('power cut');
      }),
    ).rejects.toThrow('power cut');
    expect(await h.prisma.order.count()).toBe(0);
    expect(await h.prisma.outboxEvent.count()).toBe(0);
  });
});

describe('R10 access', () => {
  it('answers 404 for the order of another customer, in the page and in the live channel', async () => {
    const { id } = await h.product();
    const order = await h.buy(await h.login('ana@loja.test'), id).expect(201);
    const path = `/orders/${(order.body as { id: string }).id}`;
    const bia = await h.login('bia@loja.test');
    await h.http.get(path).set('Cookie', bia).expect(404);
    await h.http.get(`${path}/events`).set('Cookie', bia).expect(404);
    expect((await h.http.get('/orders').set('Cookie', bia).expect(200)).body).toEqual([]);
    await h.http.get(path).set('Cookie', await h.login('equipe@loja.test')).expect(200);
  });

  it('keeps customers out of the team area and strangers out of everything', async () => {
    await h.http.get('/admin/overview').set('Cookie', await h.login('ana@loja.test')).expect(403);
    for (const path of ['/orders', '/admin/overview', '/admin/orders', '/session']) await h.http.get(path).expect(401);
    await h.http.get('/orders').set('Cookie', 'loja_session=fake').expect(401);
  });

  it('slows down password guessing', async () => {
    const attempt = () => h.http.post('/session').send({ email: 'ana@loja.test', password: 'wrong' });
    for (let i = 0; i < 10; i++) await attempt().expect(401);
    await attempt().expect(429);
  });
});

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Harness, startApp } from './harness';

const UUID = '00000000-0000-4000-8000-000000000000';
let h: Harness;
beforeAll(async () => {
  h = await startApp();
});
beforeEach(() => h.reset());
afterAll(() => h.stop());

describe('what the client sees when something goes wrong', () => {
  it('hides the internal detail of an unexpected error', async () => {
    const broken = vi.spyOn(h.prisma.product, 'findMany').mockRejectedValue(new Error('password=123 host=10.0.0.1'));
    const res = await h.http.get('/products').expect(500);
    expect(res.body).toEqual({ code: 'INTERNAL', message: 'Algo falhou do nosso lado. Tente de novo.' });
    broken.mockRestore();
  });

  it.each([
    ['no items', { items: [], totalCents: 1 }],
    ['zero units', { items: [{ productId: UUID, quantity: 0 }], totalCents: 1 }],
    ['half unit', { items: [{ productId: UUID, quantity: 1.5 }], totalCents: 1 }],
    ['too many units', { items: [{ productId: UUID, quantity: 11 }], totalCents: 1 }],
    ['same product twice', { items: [{ productId: UUID, quantity: 1 }, { productId: UUID, quantity: 1 }], totalCents: 1 }],
    ['a strange product id', { items: [{ productId: 'x', quantity: 1 }], totalCents: 1 }],
    ['no body', undefined],
  ])('refuses an order with %s', async (_, body) => {
    const cookie = await h.login('ana@loja.test');
    const res = await h.http.post('/orders').set('Cookie', cookie).set('Idempotency-Key', randomUUID()).send(body);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('answers 404 for what does not exist', async () => {
    await h.http.get('/products/nope').expect(404);
    await h.http.get('/nope').expect(404);
    await h.buy(await h.login('ana@loja.test'), randomUUID()).expect(404);
    const team = await h.login('equipe@loja.test');
    await h.http.patch('/admin/products/nope').set('Cookie', team).send({ stock: 1 }).expect(404);
    await h.http.post('/admin/orders/nope/retry').set('Cookie', team).expect(404);
  });
});

describe('session', () => {
  it('is out of reach of scripts and other sites, and ends on logout', async () => {
    const res = await h.http.post('/session').send({ email: 'ana@loja.test', password: 'demo1234' }).expect(200);
    expect(res.headers['set-cookie']?.[0]).toMatch(/HttpOnly.*SameSite=Lax/);
    const out = await h.http.post('/session/logout').expect(204);
    expect(out.headers['set-cookie']?.[0]).toContain('loja_session=;');
  });

  it('gives the same answer for a wrong password and an unknown e-mail', async () => {
    const wrong = await h.http.post('/session').send({ email: 'ana@loja.test', password: 'x' }).expect(401);
    const unknown = await h.http.post('/session').send({ email: 'nobody@loja.test', password: 'x' }).expect(401);
    expect(unknown.body).toEqual(wrong.body);
  });
});

describe('team area', () => {
  it('filters the orders and counts them', async () => {
    const { id } = await h.product();
    await h.buy(await h.login('ana@loja.test'), id).expect(201);
    const team = await h.login('equipe@loja.test');
    const get = (path: string) => h.http.get(path).set('Cookie', team);
    expect((await get('/admin/orders?status=RECEIVED').expect(200)).body).toHaveLength(1);
    expect((await get('/admin/orders?status=NEEDS_ATTENTION').expect(200)).body).toHaveLength(0);
    await get('/admin/orders?status=OTHER').expect(400);
    expect((await get('/admin/overview').expect(200)).body).toMatchObject({ orders: { RECEIVED: 1 }, outboxPending: 1 });
  });
});

describe('tracing', () => {
  it('returns the id of the request, and does not accept a strange one', async () => {
    const mine = await h.http.get('/health').set('x-request-id', 'abc-12345678').expect(200);
    expect(mine.headers['x-request-id']).toBe('abc-12345678');
    const strange = await h.http.get('/health').set('x-request-id', '<script>').expect(200);
    expect(strange.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});

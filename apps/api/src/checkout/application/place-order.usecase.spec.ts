import { describe, expect, it, vi } from 'vitest';
import { PlaceOrderUseCase } from './place-order.usecase';
import type { CheckoutStore, CheckoutTransaction, NewOrder } from './ports';

/** One product, in memory: enough to see which steps the use case takes. */
function shop(stock: number) {
  const orders: NewOrder[] = [];
  const state = { stock };
  const tx: CheckoutTransaction = {
    createOrder: vi.fn((order: NewOrder) => {
      if (orders.some((o) => o.dedupeKey === order.dedupeKey)) return Promise.resolve(false);
      orders.push(order);
      return Promise.resolve(true);
    }),
    takeStock: (_, quantity) => {
      if (state.stock < quantity) return Promise.resolve(false);
      state.stock -= quantity;
      return Promise.resolve(true);
    },
    announce: () => Promise.resolve(),
  };
  const transaction = vi.fn();
  const store: CheckoutStore = {
    products: () => Promise.resolve([{ id: 'tea', name: 'Tea', priceCents: 100, stock: state.stock }]),
    transaction: (work) => {
      transaction();
      return work(tx);
    },
    findByDedupeKey: (key) => Promise.resolve(orders.find((o) => o.dedupeKey === key) ?? null),
  };
  return { useCase: new PlaceOrderUseCase(store), transaction, orders };
}
const buy = (idempotencyKey: string, totalCents = 100) => ({
  userId: 'ana', idempotencyKey, totalCents, items: [{ productId: 'tea', quantity: 1 }],
});

describe('PlaceOrderUseCase', () => {
  it('R11: a sold out product is refused without opening a transaction', async () => {
    const { useCase, transaction } = shop(0);
    await expect(useCase.execute(buy('k1'))).rejects.toMatchObject({ code: 'OUT_OF_STOCK' });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('R19: refuses when the total on the screen is not the total of the store', async () => {
    const { useCase, orders } = shop(5);
    await expect(useCase.execute(buy('k1', 90))).rejects.toMatchObject({ code: 'PRICE_CHANGED' });
    expect(orders).toHaveLength(0);
  });

  it('R19: a repeated click after a price change still finds the order', async () => {
    const { useCase } = shop(5);
    const first = await useCase.execute(buy('k1'));
    expect(await useCase.execute(buy('k1', 90))).toEqual({ orderId: first.orderId, created: false });
  });

  it('R11: who bought the last unit and clicks again gets the same order, not "sold out"', async () => {
    const { useCase } = shop(1);
    const first = await useCase.execute(buy('k1'));
    expect(await useCase.execute(buy('k1'))).toEqual({ orderId: first.orderId, created: false });
    await expect(useCase.execute(buy('k2'))).rejects.toMatchObject({ code: 'OUT_OF_STOCK' });
  });
});

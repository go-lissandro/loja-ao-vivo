import { describe, expect, it } from 'vitest';
import { priceOrder } from './order';

const products = [
  { id: 'b', name: 'B', priceCents: 1990 },
  { id: 'a', name: 'A', priceCents: 10 },
];

describe('priceOrder', () => {
  it('adds up in cents and sorts the lines by product', () => {
    const order = priceOrder([{ productId: 'b', quantity: 3 }, { productId: 'a', quantity: 2 }], products);
    expect(order.totalCents).toBe(5990);
    expect(order.lines.map((l) => l.productId)).toEqual(['a', 'b']);
  });

  it('refuses a product that does not exist', () => {
    expect(() => priceOrder([{ productId: 'x', quantity: 1 }], products)).toThrow('não existe');
  });
});

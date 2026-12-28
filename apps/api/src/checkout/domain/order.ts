import { AppError } from '../../platform/app-error';

export type PricedProduct = { id: string; name: string; priceCents: number };
export type OrderLine = { productId: string; name: string; quantity: number; unitPriceCents: number };

/**
 * The price always comes from the database, never from the request.
 * Lines come out sorted by product: every purchase locks rows in the same order, so two
 * purchases with the same products can never wait for each other (deadlock).
 */
export function priceOrder(
  items: { productId: string; quantity: number }[],
  products: PricedProduct[],
): { lines: OrderLine[]; totalCents: number } {
  const byId = new Map(products.map((p) => [p.id, p]));
  const lines = items
    .map(({ productId, quantity }) => {
      const product = byId.get(productId);
      if (!product) throw new AppError('NOT_FOUND', 'Um dos produtos não existe mais');
      return { productId, name: product.name, quantity, unitPriceCents: product.priceCents };
    })
    .sort((a, b) => a.productId.localeCompare(b.productId));
  return { lines, totalCents: lines.reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0) };
}

import { createHash, randomUUID } from 'node:crypto';
import type { PlaceOrderInput } from '@loja/contracts';
import { AppError } from '../../platform/app-error';
import { priceOrder } from '../domain/order';
import type { CheckoutStore } from './ports';

export type PlaceOrderCommand = PlaceOrderInput & { userId: string; idempotencyKey: string };

export class PlaceOrderUseCase {
  constructor(private readonly store: CheckoutStore) {}

  /** `created: false` means a repeated click: same order, nothing new was charged or reserved. */
  async execute(command: PlaceOrderCommand): Promise<{ orderId: string; created: boolean }> {
    const dedupeKey = `store:${command.userId}:${command.idempotencyKey}`;
    const requestHash = hashItems(command.items);

    const products = await this.store.products(command.items.map((i) => i.productId));
    const { lines, totalCents } = priceOrder(command.items, products);

    // Most people in a live arrive after it is over: answer them with a read, without disputing
    // the row. This is only a shortcut. Who decides is takeStock, inside the transaction.
    const missing = lines.find((l) => (products.find((p) => p.id === l.productId)?.stock ?? 0) < l.quantity);
    if (missing) {
      return (await this.repeated(dedupeKey, requestHash)) ?? soldOut(missing.name);
    }

    if (totalCents !== command.totalCents) {
      return (await this.repeated(dedupeKey, requestHash)) ?? priceChanged();
    }

    const orderId = await this.store.transaction(async (tx) => {
      const id = randomUUID();

      const isNew = await tx.createOrder({
        id, channel: 'STORE', userId: command.userId, dedupeKey, requestHash, totalCents, lines,
      });
      if (!isNew) return null;
      await tx.announce({ type: 'order.placed', payload: { orderId: id } });

      // Stock goes last on purpose: in a live everyone wants the same row, so it stays locked
      // only from here to the commit.
      for (const line of lines) {
        if (!(await tx.takeStock(line.productId, line.quantity))) soldOut(line.name);
      }
      return id;
    });

    if (orderId) return { orderId, created: true };

    const repeated = await this.repeated(dedupeKey, requestHash);
    if (!repeated) throw new AppError('CONFLICT', 'Não deu para confirmar o pedido. Tente de novo.');
    return repeated;
  }

  private async repeated(dedupeKey: string, requestHash: string) {
    const existing = await this.store.findByDedupeKey(dedupeKey);
    if (!existing) return null;
    if (existing.requestHash !== requestHash) {
      throw new AppError('IDEMPOTENCY_KEY_REUSED', 'Esta chave já foi usada em outro pedido');
    }
    return { orderId: existing.id, created: false };
  }
}

function priceChanged(): never {
  throw new AppError('PRICE_CHANGED', 'O preço mudou. Confira o novo total antes de comprar.');
}

function soldOut(name: string): never {
  throw new AppError('OUT_OF_STOCK', `Acabou o estoque de ${name}`);
}

export function hashItems(items: { productId: string; quantity: number }[]): string {
  const canonical = items.map((i) => `${i.productId}x${i.quantity}`).sort((a, b) => a.localeCompare(b)).join('|');
  return createHash('sha256').update(canonical).digest('hex');
}

import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../../platform/prisma.service';
import { AppError } from '../../platform/app-error';
import type { CheckoutStore, CheckoutTransaction, DomainEvent, NewOrder } from '../application/ports';

class PrismaCheckoutTransaction implements CheckoutTransaction {
  constructor(private readonly tx: Prisma.TransactionClient) {}

  async createOrder(order: NewOrder): Promise<boolean> {
    // ON CONFLICT DO NOTHING: a simultaneous repeat waits for the first one to finish and gets 0 rows.
    const { count } = await this.tx.order.createMany({
      data: [
        {
          id: order.id,
          channel: order.channel,
          userId: order.userId,
          dedupeKey: order.dedupeKey,
          requestHash: order.requestHash,
          totalCents: order.totalCents,
          status: order.attentionReason ? 'NEEDS_ATTENTION' : 'RECEIVED',
          attentionReason: order.attentionReason ?? null,
        },
      ],
      skipDuplicates: true,
    });
    if (count === 0) return false;
    await this.tx.orderItem.createMany({ data: order.lines.map((line) => ({ orderId: order.id, ...line })) });
    return true;
  }

  async takeStock(productId: string, quantity: number): Promise<boolean> {
    // Check and decrement in a single UPDATE. Reading first and writing later is what oversells.
    const { count } = await this.tx.product.updateMany({
      where: { id: productId, stock: { gte: quantity } },
      data: { stock: { decrement: quantity } },
    });
    return count === 1;
  }

  async announce(event: DomainEvent): Promise<void> {
    await this.tx.outboxEvent.create({ data: event });
  }
}

const isPoolExhausted = (error: unknown) => error instanceof Error && 'code' in error && error.code === 'P2028';

export class PrismaCheckoutStore implements CheckoutStore {
  constructor(private readonly prisma: PrismaService) {}

  products(ids: string[]) {
    return this.prisma.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, priceCents: true, stock: true },
    });
  }

  transaction<T>(work: (tx: CheckoutTransaction) => Promise<T>): Promise<T> {
    return this.prisma
      .$transaction((tx) => work(new PrismaCheckoutTransaction(tx)), { maxWait: 10_000, timeout: 10_000 })
      .catch((error: unknown) => {
        // Nothing was saved, and the same key makes trying again safe.
        if (isPoolExhausted(error)) throw new AppError('BUSY', 'Muita gente comprando agora. Tente de novo: seu pedido não será duplicado.');
        throw error;
      });
  }

  findByDedupeKey(dedupeKey: string) {
    return this.prisma.order.findUnique({ where: { dedupeKey }, select: { id: true, requestHash: true } });
  }
}

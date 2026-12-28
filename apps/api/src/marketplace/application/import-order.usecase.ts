import { randomUUID } from 'node:crypto';
import type { CheckoutStore } from '../../checkout/application/ports';
import { hashItems } from '../../checkout/application/place-order.usecase';
import type { OrderLine } from '../../checkout/domain/order';
import { AppError } from '../../platform/app-error';

export interface MarketplaceInbox {
  /** From here on the sweeper stops announcing this order again. */
  markProcessed(orderId: string): Promise<void>;
}

export interface MarketplaceGateway {
  getOrder(orderId: string): Promise<{ id: string; totalCents: number; lines: OrderLine[] }>;
  /** Tells the marketplace that we took the order. Repeatable. */
  startHandling(orderId: string): Promise<void>;
}

/**
 * The webhook only says "order X is ready". The content is fetched here, from the source.
 * This sale already happened outside: without stock it is still recorded, for a person to solve.
 */
export class ImportMarketplaceOrderUseCase {
  constructor(
    private readonly marketplace: MarketplaceGateway,
    private readonly store: CheckoutStore,
    private readonly inbox: MarketplaceInbox,
  ) {}

  async execute(externalId: string): Promise<void> {
    const order = await this.marketplace.getOrder(externalId);
    try {
      await this.save(order, true);
    } catch (error) {
      if (!(error instanceof AppError && error.code === 'OUT_OF_STOCK')) throw error;
      await this.save(order, false);
    }
    await this.marketplace.startHandling(externalId);
    await this.inbox.markProcessed(externalId);
  }

  private save(order: Awaited<ReturnType<MarketplaceGateway['getOrder']>>, hasStock: boolean): Promise<void> {
    const lines = [...order.lines].sort((a, b) => a.productId.localeCompare(b.productId));
    return this.store.transaction(async (tx) => {
      const id = randomUUID();
      const isNew = await tx.createOrder({
        id,
        channel: 'MARKETPLACE',
        userId: null,
        dedupeKey: `marketplace:${order.id}`,
        requestHash: hashItems(lines),
        totalCents: order.totalCents,
        lines,
        ...(hasStock ? {} : { attentionReason: 'OUT_OF_STOCK' }),
      });
      if (!isNew || !hasStock) return;
      await tx.announce({ type: 'order.placed', payload: { orderId: id } });
      for (const line of lines) {
        if (!(await tx.takeStock(line.productId, line.quantity))) {
          throw new AppError('OUT_OF_STOCK', `Sem estoque de ${line.name}`);
        }
      }
    });
  }
}

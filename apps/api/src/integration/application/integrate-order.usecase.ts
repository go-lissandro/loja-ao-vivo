import type { ErpGateway, IntegrationOrders, OrderNotifier } from './ports';

/**
 * The queue delivers "at least once", so this may run twice for the same order.
 * Two things make that harmless: the status check here and the externalId in the ERP.
 */
export class IntegrateOrderUseCase {
  constructor(
    private readonly orders: IntegrationOrders,
    private readonly erp: ErpGateway,
    private readonly notifier: OrderNotifier,
  ) {}

  async execute(orderId: string): Promise<void> {
    const order = await this.orders.find(orderId);
    if (!order || order.status === 'INTEGRATED') return;
    const { reference } = await this.erp.createSalesOrder({ externalId: order.id, totalCents: order.totalCents });
    await this.orders.markIntegrated(order.id, reference);
    await this.notifier.orderChanged(order.id);
  }

  /** Called when the attempts ran out: the order is not lost, it waits for a person. */
  async giveUp(orderId: string): Promise<void> {
    await this.orders.markNeedsAttention(orderId, 'ERP_UNAVAILABLE');
    await this.notifier.orderChanged(orderId);
  }
}

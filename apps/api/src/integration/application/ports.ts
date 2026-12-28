export type OrderToIntegrate = { id: string; totalCents: number; status: 'RECEIVED' | 'INTEGRATED' | 'NEEDS_ATTENTION' };
export type AttentionReason = 'ERP_UNAVAILABLE' | 'OUT_OF_STOCK';

export interface IntegrationOrders {
  find(orderId: string): Promise<OrderToIntegrate | null>;
  markIntegrated(orderId: string, erpReference: string): Promise<void>;
  markNeedsAttention(orderId: string, reason: AttentionReason): Promise<void>;
}

export interface ErpGateway {
  /** Must be repeatable: the same externalId always returns the same sales order. */
  createSalesOrder(order: { externalId: string; totalCents: number }): Promise<{ reference: string }>;
}

export interface OrderNotifier {
  orderChanged(orderId: string): Promise<void>;
}

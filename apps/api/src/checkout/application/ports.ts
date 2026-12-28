import type { OrderLine, PricedProduct } from '../domain/order';

export type NewOrder = {
  id: string;
  channel: 'STORE' | 'MARKETPLACE';
  userId: string | null;
  dedupeKey: string;
  requestHash: string;
  totalCents: number;
  lines: OrderLine[];
  attentionReason?: string;
};

export type DomainEvent =
  | { type: 'order.placed'; payload: { orderId: string } }
  | { type: 'marketplace.order-ready'; payload: { orderId: string } };

/** Everything here happens together or does not happen. */
export interface CheckoutTransaction {
  /** False when an order with the same dedupeKey already exists. */
  createOrder(order: NewOrder): Promise<boolean>;
  /** Atomic: takes the units only if there are enough. */
  takeStock(productId: string, quantity: number): Promise<boolean>;
  announce(event: DomainEvent): Promise<void>;
}

export interface CheckoutStore {
  products(ids: string[]): Promise<(PricedProduct & { stock: number })[]>;
  transaction<T>(work: (tx: CheckoutTransaction) => Promise<T>): Promise<T>;
  findByDedupeKey(key: string): Promise<{ id: string; requestHash: string } | null>;
}

import { z } from 'zod';

/** Money is always an integer number of cents: floats lose cents. */
export const ProductSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  priceCents: z.number().int().positive(),
  stock: z.number().int().nonnegative(),
  tone: z.string(),
});
export type Product = z.infer<typeof ProductSchema>;

export const PlaceOrderSchema = z.object({
  items: z
    .array(z.object({ productId: z.uuid(), quantity: z.number().int().min(1).max(10) }))
    .min(1)
    .max(20)
    .refine((items) => new Set(items.map((i) => i.productId)).size === items.length, 'Produto repetido no pedido'),
  /** The total the customer saw. It is never charged: it only stops a purchase whose price changed. */
  totalCents: z.number().int().nonnegative(),
});
export type PlaceOrderInput = z.infer<typeof PlaceOrderSchema>;

export const OrderStatusSchema = z.enum(['RECEIVED', 'INTEGRATED', 'NEEDS_ATTENTION']);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const OrderSchema = z.object({
  id: z.string(),
  channel: z.enum(['STORE', 'MARKETPLACE']),
  status: OrderStatusSchema,
  totalCents: z.number().int(),
  erpReference: z.string().nullable(),
  attentionReason: z.string().nullable(),
  createdAt: z.string(),
  items: z.array(
    z.object({ productId: z.string(), name: z.string(), quantity: z.number().int(), unitPriceCents: z.number().int() }),
  ),
});
export type Order = z.infer<typeof OrderSchema>;

export const LoginSchema = z.object({ email: z.email().max(200), password: z.string().min(1).max(200) });
export type LoginInput = z.infer<typeof LoginSchema>;

export const SessionSchema = z.object({ id: z.string(), name: z.string(), role: z.enum(['CUSTOMER', 'ADMIN']) });
export type Session = z.infer<typeof SessionSchema>;

export const MarketplaceEventSchema = z.object({
  eventId: z.string().min(1).max(100),
  orderId: z.string().min(1).max(100),
  state: z.string().min(1).max(50),
});
export type MarketplaceEvent = z.infer<typeof MarketplaceEventSchema>;

export const UpdateProductSchema = z
  // 20 products × 10 units × this price still fits in the total (32-bit integer).
  .object({ stock: z.number().int().min(0).max(1_000_000), priceCents: z.number().int().min(1).max(10_000_000) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nada para atualizar');
export type UpdateProductInput = z.infer<typeof UpdateProductSchema>;

export const OverviewSchema = z.object({
  orders: z.record(OrderStatusSchema, z.number()),
  /** Null when Redis does not answer. */
  queue: z.object({ waiting: z.number(), active: z.number(), delayed: z.number(), failed: z.number() }).nullable(),
  outboxPending: z.number(),
});
export type Overview = z.infer<typeof OverviewSchema>;

export type ApiError = { code: string; message: string };

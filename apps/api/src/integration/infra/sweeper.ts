import type { PrismaService } from '../../platform/prisma.service';

/**
 * The safety net below the queue. An order may be forgotten if Redis loses its memory, or if the
 * database is out exactly when the last attempt fails. Whatever the reason, the truth is in the
 * database: what is still unfinished after a while is announced again. Repeating is harmless.
 */
export class Sweeper {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns how many were announced. The UPDATE guarantees that two workers never pick the same. */
  sweep(olderThanMs: number): Promise<number> {
    const now = new Date();
    const limit = new Date(now.getTime() - olderThanMs);
    return this.prisma.$transaction(async (tx) => {
      const orders = await tx.order.updateManyAndReturn({
        where: { status: 'RECEIVED', announcedAt: { lt: limit } },
        data: { announcedAt: now },
        select: { id: true },
      });
      const notices = await tx.webhookEvent.updateManyAndReturn({
        where: { processedAt: null, announcedAt: { lt: limit } },
        data: { announcedAt: now },
        select: { orderId: true },
      });
      const data = [
        ...orders.map(({ id }) => ({ type: 'order.placed', payload: { orderId: id } })),
        ...notices.map(({ orderId }) => ({ type: 'marketplace.order-ready', payload: { orderId } })),
      ];
      if (data.length > 0) await tx.outboxEvent.createMany({ data });
      return data.length;
    });
  }
}

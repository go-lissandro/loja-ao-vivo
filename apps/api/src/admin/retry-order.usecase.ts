import type { PrismaService } from '../platform/prisma.service';
import { AppError } from '../platform/errors';

/** Sends a stopped order back to the queue. One without stock only leaves if there is stock now. */
export class RetryOrderUseCase {
  constructor(private readonly prisma: PrismaService) {}

  execute(id: string): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id }, include: { items: { orderBy: { productId: 'asc' } } } });
      if (!order) throw new AppError('NOT_FOUND', 'Pedido não encontrado');
      // The status in the WHERE makes two clicks on "retry" count as one.
      const { count } = await tx.order.updateMany({
        where: { id, status: 'NEEDS_ATTENTION' },
        data: { status: 'RECEIVED', attentionReason: null, announcedAt: new Date() },
      });
      if (count === 0) throw new AppError('CONFLICT', 'Este pedido não está parado');
      if (order.attentionReason === 'OUT_OF_STOCK') {
        for (const item of order.items) {
          const taken = await tx.product.updateMany({
            where: { id: item.productId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (taken.count === 0) throw new AppError('OUT_OF_STOCK', `Ainda não há estoque de ${item.name}`);
        }
      }
      await tx.outboxEvent.create({ data: { type: 'order.placed', payload: { orderId: id } } });
    });
  }
}

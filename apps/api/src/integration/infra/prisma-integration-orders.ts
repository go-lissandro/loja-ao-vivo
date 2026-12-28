import type { PrismaService } from '../../platform/prisma.service';
import type { AttentionReason, IntegrationOrders } from '../application/ports';

export class PrismaIntegrationOrders implements IntegrationOrders {
  constructor(private readonly prisma: PrismaService) {}

  find(id: string) {
    return this.prisma.order.findUnique({ where: { id }, select: { id: true, totalCents: true, status: true } });
  }

  async markIntegrated(id: string, erpReference: string) {
    await this.prisma.order.update({
      where: { id },
      data: { status: 'INTEGRATED', erpReference, attentionReason: null },
    });
  }

  async markNeedsAttention(id: string, attentionReason: AttentionReason) {
    // Only from RECEIVED: a late failure must not undo an order that already went through.
    await this.prisma.order.updateMany({
      where: { id, status: 'RECEIVED' },
      data: { status: 'NEEDS_ATTENTION', attentionReason },
    });
  }
}

import type { PrismaService } from '../../platform/prisma.service';
import type { MarketplaceInbox } from '../application/import-order.usecase';

export class PrismaMarketplaceInbox implements MarketplaceInbox {
  constructor(private readonly prisma: PrismaService) {}

  async markProcessed(orderId: string): Promise<void> {
    await this.prisma.webhookEvent.updateMany({ where: { orderId, processedAt: null }, data: { processedAt: new Date() } });
  }
}

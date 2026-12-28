import type { PrismaService } from '../../platform/prisma.service';
import type { MarketplaceGateway } from '../application/import-order.usecase';

/** SIMULATED. Every order is one unit of the first product of the store. */
export class SimulatedMarketplaceGateway implements MarketplaceGateway {
  constructor(private readonly prisma: PrismaService) {}

  async getOrder(id: string) {
    const product = await this.prisma.product.findFirstOrThrow({ orderBy: { position: 'asc' } });
    return {
      id,
      totalCents: product.priceCents,
      lines: [{ productId: product.id, name: product.name, quantity: 1, unitPriceCents: product.priceCents }],
    };
  }

  startHandling(): Promise<void> {
    return Promise.resolve();
  }
}

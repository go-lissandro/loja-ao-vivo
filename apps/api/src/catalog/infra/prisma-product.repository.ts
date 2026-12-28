import type { Product, UpdateProductInput } from '@loja/contracts';
import type { PrismaService } from '../../platform/prisma.service';
import type { ProductRepository } from '../application/catalog';

const select = { id: true, slug: true, name: true, description: true, priceCents: true, stock: true, tone: true };

export class PrismaProductRepository implements ProductRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(): Promise<Product[]> {
    return this.prisma.product.findMany({ select, orderBy: { position: 'asc' } });
  }

  async update(id: string, change: UpdateProductInput): Promise<Product | null> {
    const { count } = await this.prisma.product.updateMany({ where: { id }, data: change });
    return count === 0 ? null : this.prisma.product.findUnique({ where: { id }, select });
  }
}

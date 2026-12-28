import type { Product, UpdateProductInput } from '@loja/contracts';
import { AppError } from '../../platform/app-error';
import type { SwrCache } from './swr-cache';

export interface ProductRepository {
  list(): Promise<Product[]>;
  update(id: string, change: UpdateProductInput): Promise<Product | null>;
}

const KEY = 'catalog:v1';

/**
 * The whole storefront is one cached list. The stock shown here may be up to 13 seconds old:
 * that is fine, because the checkout is the one that decides if there is stock.
 */
export class Catalog {
  constructor(
    private readonly products: ProductRepository,
    private readonly cache: SwrCache | null,
  ) {}

  list(): Promise<Product[]> {
    return this.cache ? this.cache.get(KEY, () => this.products.list()) : this.products.list();
  }

  async bySlug(slug: string): Promise<Product> {
    const product = (await this.list()).find((p) => p.slug === slug);
    if (!product) throw new AppError('NOT_FOUND', 'Produto não encontrado');
    return product;
  }

  async update(id: string, change: UpdateProductInput): Promise<Product> {
    const product = await this.products.update(id, change);
    if (!product) throw new AppError('NOT_FOUND', 'Produto não encontrado');
    await this.cache?.invalidate(KEY);
    return product;
  }
}

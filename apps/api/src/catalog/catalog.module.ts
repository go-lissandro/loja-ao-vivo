import { Controller, Get, Inject, Module, Param } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { Public } from '../auth/access';
import { ENV, type Env } from '../platform/env';
import { CACHE_REDIS } from '../platform/platform.module';
import { PrismaService } from '../platform/prisma.service';
import { Catalog } from './application/catalog';
import { SwrCache } from './application/swr-cache';
import { PrismaProductRepository } from './infra/prisma-product.repository';
import { RedisCacheStore } from './infra/redis-cache-store';

@Public()
@Controller('products')
class ProductsController {
  constructor(@Inject(Catalog) private readonly catalog: Catalog) {}

  @Get()
  list() {
    return this.catalog.list();
  }

  @Get(':slug')
  bySlug(@Param('slug') slug: string) {
    return this.catalog.bySlug(slug);
  }
}

@Module({
  controllers: [ProductsController],
  providers: [
    {
      provide: Catalog,
      inject: [PrismaService, CACHE_REDIS, ENV],
      useFactory: (prisma: PrismaService, redis: Redis, env: Env) =>
        new Catalog(
          new PrismaProductRepository(prisma),
          env.CATALOG_CACHE === 'off'
            ? null
            : new SwrCache(new RedisCacheStore(redis), { freshMs: 3_000, staleMs: 600_000, lockMs: 5_000, waitMs: 1_000 }),
        ),
    },
  ],
  exports: [Catalog],
})
export class CatalogModule {}

import { Body, Controller, Get, HttpCode, Inject, Module, type OnApplicationShutdown, Param, Patch, Post, Query } from '@nestjs/common';
import { OrderStatusSchema, type Order, type Overview, UpdateProductSchema } from '@loja/contracts';
import { Queue } from 'bullmq';
import { AdminOnly } from '../auth/access';
import { CatalogModule } from '../catalog/catalog.module';
import { Catalog } from '../catalog/application/catalog';
import { QUEUE_NAME } from '../integration/infra/integration-queue';
import { orderInclude, toOrder } from '../orders/orders.module';
import { ENV, type Env } from '../platform/env';
import { parse } from '../platform/errors';
import { PrismaService } from '../platform/prisma.service';
import { RetryOrderUseCase } from './retry-order.usecase';

@AdminOnly()
@Controller('admin')
class AdminController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Queue) private readonly queue: Queue,
    @Inject(Catalog) private readonly catalog: Catalog,
    @Inject(RetryOrderUseCase) private readonly retryOrder: RetryOrderUseCase,
  ) {}

  @Get('overview')
  async overview(): Promise<Overview> {
    const [byStatus, outboxPending, jobs] = await Promise.all([
      this.prisma.order.groupBy({ by: ['status'], _count: true }),
      this.prisma.outboxEvent.count({ where: { publishedAt: null } }),
      this.queue.getJobCounts('waiting', 'active', 'delayed', 'failed'),
    ]);
    const orders: Overview['orders'] = { RECEIVED: 0, INTEGRATED: 0, NEEDS_ATTENTION: 0 };
    for (const row of byStatus) orders[row.status] = row._count;
    return {
      orders,
      queue: { waiting: jobs.waiting ?? 0, active: jobs.active ?? 0, delayed: jobs.delayed ?? 0, failed: jobs.failed ?? 0 },
      outboxPending,
    };
  }

  @Get('orders')
  async orders(@Query('status') status?: string): Promise<Order[]> {
    const rows = await this.prisma.order.findMany({
      where: status ? { status: parse(OrderStatusSchema, status) } : {},
      include: orderInclude,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map(toOrder);
  }

  @Post('orders/:id/retry')
  @HttpCode(202)
  async retry(@Param('id') id: string) {
    await this.retryOrder.execute(id);
    return { queued: true };
  }

  @Patch('products/:id')
  update(@Param('id') id: string, @Body() body: unknown) {
    return this.catalog.update(id, parse(UpdateProductSchema, body));
  }
}

@Module({
  imports: [CatalogModule],
  controllers: [AdminController],
  providers: [
    { provide: Queue, inject: [ENV], useFactory: (env: Env) => new Queue(QUEUE_NAME, { connection: { url: env.REDIS_URL } }) },
    { provide: RetryOrderUseCase, inject: [PrismaService], useFactory: (p: PrismaService) => new RetryOrderUseCase(p) },
  ],
})
export class AdminModule implements OnApplicationShutdown {
  constructor(@Inject(Queue) private readonly queue: Queue) {}

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}

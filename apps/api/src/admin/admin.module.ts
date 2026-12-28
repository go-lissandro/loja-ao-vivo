import { Body, Controller, Get, HttpCode, Inject, Module, type OnApplicationShutdown, Param, Patch, Post, Query } from '@nestjs/common';
import { OrderStatusSchema, type Order, type Overview, UpdateProductSchema } from '@loja/contracts';
import { Queue } from 'bullmq';
import { setTimeout as sleep } from 'node:timers/promises';
import { AdminOnly } from '../auth/access';
import { CatalogModule } from '../catalog/catalog.module';
import { Catalog } from '../catalog/application/catalog';
import { QUEUE_NAME } from '../integration/infra/integration-queue';
import { orderInclude, toOrder } from '../orders/orders.module';
import { ENV, type Env } from '../platform/env';
import { parse, uuidOr404 } from '../platform/errors';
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
    const [byStatus, outboxPending, queue] = await Promise.all([
      this.prisma.order.groupBy({ by: ['status'], _count: true }),
      this.prisma.outboxEvent.count({ where: { publishedAt: null } }),
      this.queueCounts(),
    ]);
    const orders: Overview['orders'] = { RECEIVED: 0, INTEGRATED: 0, NEEDS_ATTENTION: 0 };
    for (const row of byStatus) orders[row.status] = row._count;
    return {
      orders,
      queue,
      outboxPending,
    };
  }

  /** The panel is most needed when something is out: without Redis it still opens. */
  private queueCounts(): Promise<Overview['queue']> {
    const counts = this.queue
      .getJobCounts('waiting', 'active', 'delayed', 'failed')
      .then(({ waiting = 0, active = 0, delayed = 0, failed = 0 }) => ({ waiting, active, delayed, failed }));
    return Promise.race([counts, sleep(1_000, null, { ref: false })]).catch(() => null);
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
    await this.retryOrder.execute(uuidOr404(id));
    return { queued: true };
  }

  @Patch('products/:id')
  update(@Param('id') id: string, @Body() body: unknown) {
    return this.catalog.update(uuidOr404(id), parse(UpdateProductSchema, body));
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
    await this.queue.disconnect(); // close() would wait forever with Redis out.
  }
}

import { Controller, Get, Inject, type MessageEvent, Module, type OnApplicationShutdown, Param, Sse } from '@nestjs/common';
import type { Order, Session } from '@loja/contracts';
import type { Prisma } from '@prisma/client';
import type { Redis } from 'ioredis';
import { Observable } from 'rxjs';
import { CurrentUser } from '../auth/access';
import { OrderChannel } from '../integration/infra/order-channel';
import { ENV, type Env } from '../platform/env';
import { AppError } from '../platform/app-error';
import { uuidOr404 } from '../platform/errors';
import { PrismaService } from '../platform/prisma.service';
import { createDurableRedis } from '../platform/redis';

export const orderInclude = { items: true } satisfies Prisma.OrderInclude;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    channel: row.channel,
    status: row.status,
    totalCents: row.totalCents,
    erpReference: row.erpReference,
    attentionReason: row.attentionReason,
    createdAt: row.createdAt.toISOString(),
    items: row.items.map(({ productId, name, quantity, unitPriceCents }) => ({ productId, name, quantity, unitPriceCents })),
  };
}

@Controller('orders')
class OrdersController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OrderChannel) private readonly channel: OrderChannel,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get()
  async mine(@CurrentUser() user: Session): Promise<Order[]> {
    const rows = await this.prisma.order.findMany({
      where: { userId: user.id },
      include: orderInclude,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map(toOrder);
  }

  @Get(':id')
  one(@Param('id') id: string, @CurrentUser() user: Session): Promise<Order> {
    return this.visibleOrder(id, user);
  }

  /** Server-Sent Events: the page keeps one connection open instead of asking again and again. */
  @Sse(':id/events')
  async events(@Param('id') id: string, @CurrentUser() user: Session): Promise<Observable<MessageEvent>> {
    await this.visibleOrder(id, user);
    return new Observable<MessageEvent>((client) => {
      const send = () => {
        this.visibleOrder(id, user).then(
          (order) => client.next({ type: 'order', data: order }),
          (error) => client.error(error),
        );
      };
      // Listen first, read after: a change between the two is never missed.
      const stop = this.channel.listen(id, send);
      // Also the safety net: if a notice was lost with Redis out, the page is right at the next beat.
      const heartbeat = setInterval(send, this.env.LIVE_HEARTBEAT_MS);
      send();
      return () => {
        stop();
        clearInterval(heartbeat);
      };
    });
  }

  /**
   * The only door to an order. The owner is part of the query, and someone else's order answers
   * 404 like one that does not exist: 403 would confirm that the id is real.
   */
  private async visibleOrder(id: string, user: Session): Promise<Order> {
    const row = await this.prisma.order.findFirst({
      where: { id: uuidOr404(id), ...(user.role === 'ADMIN' ? {} : { userId: user.id }) },
      include: orderInclude,
    });
    if (!row) throw new AppError('NOT_FOUND', 'Pedido não encontrado');
    return toOrder(row);
  }
}

const SUBSCRIBER = Symbol('SUBSCRIBER');

@Module({
  controllers: [OrdersController],
  providers: [
    { provide: SUBSCRIBER, inject: [ENV], useFactory: (env: Env) => createDurableRedis(env.REDIS_URL) },
    { provide: OrderChannel, inject: [SUBSCRIBER], useFactory: (redis: Redis) => {
      const channel = new OrderChannel(redis);
      channel.open();
      return channel;
    } },
  ],
})
export class OrdersModule implements OnApplicationShutdown {
  constructor(@Inject(SUBSCRIBER) private readonly redis: Redis) {}

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}

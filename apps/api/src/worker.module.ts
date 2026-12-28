import { Inject, Injectable, Logger, Module, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { type Job, Queue, Worker } from 'bullmq';
import type { DomainEvent } from './checkout/application/ports';
import { PrismaCheckoutStore } from './checkout/infra/prisma-checkout.store';
import { IntegrateOrderUseCase } from './integration/application/integrate-order.usecase';
import { type IntegrationJob, QUEUE_NAME } from './integration/infra/integration-queue';
import { RedisOrderNotifier } from './integration/infra/order-channel';
import { OutboxRelay } from './integration/infra/outbox-relay';
import { PrismaIntegrationOrders } from './integration/infra/prisma-integration-orders';
import { Sweeper } from './integration/infra/sweeper';
import { SimulatedErpGateway } from './integration/infra/simulated-erp.gateway';
import { ImportMarketplaceOrderUseCase } from './marketplace/application/import-order.usecase';
import { PrismaMarketplaceInbox } from './marketplace/infra/prisma-marketplace.inbox';
import { SimulatedMarketplaceGateway } from './marketplace/infra/simulated-marketplace.gateway';
import { ENV, type Env } from './platform/env';
import { Logging } from './platform/logging';
import { CACHE_REDIS, PlatformModule } from './platform/platform.module';
import { PrismaService } from './platform/prisma.service';
import type { Redis } from 'ioredis';

const RELAY_INTERVAL_MS = 300;
const SWEEP_INTERVAL_MS = 60_000;
/** Well above the time of all the attempts together, so it never disputes with the queue. */
const STUCK_AFTER_MS = 5 * 60_000;

@Injectable()
export class IntegrationWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(IntegrationWorker.name);
  private readonly queue: Queue;
  private worker?: Worker<IntegrationJob>;
  private timer?: NodeJS.Timeout;
  private sweepTimer?: NodeJS.Timeout;
  private relaying: Promise<void> = Promise.resolve();
  private stopping = false;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(IntegrateOrderUseCase) private readonly integrate: IntegrateOrderUseCase,
    @Inject(ImportMarketplaceOrderUseCase) private readonly importOrder: ImportMarketplaceOrderUseCase,
  ) {
    this.queue = new Queue(QUEUE_NAME, { connection: { url: env.REDIS_URL, maxRetriesPerRequest: 1 } });
    this.queue.on('error', (error) => this.logger.error(error.message));
  }

  onApplicationBootstrap(): void {
    this.worker = new Worker<IntegrationJob>(QUEUE_NAME, (job) => this.process(job), {
      connection: { url: this.env.REDIS_URL, maxRetriesPerRequest: null },
      concurrency: 10, // Also the most that the ERP receives at once, whatever the size of the peak.
    });
    this.worker.on('error', (error) => this.logger.error(error.message));
    this.worker.on('failed', (job, error) => void this.onFailed(job, error));
    this.scheduleRelay(new OutboxRelay(this.prisma, this.queue));
    const sweeper = new Sweeper(this.prisma);
    this.sweepTimer = setInterval(() => {
      sweeper.sweep(STUCK_AFTER_MS).then(
        (count) => count > 0 && this.logger.warn(`${count} pedidos presos voltaram para a fila`),
        (error: unknown) => this.logger.error(error),
      );
    }, SWEEP_INTERVAL_MS);
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    clearTimeout(this.timer);
    clearInterval(this.sweepTimer);
    await this.relaying;
    await this.worker?.close(); // Lets the running jobs finish.
    await this.queue.close();
  }

  private process(job: Job<IntegrationJob>): Promise<void> {
    const type = job.name as DomainEvent['type'];
    switch (type) {
      case 'order.placed':
        return this.integrate.execute(job.data.orderId);
      case 'marketplace.order-ready':
        return this.importOrder.execute(job.data.orderId);
    }
  }

  private async onFailed(job: Job<IntegrationJob> | undefined, error: Error): Promise<void> {
    if (!job) return;
    // BullMQ also gives up on a job whose worker died twice, before using all the attempts.
    const last = job.finishedOn !== undefined || job.attemptsMade >= (job.opts.attempts ?? 1);
    this.logger[last ? 'error' : 'warn']({ jobId: job.id, job: job.name, ...job.data, attempt: job.attemptsMade, last, error: error.message });
    if (last && job.name === 'order.placed') {
      await this.integrate.giveUp(job.data.orderId).catch((e: unknown) => this.logger.error(e));
    }
  }

  private scheduleRelay(relay: OutboxRelay): void {
    this.timer = setTimeout(() => {
      this.relaying = relay
        .flush()
        .then(() => undefined, (error: unknown) => this.logger.error(error))
        .finally(() => {
          if (!this.stopping) this.scheduleRelay(relay);
        });
    }, RELAY_INTERVAL_MS);
  }
}

@Module({
  imports: [Logging, PlatformModule],
  providers: [
    IntegrationWorker,
    {
      provide: IntegrateOrderUseCase,
      inject: [PrismaService, CACHE_REDIS, ENV],
      useFactory: (prisma: PrismaService, redis: Redis, env: Env) =>
        new IntegrateOrderUseCase(
          new PrismaIntegrationOrders(prisma),
          new SimulatedErpGateway(prisma, {
            failureRate: env.ERP_FAILURE_RATE,
            lostReplyRate: env.ERP_LOST_REPLY_RATE,
            latencyMs: env.ERP_LATENCY_MS,
          }),
          new RedisOrderNotifier(redis),
        ),
    },
    {
      provide: ImportMarketplaceOrderUseCase,
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) =>
        new ImportMarketplaceOrderUseCase(
          new SimulatedMarketplaceGateway(prisma),
          new PrismaCheckoutStore(prisma),
          new PrismaMarketplaceInbox(prisma),
        ),
    },
  ],
})
export class WorkerModule {}

import { EventEmitter } from 'node:events';
import type { Redis } from 'ioredis';
import type { OrderNotifier } from '../application/ports';

const CHANNEL = 'order-changed';

/** Worker side: tells every API process that an order changed. */
export class RedisOrderNotifier implements OrderNotifier {
  constructor(private readonly redis: Redis) {}

  async orderChanged(orderId: string): Promise<void> {
    // The order is already saved. If the notice is lost, the page still finds out when it reconnects.
    await this.redis.publish(CHANNEL, orderId).catch(() => undefined);
  }
}

/** API side: ONE Redis connection per process serves all open pages. */
export class OrderChannel {
  private readonly emitter = new EventEmitter().setMaxListeners(0);

  constructor(private readonly redis: Redis) {}

  /** ioredis subscribes again by itself when the connection comes back. */
  open(): void {
    this.redis.on('message', (_channel, orderId) => this.emitter.emit(orderId));
    this.redis.subscribe(CHANNEL).catch(() => undefined);
  }

  listen(orderId: string, onChange: () => void): () => void {
    this.emitter.on(orderId, onChange);
    return () => this.emitter.off(orderId, onChange);
  }
}

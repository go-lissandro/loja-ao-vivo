import { setTimeout as sleep } from 'node:timers/promises';
import type { PrismaService } from '../../platform/prisma.service';
import type { ErpGateway } from '../application/ports';

export type ErpBehaviour = { failureRate: number; lostReplyRate: number; latencyMs: number };

/**
 * SIMULATED. Misbehaves on purpose, in the two ways that matter:
 * - failure: did not save;
 * - lost reply: saved, but the answer never arrived. This is the one that duplicates orders.
 */
export class SimulatedErpGateway implements ErpGateway {
  constructor(
    private readonly prisma: PrismaService,
    private readonly behaviour: ErpBehaviour,
    private readonly random: () => number = Math.random,
  ) {}

  async createSalesOrder(order: { externalId: string; totalCents: number }): Promise<{ reference: string }> {
    await sleep(this.behaviour.latencyMs);
    if (this.random() < this.behaviour.failureRate) throw new Error('ERP fora do ar');
    await this.prisma.erpSalesOrder.createMany({ data: [order], skipDuplicates: true });
    if (this.random() < this.behaviour.lostReplyRate) throw new Error('ERP não respondeu a tempo');
    const saved = await this.prisma.erpSalesOrder.findUniqueOrThrow({ where: { externalId: order.externalId } });
    return { reference: `ERP-${String(saved.id).padStart(6, '0')}` };
  }
}

import type { Queue } from 'bullmq';
import type { PrismaService } from '../../platform/prisma.service';
import { JOB_OPTIONS } from './integration-queue';

type Row = { id: string; type: string; payload: { orderId: string } };

/**
 * Moves events from the database to the queue. If it dies between the two steps, the event is
 * sent again: the job id is the event id, and the consumers accept repetition.
 */
export class OutboxRelay {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: Queue,
  ) {}

  /** Returns how many events were moved. Several workers can run this together (SKIP LOCKED). */
  flush(batch = 200): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Row[]>`
        SELECT "id", "type", "payload" FROM "OutboxEvent"
        WHERE "publishedAt" IS NULL ORDER BY "createdAt" LIMIT ${batch}
        FOR UPDATE SKIP LOCKED`;
      if (rows.length === 0) return 0;
      await this.queue.addBulk(
        rows.map((row) => ({ name: row.type, data: row.payload, opts: { ...JOB_OPTIONS, jobId: row.id } })),
      );
      await tx.outboxEvent.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { publishedAt: new Date() },
      });
      return rows.length;
    });
  }
}

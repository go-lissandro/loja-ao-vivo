import { Controller, Headers, HttpCode, Inject, Post, type RawBodyRequest, Req } from '@nestjs/common';
import { MarketplaceEventSchema } from '@loja/contracts';
import type { Request } from 'express';
import { Public } from '../auth/access';
import { ENV, type Env } from '../platform/env';
import { AppError } from '../platform/app-error';
import { parse } from '../platform/errors';
import { PrismaService } from '../platform/prisma.service';
import { isSignatureValid } from './application/signature';

const READY = 'ready-for-handling';

/** Public for the session, closed by the signature. */
@Public()
@Controller('webhooks/marketplace')
export class WebhookController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Save and answer. Whoever calls does not wait for our ERP. */
  @Post()
  @HttpCode(202)
  async receive(@Req() req: RawBodyRequest<Request>, @Headers('x-signature') signature: string | undefined) {
    if (!isSignatureValid(signature, req.rawBody?.toString('utf8') ?? '', this.env.WEBHOOK_SECRET)) {
      throw new AppError('INVALID_SIGNATURE', 'Assinatura inválida');
    }
    const event = parse(MarketplaceEventSchema, req.body);
    const isOurs = event.state === READY;
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.webhookEvent.createMany({
        data: [{ ...event, processedAt: isOurs ? null : new Date() }],
        skipDuplicates: true,
      });
      if (count === 0 || !isOurs) return;
      await tx.outboxEvent.create({ data: { type: 'marketplace.order-ready', payload: { orderId: event.orderId } } });
    });
    return { received: true };
  }
}

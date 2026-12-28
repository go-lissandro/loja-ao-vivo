import { Body, Controller, Headers, Inject, Module, Post, Res } from '@nestjs/common';
import { PlaceOrderSchema, type Session } from '@loja/contracts';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser } from '../auth/access';
import { parse } from '../platform/errors';
import { PrismaService } from '../platform/prisma.service';
import { PlaceOrderUseCase } from './application/place-order.usecase';
import { PrismaCheckoutStore } from './infra/prisma-checkout.store';

const KeySchema = z.uuid('Envie o cabeçalho Idempotency-Key com um UUID');

@Controller('orders')
class CheckoutController {
  constructor(@Inject(PlaceOrderUseCase) private readonly placeOrder: PlaceOrderUseCase) {}

  @Post()
  async place(
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
    @CurrentUser() user: Session,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { items } = parse(PlaceOrderSchema, body);
    const result = await this.placeOrder.execute({ items, userId: user.id, idempotencyKey: parse(KeySchema, key) });
    res.status(result.created ? 201 : 200);
    return { id: result.orderId };
  }
}

@Module({
  controllers: [CheckoutController],
  providers: [
    { provide: PrismaCheckoutStore, inject: [PrismaService], useFactory: (p: PrismaService) => new PrismaCheckoutStore(p) },
    {
      provide: PlaceOrderUseCase,
      inject: [PrismaCheckoutStore],
      useFactory: (store: PrismaCheckoutStore) => new PlaceOrderUseCase(store),
    },
  ],
  exports: [PrismaCheckoutStore],
})
export class CheckoutModule {}

import { Controller, Get, Inject, Module } from '@nestjs/common';
import { AdminModule } from './admin/admin.module';
import { Public } from './auth/access';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { CheckoutModule } from './checkout/checkout.module';
import { WebhookController } from './marketplace/webhook.controller';
import { OrdersModule } from './orders/orders.module';
import { Logging } from './platform/logging';
import { PlatformModule } from './platform/platform.module';
import { PrismaService } from './platform/prisma.service';

@Public()
@Controller('health')
class HealthController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Redis is left out on purpose: without it the store still opens and still sells. */
  @Get()
  async check() {
    await this.prisma.$queryRaw`SELECT 1`;
    return { ok: true };
  }
}

@Module({
  imports: [Logging, PlatformModule, AuthModule, CatalogModule, CheckoutModule, OrdersModule, AdminModule],
  controllers: [HealthController, WebhookController],
})
export class AppModule {}

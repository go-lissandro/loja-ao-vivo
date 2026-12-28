import { Body, Controller, Get, HttpCode, Inject, Ip, Module, Post, Res } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { LoginSchema, type Session } from '@loja/contracts';
import type { Response } from 'express';
import type { Redis } from 'ioredis';
import { ENV, type Env } from '../platform/env';
import { AppError, parse } from '../platform/errors';
import { CACHE_REDIS } from '../platform/platform.module';
import { PrismaService } from '../platform/prisma.service';
import { AccessGuard, COOKIE, CurrentUser, Public } from './access';
import { Gate } from './gate';
import { verifyPassword } from './password';

const EIGHT_HOURS = 8 * 60 * 60;
const MAX_PER_ACCOUNT = 10;
const MAX_PER_ADDRESS = 60;
/** Compared when the e-mail does not exist, so both answers take the same time. */
const DECOY = `${'0'.repeat(32)}:${'0'.repeat(64)}`;

@Controller('session')
class SessionController {
  private readonly gate = new Gate(4, 100);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(CACHE_REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @Post()
  @HttpCode(200)
  async login(@Body() body: unknown, @Ip() ip: string, @Res({ passthrough: true }) res: Response): Promise<Session> {
    const { email, password } = parse(LoginSchema, body);
    await this.limit(`address:${ip}`, MAX_PER_ADDRESS);
    await this.limit(`account:${ip}:${email.toLowerCase()}`, MAX_PER_ACCOUNT);
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    const valid = await this.gate.run(() => verifyPassword(password, user?.passwordHash ?? DECOY));
    if (!user || !valid) throw new AppError('UNAUTHENTICATED', 'E-mail ou senha incorretos');

    const session: Session = { id: user.id, name: user.name, role: user.role };
    res.cookie(COOKIE, await this.jwt.signAsync(session), {
      httpOnly: true, // JavaScript on the page cannot read it.
      sameSite: 'lax', // Another site cannot make a purchase with it.
      secure: this.env.NODE_ENV === 'production',
      maxAge: EIGHT_HOURS * 1000,
      path: '/',
    });
    return session;
  }

  @Get()
  current(@CurrentUser() user: Session): Session {
    return { id: user.id, name: user.name, role: user.role };
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie(COOKIE, { path: '/' });
  }

  private async limit(who: string, max: number): Promise<void> {
    const key = `login:${who}`;
    const attempts = await this.redis
      .multi().set(key, 0, 'EX', 60, 'NX').incr(key).exec()
      .then((r) => Number(r?.[1]?.[1] ?? 0))
      .catch(() => 0); // Redis down must not lock everyone out.
    if (attempts > max) throw new AppError('TOO_MANY_ATTEMPTS', 'Muitas tentativas. Espere um minuto.');
  }
}

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.JWT_SECRET,
        signOptions: { expiresIn: EIGHT_HOURS, algorithm: 'HS256' as const },
        verifyOptions: { algorithms: ['HS256' as const] },
      }),
    }),
  ],
  controllers: [SessionController],
  providers: [{ provide: APP_GUARD, useClass: AccessGuard }],
})
export class AuthModule {}

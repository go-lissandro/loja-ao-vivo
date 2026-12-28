import { type CanActivate, createParamDecorator, type ExecutionContext, Inject, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { type Session, SessionSchema } from '@loja/contracts';
import type { Request } from 'express';
import { AppError } from '../platform/app-error';

export const COOKIE = 'loja_session';
type AuthedRequest = Request & { session?: Session };

export const Public = () => SetMetadata('public', true);
export const AdminOnly = () => SetMetadata('admin', true);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): Session => {
  const { session } = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!session) throw new AppError('UNAUTHENTICATED', 'Entre para continuar');
  return session;
});

/** Global: a new route is closed until someone writes @Public() on it. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(JwtService) private readonly jwt: JwtService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>('public', targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const token = (req.cookies as Record<string, string | undefined>)[COOKIE];
    const claims: unknown = token ? await this.jwt.verifyAsync(token).catch(() => null) : null;
    const session = SessionSchema.safeParse(claims);
    if (!session.success) throw new AppError('UNAUTHENTICATED', 'Entre para continuar');
    if (this.reflector.getAllAndOverride<boolean>('admin', targets) && session.data.role !== 'ADMIN') {
      throw new AppError('FORBIDDEN', 'Só a equipe da loja acessa esta área');
    }
    req.session = session.data;
    return true;
  }
}

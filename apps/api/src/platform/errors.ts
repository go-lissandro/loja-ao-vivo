import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { ApiError } from '@loja/contracts';
import type { Response } from 'express';
import { z, ZodError, type ZodType } from 'zod';

export type ErrorCode =
  | 'INVALID_INPUT' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'OUT_OF_STOCK'
  | 'IDEMPOTENCY_KEY_REUSED' | 'INVALID_SIGNATURE' | 'TOO_MANY_ATTEMPTS' | 'CONFLICT' | 'BUSY';

const STATUS: Record<ErrorCode, number> = {
  INVALID_INPUT: 400,
  UNAUTHENTICATED: 401,
  INVALID_SIGNATURE: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  OUT_OF_STOCK: 409,
  CONFLICT: 409,
  IDEMPOTENCY_KEY_REUSED: 422,
  TOO_MANY_ATTEMPTS: 429,
  BUSY: 503,
};

/** Business error. Knows nothing about HTTP: the filter below translates it. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export function parse<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('INVALID_INPUT', result.error.issues[0]?.message ?? 'Dados inválidos');
  return result.data;
}

/** What cannot be an id does not exist. Never let it reach the database. */
export function uuidOr404(id: string): string {
  if (!z.uuid().safeParse(id).success) throw new AppError('NOT_FOUND', 'Não encontrado');
  return id;
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  catch(error: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.translate(error);
    if (res.headersSent) res.end();
    else res.status(status).json(body);
  }

  private translate(error: unknown): { status: number; body: ApiError } {
    if (error instanceof AppError) {
      return { status: STATUS[error.code], body: { code: error.code, message: error.message } };
    }
    if (error instanceof HttpException) {
      return { status: error.getStatus(), body: { code: 'HTTP_ERROR', message: error.message } };
    }
    // The client gets a neutral message; the detail stays in the log.
    this.logger.error(error instanceof ZodError ? error.issues : error);
    return { status: 500, body: { code: 'INTERNAL', message: 'Algo falhou do nosso lado. Tente de novo.' } };
  }
}

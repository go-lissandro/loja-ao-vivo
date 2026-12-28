export type ErrorCode =
  | 'INVALID_INPUT' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'OUT_OF_STOCK'
  | 'IDEMPOTENCY_KEY_REUSED' | 'INVALID_SIGNATURE' | 'TOO_MANY_ATTEMPTS' | 'CONFLICT' | 'BUSY' | 'PRICE_CHANGED';

/** Business error. Knows nothing about HTTP: the filter in errors.ts translates it. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

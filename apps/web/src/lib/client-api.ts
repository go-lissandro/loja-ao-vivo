import type { ApiError } from '@loja/contracts';

export class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function send<T>(path: string, init: { method?: string; body?: unknown; key?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.key) headers['idempotency-key'] = init.key;
  const res = await fetch(`/api${path}`, {
    method: init.method ?? 'GET',
    headers,
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  }).catch(() => {
    throw new RequestError(0, 'OFFLINE', 'Sem conexão. Tente de novo: seu pedido não será duplicado.');
  });
  if (!res.ok) {
    const error = (await res.json().catch(() => null)) as ApiError | null;
    throw new RequestError(res.status, error?.code ?? 'UNKNOWN', error?.message ?? 'Algo falhou. Tente de novo.');
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

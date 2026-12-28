import 'server-only';
import { SessionSchema, type Session } from '@loja/contracts';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import type { ZodType } from 'zod';
import { cache } from 'react';

export const apiUrl = () => process.env.API_URL ?? 'http://localhost:4000';

/** Reads from the API with the session of who is visiting. The answer is checked against the contract. */
export async function read<T>(path: string, schema: ZodType<T>, loginBack?: string): Promise<T> {
  const res = await fetch(`${apiUrl()}${path}`, { headers: { cookie: (await cookies()).toString() }, cache: 'no-store' });
  if (res.status === 401 && loginBack) redirect(`/entrar?volta=${encodeURIComponent(loginBack)}`);
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`API respondeu ${res.status} em ${path}`);
  return schema.parse(await res.json());
}

export const currentSession = cache(async (): Promise<Session | null> => {
  const jar = await cookies();
  if (!jar.has('loja_session')) return null;
  const res = await fetch(`${apiUrl()}/session`, { headers: { cookie: jar.toString() }, cache: 'no-store' }).catch(() => null);
  return res?.ok ? SessionSchema.parse(await res.json()) : null;
});

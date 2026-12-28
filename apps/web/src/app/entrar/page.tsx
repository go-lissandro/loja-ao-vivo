import type { Metadata } from 'next';
import { LoginForm } from '@/components/login-form';
import { safeBack } from '@/lib/format';

export const metadata: Metadata = { title: 'Entrar' };

export default async function LoginPage({ searchParams }: Readonly<{ searchParams: Promise<{ volta?: string | string[] }> }>) {
  const { volta } = await searchParams;
  return <div className="wrap narrow stack"><h1>Entrar</h1><LoginForm back={safeBack(Array.isArray(volta) ? volta[0] : volta)} /></div>;
}

import { OverviewSchema } from '@loja/contracts';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Dashboard } from '@/components/dashboard';
import { currentSession, read } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Painel' };

/** Hiding the page is a courtesy. Who protects the data is the API, on every route. */
export default async function DashboardPage() {
  const session = await currentSession();
  if (!session) redirect('/entrar?volta=/painel');
  if (session.role !== 'ADMIN') notFound();
  return <div className="wrap stack"><h1>Painel</h1><Dashboard initial={await read('/admin/overview', OverviewSchema)} /></div>;
}

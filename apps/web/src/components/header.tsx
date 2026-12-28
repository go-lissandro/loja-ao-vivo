'use client';
import type { Session } from '@loja/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { send } from '@/lib/client-api';

export function Header({ session }: { session: Session | null }) {
  const router = useRouter();
  const count = useCart().items.reduce((sum, i) => sum + i.quantity, 0);
  const label = count === 0 ? 'Carrinho, vazio' : `Carrinho, ${count} ${count === 1 ? 'item' : 'itens'}`;

  async function leave() {
    await send('/session/logout', { method: 'POST' }).catch(() => undefined);
    router.push('/');
    router.refresh();
  }

  return (
    <header className="bar">
      <Link href="/" className="brand">Infusa</Link>
      <nav aria-label="Principal">
        {session?.role === 'ADMIN' && <Link href="/painel">Painel</Link>}
        {session && <Link href="/pedidos">Pedidos</Link>}
        {session ? <button className="plain" onClick={leave}>Sair</button> : <Link href="/entrar">Entrar</Link>}
        <Link href="/carrinho" className="cart" aria-label={label}>Carrinho <b>{count}</b></Link>
      </nav>
    </header>
  );
}

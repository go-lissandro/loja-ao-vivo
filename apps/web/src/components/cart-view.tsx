'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { cart, MAX_PER_ITEM, useCart } from '@/lib/cart';
import { RequestError, send } from '@/lib/client-api';
import { money } from '@/lib/format';
import { Tin } from './tin';

export function CartView({ signedIn }: Readonly<{ signedIn: boolean }>) {
  const { items, key } = useCart();
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  async function buy() {
    setSending(true);
    setError('');
    try {
      // The button locks, but what guarantees a single order is the key: the server recognises it.
      const { id } = await send<{ id: string }>('/orders', {
        method: 'POST',
        key,
        body: { items: items.map(({ productId, quantity }) => ({ productId, quantity })) },
      });
      router.push(`/pedidos/${id}`);
      cart.clear();
    } catch (e) {
      if (e instanceof RequestError && e.status === 401) return router.push('/entrar?volta=/carrinho');
      setError(e instanceof Error ? e.message : 'Algo falhou. Tente de novo.');
      setSending(false);
    }
  }

  if (items.length === 0) {
    return sending
      ? <p role="status">Abrindo seu pedido…</p>
      : <><p>Ainda não tem nada aqui.</p><div><Link className="button" href="/">Escolher um chá</Link></div></>;
  }
  return (
    <>
      <ul className="lines">
        {items.map((item) => (
          <li key={item.productId}>
            <Tin tone={item.tone} name={item.name} />
            <div className="grow">
              <strong>{item.name}</strong>
              <div className="soft">{money(item.priceCents * item.quantity)}</div>
            </div>
            <div className="qty">
              <button className="quiet" aria-label={`Tirar um ${item.name}`} onClick={() => cart.setQuantity(item.productId, item.quantity - 1)}>−</button>
              <output aria-label={`Quantidade de ${item.name}`}>{item.quantity}</output>
              <button className="quiet" aria-label={`Mais um ${item.name}`} disabled={item.quantity >= MAX_PER_ITEM} onClick={() => cart.setQuantity(item.productId, item.quantity + 1)}>+</button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="notice">{error}</p>}
      <div className="row">
        <span className="price">{money(items.reduce((sum, i) => sum + i.priceCents * i.quantity, 0))}</span>
        {signedIn
          ? <button onClick={buy} disabled={sending}>{sending ? 'Enviando…' : 'Comprar'}</button>
          : <Link className="button" href="/entrar?volta=/carrinho">Entrar para comprar</Link>}
      </div>
    </>
  );
}

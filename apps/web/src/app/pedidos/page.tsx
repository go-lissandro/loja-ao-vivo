import { OrderSchema } from '@loja/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { dateTime, money, shortId } from '@/lib/format';
import { STATUS_TEXT } from '@/lib/status';
import { read } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Pedidos' };

export default async function OrdersPage() {
  const orders = await read('/orders', OrderSchema.array(), '/pedidos');
  return (
    <div className="wrap narrow stack">
      <h1>Seus pedidos</h1>
      {orders.length === 0 && <p>Você ainda não comprou nada. <Link href="/">Ver os chás</Link></p>}
      <ul className="lines">
        {orders.map((o) => (
          <li key={o.id}>
            <div className="grow"><Link href={`/pedidos/${o.id}`}><strong>Pedido {shortId(o.id)}</strong></Link><div className="soft">{dateTime(o.createdAt)}</div></div>
            <span>{STATUS_TEXT[o.status].title}</span><span>{money(o.totalCents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

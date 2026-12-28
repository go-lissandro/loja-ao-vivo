import { OrderSchema } from '@loja/contracts';
import type { Metadata } from 'next';
import { LiveStatus } from '@/components/live-status';
import { dateTime, money, shortId } from '@/lib/format';
import { read } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Pedido' };

export default async function OrderPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const order = await read(`/orders/${encodeURIComponent(id)}`, OrderSchema, `/pedidos/${id}`);
  return (
    <div className="wrap narrow stack">
      <div><h1>Pedido {shortId(order.id)}</h1><p className="soft">{dateTime(order.createdAt)}</p></div>
      <LiveStatus initial={order} />
      <ul className="lines">
        {order.items.map((i) => (
          <li key={i.productId}><span className="grow">{i.quantity} × {i.name}</span><span>{money(i.unitPriceCents * i.quantity)}</span></li>
        ))}
      </ul>
      <div className="row"><strong>Total</strong><span className="price">{money(order.totalCents)}</span></div>
    </div>
  );
}

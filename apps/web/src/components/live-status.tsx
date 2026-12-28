'use client';
import { type Order, OrderSchema } from '@loja/contracts';
import { useEffect, useState } from 'react';
import { STATUS_TEXT } from '@/lib/status';

export function LiveStatus({ initial }: Readonly<{ initial: Order }>) {
  const [order, setOrder] = useState(initial);
  const done = order.status === 'INTEGRATED';

  useEffect(() => {
    if (done) return; // Nothing else will change: free the connection.
    // EventSource reconnects by itself, and the server sends the current status on every connection.
    const source = new EventSource(`/api/orders/${initial.id}/events`);
    source.addEventListener('order', (event: MessageEvent<string>) => {
      const next = OrderSchema.safeParse(JSON.parse(event.data));
      if (next.success) setOrder(next.data);
    });
    return () => source.close();
  }, [initial.id, done]);

  const text = STATUS_TEXT[order.status];
  return (
    <div role="status" className="status" data-status={order.status}>
      <strong>{text.title}</strong>
      <span>{text.detail}</span>
      {order.erpReference && <span>Referência {order.erpReference}</span>}
    </div>
  );
}

'use client';
import { type Order, OrderSchema } from '@loja/contracts';
import { useEffect, useState } from 'react';
import { STATUS_TEXT } from '@/lib/status';

export function LiveStatus({ initial }: Readonly<{ initial: Order }>) {
  const [order, setOrder] = useState(initial);
  const done = order.status === 'INTEGRATED';

  useEffect(() => {
    if (done) return; // Nothing else will change: free the connection.
    let source: EventSource;
    let retry: ReturnType<typeof setTimeout>;
    // The server sends the current status on every connection, so nothing is missed in between.
    const connect = () => {
      source = new EventSource(`/api/orders/${initial.id}/events`);
      source.addEventListener('order', (event: MessageEvent<string>) => {
        const next = OrderSchema.safeParse(JSON.parse(event.data));
        if (next.success) setOrder(next.data);
      });
      source.addEventListener('error', () => {
        // EventSource survives a dropped connection, but gives up for good on an answer like 503.
        // The random part keeps thousands of pages from coming back in the same instant.
        if (source.readyState === EventSource.CLOSED) retry = setTimeout(connect, 2_000 + Math.random() * 3_000);
      });
    };
    connect();
    return () => {
      clearTimeout(retry);
      source.close();
    };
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

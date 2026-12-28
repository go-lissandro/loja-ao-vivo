'use client';
import type { Order, Overview, Product } from '@loja/contracts';
import { type SubmitEvent, useCallback, useEffect, useState } from 'react';
import { send } from '@/lib/client-api';
import { dateTime, money, shortId } from '@/lib/format';
import { REASON_TEXT } from '@/lib/status';

const EVERY_MS = 3_000;

export function Dashboard({ initial }: Readonly<{ initial: Overview }>) {
  const [overview, setOverview] = useState(initial);
  const [stopped, setStopped] = useState<Order[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const [o, s, p] = await Promise.all([
      send<Overview>('/admin/overview'),
      send<Order[]>('/admin/orders?status=NEEDS_ATTENTION'),
      send<Product[]>('/products'),
    ]);
    setOverview(o);
    setStopped(s);
    setProducts(p);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let alive = true;
    const loop = async () => {
      await load().catch(() => undefined); // One failed read keeps the last numbers on screen.
      if (alive) timer = setTimeout(() => void loop(), EVERY_MS);
    };
    void loop();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [load]);

  async function act(action: Promise<unknown>, done: string) {
    try {
      await action;
      setMessage(done);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Algo falhou.');
    }
    await load().catch(() => undefined);
  }

  function saveStock(event: SubmitEvent<HTMLFormElement>, product: Product) {
    event.preventDefault();
    const stock = Number(new FormData(event.currentTarget).get('stock'));
    void act(send(`/admin/products/${product.id}`, { method: 'PATCH', body: { stock } }), `Estoque de ${product.name}: ${stock}.`);
  }

  const { orders, queue, outboxPending } = overview;
  const numbers: [string, number | string, boolean?][] = [
    ['Confirmados', orders.INTEGRATED],
    ['Recebidos, a caminho do ERP', orders.RECEIVED],
    ['Parados', orders.NEEDS_ATTENTION, orders.NEEDS_ATTENTION > 0],
    ['Na fila', queue ? outboxPending + queue.waiting + queue.active : 'Sem resposta', !queue],
    ['Esperando nova tentativa', queue?.delayed ?? 'Sem resposta', !queue],
  ];
  return (
    <>
      <dl className="numbers">
        {numbers.map(([label, value, alert]) => <div key={label} data-alert={alert ?? false}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <p role="status">{message}</p>
      <h2>Pedidos parados</h2>
      {stopped?.length === 0 && <p>Nenhum pedido parado.</p>}
      <ul className="lines">
        {stopped?.map((o) => (
          <li key={o.id}>
            <div className="grow"><strong>Pedido {shortId(o.id)}, {money(o.totalCents)}</strong><div className="soft">{REASON_TEXT[o.attentionReason ?? ''] ?? 'Motivo desconhecido'}. {dateTime(o.createdAt)}</div></div>
            <button onClick={() => void act(send(`/admin/orders/${o.id}/retry`, { method: 'POST' }), `Pedido ${shortId(o.id)} voltou para a fila.`)}>Tentar de novo</button>
          </li>
        ))}
      </ul>
      <h2>Estoque</h2>
      <ul className="lines stock">
        {products.map((p) => (
          <li key={p.id}>
            <span className="grow"><strong>{p.name}</strong><span className="soft"> {p.stock} na loja</span></span>
            <form className="qty" onSubmit={(e) => saveStock(e, p)}>
              <input name="stock" type="number" min={0} max={1000000} required defaultValue={p.stock} aria-label={`Novo estoque de ${p.name}`} />
              <button className="quiet">Salvar</button>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}

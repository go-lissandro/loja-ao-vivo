import { ProductSchema } from '@loja/contracts';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { Tin } from '@/components/tin';
import { money } from '@/lib/format';
import { read } from '@/lib/server-api';

export default async function Home() {
  const products = await read('/products', ProductSchema.array());
  return (
    <>
      <section className="hero">
        <div>
          <div className="copy">
            <h1>Chá bom acaba rápido na live</h1>
            <p>Seis latas, estoque de verdade. Se estiver no ar, dá para comprar.</p>
            <a className="button" href="#chas">Ver os chás</a>
          </div>
          <div className="trio" aria-hidden="true">
            {[products[1], products[0], products[5]].map((p, i) => p && <Tin key={p.id} tone={i === 1 ? '#e8590c' : p.tone} name={p.name} leaves={5 + i} />)}
          </div>
        </div>
      </section>
      <section className="wrap" id="chas">
        <ul className="grid">
          {products.map((p, i) => (
            <li key={p.id} style={{ '--tone': p.tone } as CSSProperties}>
              <Link href={`/produto/${p.slug}`} aria-label={p.name}>
                <div className="shelf"><Tin tone={p.tone} name={p.name} leaves={3 + i} /></div>
                <strong>{p.name}</strong>
                <span>{money(p.priceCents)}</span>
                <Stock units={p.stock} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Stock({ units }: Readonly<{ units: number }>) {
  if (units === 0) return <span className="low">Esgotado</span>;
  return units <= 5 ? <span className="low">Últimas {units}</span> : null;
}

import { ProductSchema } from '@loja/contracts';
import type { CSSProperties } from 'react';
import { AddToCart } from '@/components/add-to-cart';
import { Tin } from '@/components/tin';
import { money } from '@/lib/format';
import { read } from '@/lib/server-api';

type Props = Readonly<{ params: Promise<{ slug: string }> }>;
const load = async ({ params }: Props) => read(`/products/${encodeURIComponent((await params).slug)}`, ProductSchema);

export async function generateMetadata(props: Props) {
  return { title: (await load(props)).name };
}

export default async function ProductPage(props: Props) {
  const product = await load(props);
  return (
    <article className="product" style={{ '--tone': product.tone } as CSSProperties}>
      <div className="side"><Tin tone={product.tone} name={product.name} /></div>
      <div className="info">
        <h1>{product.name}</h1>
        <p>{product.description}</p>
        <p className="price">{money(product.priceCents)}</p>
        <AddToCart product={product} />
      </div>
    </article>
  );
}

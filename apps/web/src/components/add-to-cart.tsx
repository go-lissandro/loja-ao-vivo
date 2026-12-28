'use client';
import type { Product } from '@loja/contracts';
import { useState } from 'react';
import { cart } from '@/lib/cart';

export function AddToCart({ product }: Readonly<{ product: Product }>) {
  const [added, setAdded] = useState(false);
  if (product.stock === 0) return <button disabled>Esgotado</button>;
  return (
    <>
      <button onClick={() => { cart.add(product); setAdded(true); }}>Pôr no carrinho</button>
      <p role="status" className="soft">{added && 'Está no carrinho. O estoque só é seu depois da compra.'}</p>
    </>
  );
}

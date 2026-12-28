import type { Metadata } from 'next';
import { CartView } from '@/components/cart-view';
import { currentSession } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Carrinho' };

export default async function CartPage() {
  return <div className="wrap narrow stack"><h1>Carrinho</h1><CartView signedIn={(await currentSession()) !== null} /></div>;
}

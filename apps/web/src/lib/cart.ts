'use client';
import type { Product } from '@loja/contracts';
import { useSyncExternalStore } from 'react';

export type CartItem = Pick<Product, 'slug' | 'name' | 'priceCents' | 'tone'> & { productId: string; quantity: number };
/** The key belongs to this exact cart. It survives a reload, so "try again" is still the same purchase. */
type Cart = { items: CartItem[]; key: string };

const STORAGE = 'loja:cart:v1';
export const MAX_PER_ITEM = 10;
const EMPTY: Cart = { items: [], key: '' };
const listeners = new Set<() => void>();
let current: Cart | null = null;

function read(): Cart {
  if (current) return current;
  try {
    current = (JSON.parse(localStorage.getItem(STORAGE) ?? 'null') as Cart | null) ?? EMPTY;
  } catch {
    current = EMPTY;
  }
  return current;
}

function write(items: CartItem[]): void {
  current = { items, key: crypto.randomUUID() }; // Another content is another purchase.
  try {
    localStorage.setItem(STORAGE, JSON.stringify(current));
  } catch {
    // Private window: the cart lives until the page closes.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  const fromOtherTab = (e: StorageEvent) => {
    if (e.key !== STORAGE) return;
    current = null;
    listener();
  };
  listeners.add(listener);
  addEventListener('storage', fromOtherTab);
  return () => {
    listeners.delete(listener);
    removeEventListener('storage', fromOtherTab);
  };
}

export const totalOf = (items: CartItem[]) => items.reduce((sum, i) => sum + i.priceCents * i.quantity, 0);
export const useCart = () => useSyncExternalStore(subscribe, read, () => EMPTY);

export const cart = {
  add(product: Product) {
    const { items } = read();
    const found = items.find((i) => i.productId === product.id);
    if (found) return cart.setQuantity(product.id, found.quantity + 1);
    const { id, slug, name, priceCents, tone } = product;
    write([...items, { productId: id, slug, name, priceCents, tone, quantity: 1 }]);
  },
  setQuantity(productId: string, quantity: number) {
    const bounded = Math.min(MAX_PER_ITEM, quantity);
    const items = read().items.map((i) => (i.productId === productId ? { ...i, quantity: bounded } : i));
    write(items.filter((i) => i.quantity > 0));
  },
  /** Another price is another purchase: `write` also changes the key. */
  updatePrices(products: Product[]) {
    const prices = new Map(products.map((p) => [p.id, p.priceCents]));
    write(read().items.map((i) => ({ ...i, priceCents: prices.get(i.productId) ?? i.priceCents })));
  },
  clear: () => write([]),
};

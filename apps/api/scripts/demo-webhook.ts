import { randomUUID } from 'node:crypto';
import { sign } from '../src/marketplace/application/signature';
import { loadEnv } from '../src/platform/env';

/** Pretends to be the marketplace: warns about the same order three times, as happens in real life. */
async function main(): Promise<void> {
  const env = loadEnv();
  const body = JSON.stringify({ eventId: randomUUID(), orderId: `MKT-${Date.now()}`, state: 'ready-for-handling' });
  for (let i = 1; i <= 3; i++) {
    const res = await fetch(`http://localhost:${env.PORT}/webhooks/marketplace`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-signature': sign(body, env.WEBHOOK_SECRET) },
      body,
    });
    console.log(`Aviso ${i}: ${res.status}`);
  }
  console.log('Três avisos, um pedido só. Veja no painel.');
}

void main();

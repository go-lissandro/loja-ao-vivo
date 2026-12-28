import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cpus } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { JwtService } from '@nestjs/jwt';
import autocannon from 'autocannon';
import { loadEnv } from '../src/platform/env';
import { PrismaService } from '../src/platform/prisma.service';

/** Measures the goals of SPEC.md, section "Medição do pico". Needs Postgres, Redis and `pnpm build`. */
const BUYERS = 500;
const UNITS = 100;
const SLUG = 'lata-da-live';
const env = loadEnv();
if (env.NODE_ENV === 'production') throw new Error('Nunca rode a medição em produção.');

const prisma = new PrismaService(env);
const children: ChildProcess[] = [];
const failures: string[] = [];

function check(name: string, ok: boolean, detail: string): void {
  console.log(`${ok ? 'OK   ' : 'FALHA'} ${name}: ${detail}`);
  if (!ok) failures.push(name);
}

function run(file: string, extra: Record<string, string>): void {
  children.push(spawn(process.execPath, [file], { env: { ...process.env, LOG_LEVEL: 'error', ...extra }, stdio: 'inherit' }));
}

async function api(port: number, extra: Record<string, string> = {}): Promise<string> {
  run('dist/main.js', { PORT: String(port), ...extra });
  const url = `http://localhost:${port}`;
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${url}/health`).then((r) => r.ok, () => false)) return url;
    await sleep(100);
  }
  throw new Error('A API não subiu. Rode `pnpm build` antes.');
}

async function clean(): Promise<void> {
  const sold = { items: { some: { product: { slug: SLUG } } } };
  const ids = (await prisma.order.findMany({ where: sold, select: { id: true } })).map((o) => o.id);
  await prisma.erpSalesOrder.deleteMany({ where: { externalId: { in: ids } } });
  await prisma.order.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: '@peak.test' } } });
  await prisma.product.deleteMany({ where: { slug: SLUG } });
}

async function catalog(name: string, url: string) {
  const options = { url: `${url}/products`, connections: 100 };
  await autocannon({ ...options, duration: 2 }); // Warm up: the JIT is part of the first seconds only.
  const r = await autocannon({ ...options, duration: 10 });
  const errors = r.errors + r.non2xx;
  console.log(`      ${name}: ${Math.round(r.requests.average)} respostas/s, metade em ${r.latency.p50} ms, 99% em ${r.latency.p99} ms, ${errors} erros`);
  return { p99: r.latency.p99, errors };
}

async function purchases(url: string): Promise<string[]> {
  const product = await prisma.product.create({
    data: { slug: SLUG, name: 'Lata da Live', description: 'Só existe durante a medição.', priceCents: 1000, stock: UNITS, tone: '#000000', position: 99 },
  });
  const users = Array.from({ length: BUYERS }, (_, i) => ({ id: randomUUID(), email: `buyer-${i}@peak.test`, name: 'Peak', passwordHash: '' }));
  await prisma.user.createMany({ data: users });
  const jwt = new JwtService({ secret: env.JWT_SECRET });
  const cookies = users.map((u) => `loja_session=${jwt.sign({ id: u.id, name: u.name, role: 'CUSTOMER' })}`);

  const times: number[] = [];
  const click = async (cookie: string, key: string): Promise<number> => {
    const start = performance.now();
    const res = await fetch(`${url}/orders`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json', 'idempotency-key': key },
      body: JSON.stringify({ items: [{ productId: product.id, quantity: 1 }], totalCents: product.priceCents }),
    });
    await res.arrayBuffer();
    times.push(performance.now() - start);
    return res.status;
  };
  const start = performance.now();
  const statuses = await Promise.all(
    cookies.flatMap((cookie) => {
      const key = randomUUID();
      return [click(cookie, key), click(cookie, key)];
    }),
  );
  const total = performance.now() - start;
  times.sort((a, b) => a - b);
  const count = (code: number) => statuses.filter((s) => s === code).length;
  console.log(`      ${statuses.length} cliques em ${(total / 1000).toFixed(1)} s, 99% respondidos em ${Math.round(times[Math.floor(times.length * 0.99)] ?? 0)} ms`);
  console.log(`      ${count(201)} compras, ${count(200)} cliques repetidos reconhecidos, ${count(409)} avisos de esgotado`);

  const orders = await prisma.order.findMany({ where: { items: { some: { productId: product.id } } }, select: { id: true } });
  const { stock } = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
  check('M2 venda', orders.length === UNITS && stock === 0 && statuses.every((s) => s < 500), `${orders.length} pedidos, estoque ${stock}, ${statuses.filter((s) => s >= 500).length} erros 5xx`);
  return orders.map((o) => o.id);
}

async function integration(ids: string[]): Promise<void> {
  const start = performance.now();
  run('dist/worker.js', { ERP_FAILURE_RATE: '0.2', ERP_LOST_REPLY_RATE: '0.1', ERP_LATENCY_MS: '100' });
  let waiting = ids.length;
  while (waiting > 0 && performance.now() - start < 120_000) {
    await sleep(250);
    waiting = await prisma.order.count({ where: { id: { in: ids }, status: 'RECEIVED' } });
  }
  const seconds = ((performance.now() - start) / 1000).toFixed(1);
  const stopped = await prisma.order.count({ where: { id: { in: ids }, status: 'NEEDS_ATTENTION' } });
  const inErp = await prisma.erpSalesOrder.count({ where: { externalId: { in: ids } } });
  check('M3 fila', waiting === 0 && inErp <= ids.length && inErp >= ids.length - stopped, `${ids.length - stopped - waiting} confirmados e ${stopped} no painel em ${seconds} s, ${inErp} registros no ERP`);
}

async function main(): Promise<void> {
  console.log(`Máquina: ${cpus().length} núcleos, Node ${process.version}\n`);
  await clean();
  await catalog('sem cache', await api(4011, { CATALOG_CACHE: 'off' }));
  const url = await api(4012);
  const cached = await catalog('com cache', url);
  check('M1 catálogo', cached.p99 <= 100 && cached.errors === 0, `99% em ${cached.p99} ms, ${cached.errors} erros`);
  await integration(await purchases(url));
}

main()
  .catch((error: unknown) => {
    console.error(error);
    failures.push('execução');
  })
  .finally(() => {
    void (async () => {
      children.forEach((c) => c.kill());
      await sleep(500);
      await clean();
      await prisma.$disconnect();
      process.exitCode = failures.length > 0 ? 1 : 0;
    })();
  });

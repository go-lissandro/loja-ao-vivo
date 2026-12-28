import type { Order, Product } from '@loja/contracts';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';

const PASSWORD = 'demo1234';

async function login(page: Page, email: string): Promise<void> {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible();
}

async function addToCart(page: Page, product: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('link', { name: product }).click();
  await page.getByRole('button', { name: 'Pôr no carrinho' }).click();
  await expect(page.getByRole('link', { name: /Carrinho, 1 item/ })).toBeVisible();
}

const orders = async (request: APIRequestContext) => (await (await request.get('/api/orders')).json()) as Order[];

async function change(team: Page, slug: string, data: { stock?: number; priceCents?: number }): Promise<void> {
  const product = (await (await team.request.get(`/api/products/${slug}`)).json()) as Product;
  const res = await team.request.patch(`/api/admin/products/${product.id}`, { data });
  expect(res.ok()).toBe(true);
}

test.beforeEach(async ({ browser }) => {
  const page = await browser.newPage();
  await login(page, 'equipe@loja.test');
  for (const slug of ['camomila-do-campo', 'mate-tostado', 'menta-e-boldo']) await change(page, slug, { stock: 50 });
  await change(page, 'camomila-do-campo', { priceCents: 3890 });
  await page.close();
});

test('C1 visitante compra e vê o pedido confirmar sem recarregar', async ({ page }) => {
  await addToCart(page, 'Camomila do Campo');
  await page.getByRole('link', { name: /Carrinho/ }).click();
  await page.getByRole('link', { name: 'Entrar para comprar' }).click();
  await page.getByLabel('E-mail').fill('ana@loja.test');
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByRole('button', { name: 'Comprar' }).click();

  await expect(page).toHaveURL(/\/pedidos\/[0-9a-f-]{36}$/);
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  await expect(page.getByRole('status')).toContainText('Confirmado', { timeout: 25_000 });
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
  await expect(page.getByRole('link', { name: 'Carrinho, vazio' })).toBeVisible();
});

test('C2 dois cliques rápidos geram um pedido só', async ({ page }) => {
  await login(page, 'ana@loja.test');
  const before = new Set((await orders(page.request)).map((o) => o.id));
  await addToCart(page, 'Mate Tostado');
  await page.goto('/carrinho');
  // Straight in the DOM, in the same tick: faster than any "disabled" on the button.
  await page.getByRole('button', { name: 'Comprar' }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page).toHaveURL(/\/pedidos\//);
  expect((await orders(page.request)).filter((o) => !before.has(o.id))).toHaveLength(1);
});

test('C3 avisa o que acabou e mantém o carrinho', async ({ page, browser }) => {
  await login(page, 'ana@loja.test');
  await addToCart(page, 'Menta e Boldo');
  const team = await browser.newPage();
  await login(team, 'equipe@loja.test');
  await change(team, 'menta-e-boldo', { stock: 0 });
  await page.goto('/carrinho');
  await page.getByRole('button', { name: 'Comprar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Acabou o estoque de Menta e Boldo' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Carrinho, 1 item/ })).toBeVisible();
});

test('C4 não mostra o pedido de outra pessoa', async ({ page, browser }) => {
  await login(page, 'ana@loja.test');
  const product = (await (await page.request.get('/api/products/camomila-do-campo')).json()) as Product;
  const res = await page.request.post('/api/orders', {
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    data: { items: [{ productId: product.id, quantity: 1 }], totalCents: product.priceCents },
  });
  const { id } = (await res.json()) as { id: string };
  const bia = await (await browser.newContext()).newPage();
  await login(bia, 'bia@loja.test');
  await bia.goto(`/pedidos/${id}`);
  await expect(bia.getByRole('heading', { name: 'Não encontramos esta página' })).toBeVisible();
});

test('C5 a equipe reprocessa um pedido parado', async ({ page }) => {
  await login(page, 'equipe@loja.test');
  await page.goto('/painel');
  await expect(page.getByRole('heading', { name: 'Pedidos parados' })).toBeVisible();
  const stopped = { id: crypto.randomUUID(), channel: 'STORE', status: 'NEEDS_ATTENTION', totalCents: 3890, erpReference: null,
    attentionReason: 'ERP_UNAVAILABLE', createdAt: new Date().toISOString(),
    items: [{ productId: 'x', name: 'Camomila do Campo', quantity: 1, unitPriceCents: 3890 }] };
  // The real path (ERP failing 5 times) is covered in the API tests. Here only the screen matters.
  let retried = '';
  await page.route('**/api/admin/orders?status=NEEDS_ATTENTION', (r) => r.fulfill({ json: retried ? [] : [stopped] }));
  await page.route('**/api/admin/orders/*/retry', (r) => { retried = r.request().url(); return r.fulfill({ status: 202, json: { queued: true } }); });
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByText('Nenhum pedido parado')).toBeVisible();
  expect(retried).toContain(stopped.id);
});

test('C5 cliente não entra no painel', async ({ page }) => {
  await login(page, 'ana@loja.test');
  await page.goto('/painel');
  await expect(page.getByRole('heading', { name: 'Não encontramos esta página' })).toBeVisible();
});

test('C6 cabe numa tela de 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/', '/produto/mate-tostado', '/carrinho', '/entrar']) {
    await page.goto(path);
    await expect(page.getByRole('main')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
});

test('C7 preço mudou: avisa, mostra o novo total e espera a decisão', async ({ page, browser }) => {
  await login(page, 'ana@loja.test');
  await addToCart(page, 'Camomila do Campo');
  await page.goto('/carrinho');
  const team = await browser.newPage();
  await login(team, 'equipe@loja.test');
  await change(team, 'camomila-do-campo', { priceCents: 9990 });
  await page.getByRole('button', { name: 'Comprar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'preço mudou' })).toBeVisible();
  await expect(page.getByTestId('total')).toHaveText(/99,90/);
  await page.getByRole('button', { name: 'Comprar' }).click();
  await expect(page).toHaveURL(/\/pedidos\//);
});

test('C8 a página do pedido volta a acompanhar depois de uma queda', async ({ page }) => {
  await login(page, 'ana@loja.test');
  await addToCart(page, 'Mate Tostado');
  let calls = 0;
  await page.route('**/api/orders/*/events', async (route) => {
    calls += 1;
    await (calls === 1 ? route.fulfill({ status: 503, json: { code: 'UNAVAILABLE', message: '' } }) : route.continue());
  });
  await page.goto('/carrinho');
  await page.getByRole('button', { name: 'Comprar' }).click();
  await expect(page.getByRole('status')).toContainText('Confirmado', { timeout: 25_000 });
  expect(calls).toBeGreaterThan(1);
});

test('C9 o login nunca manda para outro site', async ({ page }) => {
  for (const volta of ['//evil.example', '/%09/evil.example', '/%5Cevil.example', 'https://evil.example', 'javascript:alert(1)']) {
    await page.goto(`/entrar?volta=${volta}`);
    await page.getByLabel('E-mail').fill('ana@loja.test');
    await page.getByLabel('Senha').fill(PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/);
  }
});

test('C10 o link do produto diz o preço e se esgotou', async ({ page, browser }) => {
  const team = await browser.newPage();
  await login(team, 'equipe@loja.test');
  await change(team, 'menta-e-boldo', { stock: 0 });
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Menta e Boldo.*25,90.*Esgotado/ })).toBeVisible();
});

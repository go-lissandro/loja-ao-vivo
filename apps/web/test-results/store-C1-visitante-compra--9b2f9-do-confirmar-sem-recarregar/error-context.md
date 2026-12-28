# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: store.spec.ts >> C1 visitante compra e vê o pedido confirmar sem recarregar
- Location: e2e/store.spec.ts:36:5

# Error details

```
Test timeout of 5000ms exceeded while running "beforeEach" hook.
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - heading "Error response" [level=1] [ref=e2]
  - paragraph [ref=e3]: "Error code: 404"
  - paragraph [ref=e4]: "Message: File not found."
  - paragraph [ref=e5]: "Error code explanation: 404 - Nothing matches the given URI."
```

# Test source

```ts
  1   | import type { Order, Product } from '@loja/contracts';
  2   | import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
  3   | 
  4   | const PASSWORD = 'demo1234';
  5   | 
  6   | async function login(page: Page, email: string): Promise<void> {
  7   |   await page.goto('/entrar');
  8   |   await page.getByLabel('E-mail').fill(email);
  9   |   await page.getByLabel('Senha').fill(PASSWORD);
  10  |   await page.getByRole('button', { name: 'Entrar' }).click();
  11  |   await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible();
  12  | }
  13  | 
  14  | async function addToCart(page: Page, product: string): Promise<void> {
  15  |   await page.goto('/');
  16  |   await page.getByRole('link', { name: product }).click();
  17  |   await page.getByRole('button', { name: 'Pôr no carrinho' }).click();
  18  |   await expect(page.getByRole('link', { name: /Carrinho, 1 item/ })).toBeVisible();
  19  | }
  20  | 
  21  | const orders = async (request: APIRequestContext) => (await (await request.get('/api/orders')).json()) as Order[];
  22  | 
  23  | async function setStock(browserPage: Page, slug: string, stock: number): Promise<void> {
  24  |   const product = (await (await browserPage.request.get(`/api/products/${slug}`)).json()) as Product;
  25  |   const res = await browserPage.request.patch(`/api/admin/products/${product.id}`, { data: { stock } });
  26  |   expect(res.ok()).toBe(true);
  27  | }
  28  | 
> 29  | test.beforeEach(async ({ browser }) => {
      |      ^ Test timeout of 5000ms exceeded while running "beforeEach" hook.
  30  |   const page = await browser.newPage();
  31  |   await login(page, 'equipe@loja.test');
  32  |   for (const slug of ['camomila-do-campo', 'mate-tostado', 'menta-e-boldo']) await setStock(page, slug, 50);
  33  |   await page.close();
  34  | });
  35  | 
  36  | test('C1 visitante compra e vê o pedido confirmar sem recarregar', async ({ page }) => {
  37  |   await addToCart(page, 'Camomila do Campo');
  38  |   await page.getByRole('link', { name: /Carrinho/ }).click();
  39  |   await page.getByRole('link', { name: 'Entrar para comprar' }).click();
  40  |   await page.getByLabel('E-mail').fill('ana@loja.test');
  41  |   await page.getByLabel('Senha').fill(PASSWORD);
  42  |   await page.getByRole('button', { name: 'Entrar' }).click();
  43  |   await page.getByRole('button', { name: 'Comprar' }).click();
  44  | 
  45  |   await expect(page).toHaveURL(/\/pedidos\/[0-9a-f-]{36}$/);
  46  |   await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  47  |   await expect(page.getByRole('status')).toContainText('Confirmado', { timeout: 25_000 });
  48  |   expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
  49  |   await expect(page.getByRole('link', { name: 'Carrinho, vazio' })).toBeVisible();
  50  | });
  51  | 
  52  | test('C2 dois cliques rápidos geram um pedido só', async ({ page }) => {
  53  |   await login(page, 'ana@loja.test');
  54  |   const before = (await orders(page.request)).length;
  55  |   await addToCart(page, 'Mate Tostado');
  56  |   await page.goto('/carrinho');
  57  |   // Straight in the DOM, in the same tick: faster than any "disabled" on the button.
  58  |   await page.getByRole('button', { name: 'Comprar' }).evaluate((button: HTMLButtonElement) => {
  59  |     button.click();
  60  |     button.click();
  61  |   });
  62  |   await expect(page).toHaveURL(/\/pedidos\//);
  63  |   expect((await orders(page.request)).length).toBe(before + 1);
  64  | });
  65  | 
  66  | test('C3 avisa o que acabou e mantém o carrinho', async ({ page, browser }) => {
  67  |   await login(page, 'ana@loja.test');
  68  |   await addToCart(page, 'Menta e Boldo');
  69  |   const team = await browser.newPage();
  70  |   await login(team, 'equipe@loja.test');
  71  |   await setStock(team, 'menta-e-boldo', 0);
  72  |   await page.goto('/carrinho');
  73  |   await page.getByRole('button', { name: 'Comprar' }).click();
  74  |   await expect(page.getByRole('alert').filter({ hasText: 'Acabou o estoque de Menta e Boldo' })).toBeVisible();
  75  |   await expect(page.getByRole('link', { name: /Carrinho, 1 item/ })).toBeVisible();
  76  | });
  77  | 
  78  | test('C4 não mostra o pedido de outra pessoa', async ({ page, browser }) => {
  79  |   await login(page, 'ana@loja.test');
  80  |   const product = (await (await page.request.get('/api/products/camomila-do-campo')).json()) as Product;
  81  |   const res = await page.request.post('/api/orders', {
  82  |     headers: { 'Idempotency-Key': crypto.randomUUID() },
  83  |     data: { items: [{ productId: product.id, quantity: 1 }] },
  84  |   });
  85  |   const { id } = (await res.json()) as { id: string };
  86  |   const bia = await (await browser.newContext()).newPage();
  87  |   await login(bia, 'bia@loja.test');
  88  |   await bia.goto(`/pedidos/${id}`);
  89  |   await expect(bia.getByRole('heading', { name: 'Não encontramos esta página' })).toBeVisible();
  90  | });
  91  | 
  92  | test('C5 a equipe reprocessa um pedido parado', async ({ page }) => {
  93  |   await login(page, 'equipe@loja.test');
  94  |   await page.goto('/painel');
  95  |   await expect(page.getByRole('heading', { name: 'Pedidos parados' })).toBeVisible();
  96  |   const stopped = { id: crypto.randomUUID(), channel: 'STORE', status: 'NEEDS_ATTENTION', totalCents: 3890, erpReference: null,
  97  |     attentionReason: 'ERP_UNAVAILABLE', createdAt: new Date().toISOString(),
  98  |     items: [{ productId: 'x', name: 'Camomila do Campo', quantity: 1, unitPriceCents: 3890 }] };
  99  |   // The real path (ERP failing 5 times) is covered in the API tests. Here only the screen matters.
  100 |   let retried = '';
  101 |   await page.route('**/api/admin/orders?status=NEEDS_ATTENTION', (r) => r.fulfill({ json: retried ? [] : [stopped] }));
  102 |   await page.route('**/api/admin/orders/*/retry', (r) => { retried = r.request().url(); return r.fulfill({ status: 202, json: { queued: true } }); });
  103 |   await page.getByRole('button', { name: 'Tentar de novo' }).click();
  104 |   await expect(page.getByText('Nenhum pedido parado')).toBeVisible();
  105 |   expect(retried).toContain(stopped.id);
  106 | });
  107 | 
  108 | test('C5 cliente não entra no painel', async ({ page }) => {
  109 |   await login(page, 'ana@loja.test');
  110 |   await page.goto('/painel');
  111 |   await expect(page.getByRole('heading', { name: 'Não encontramos esta página' })).toBeVisible();
  112 | });
  113 | 
  114 | test('C6 cabe numa tela de 360 px', async ({ page }) => {
  115 |   await page.setViewportSize({ width: 360, height: 740 });
  116 |   for (const path of ['/', '/produto/mate-tostado', '/carrinho', '/entrar']) {
  117 |     await page.goto(path);
  118 |     await expect(page.getByRole('main')).toBeVisible();
  119 |     expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  120 |   }
  121 | });
  122 | 
```
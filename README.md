# Loja ao Vivo

E-commerce em TypeScript feito para um momento específico: **a live em que todo mundo compra ao mesmo tempo.**

Ele não vende o que não tem, não perde pedido quando o ERP cai e não cobra duas vezes quem clica duas vezes. Cada uma dessas frases tem um teste que falha se deixar de ser verdade.

![Vitrine da loja fictícia Infusa](docs/img/loja.png)

> A loja, o ERP e o marketplace são fictícios. Não há pagamento.

## O que ele resolve

| Problema numa live | Solução | Onde |
|---|---|---|
| Todos leem o catálogo juntos | Cache no Redis que entrega o valor anterior enquanto **uma** pessoa atualiza | [`swr-cache.ts`](apps/api/src/catalog/application/swr-cache.ts) |
| Dois compram a última unidade | Conferir e baixar o estoque num único `UPDATE` | [`prisma-checkout.store.ts`](apps/api/src/checkout/infra/prisma-checkout.store.ts) |
| O preço muda com o produto no carrinho | A compra para e mostra o novo total | [`cart-view.tsx`](apps/web/src/components/cart-view.tsx) |
| O cliente clica duas vezes | Chave única por compra, garantida pelo banco | [`place-order.usecase.ts`](apps/api/src/checkout/application/place-order.usecase.ts) |
| O ERP cai | Pedido e aviso gravados juntos, fila com novas tentativas e painel para o que sobrar | [`outbox-relay.ts`](apps/api/src/integration/infra/outbox-relay.ts) |
| O ERP grava, mas a resposta se perde | O envio pode ser repetido sem duplicar | [`integrate-order.usecase.ts`](apps/api/src/integration/application/integrate-order.usecase.ts) |
| O marketplace avisa duas vezes | Webhook assinado, respondido na hora e sem repetição | [`webhook.controller.ts`](apps/api/src/marketplace/webhook.controller.ts) |
| O cliente aperta F5 sem parar | O servidor avisa a página quando o pedido muda | [`live-status.tsx`](apps/web/src/components/live-status.tsx) |
| Alguém troca o número do pedido na URL | O dono faz parte da consulta; pedido alheio responde 404 | [`orders.module.ts`](apps/api/src/orders/orders.module.ts) |

## Arquitetura

```mermaid
flowchart LR
  B[Navegador] --> W[Loja<br/>Next.js]
  W --> A[API<br/>NestJS]
  M[Marketplace] -- webhook assinado --> A
  A <--> R[(Redis<br/>cache)]
  A -- pedido + aviso<br/>na mesma transação --> P[(PostgreSQL)]
  P -- avisos --> K[Worker]
  K <--> Q[(Redis<br/>fila BullMQ)]
  K -- até 5 tentativas --> E[ERP]
  K -. pedido mudou .-> A
  A -. status ao vivo .-> B
```

É um monólito modular com dois processos: a API atende a loja, e o worker fala com o ERP. As regras de compra, cache e integração (pastas `domain` e `application`) não conhecem Nest, Prisma nem Redis, e o lint barra quem tentar. Telas de consulta e o painel falam direto com o banco, porque ali não há regra para proteger.

As decisões, com o que cada uma custa, estão em [`docs/adr`](docs/adr/README.md).

## Rodar

Só com Docker:

```bash
pnpm start            # ou: docker compose --profile app up --build
```

Para desenvolver (Node 22 e pnpm):

```bash
docker compose up -d
cp apps/api/.env.example apps/api/.env && cp apps/web/.env.example apps/web/.env
pnpm install && pnpm run setup
pnpm dev
```

Abra http://localhost:3000. Contas de demonstração, todas com a senha `demo1234`: `ana@loja.test`, `bia@loja.test` e `equipe@loja.test` (painel).

### Para ver funcionando

1. Compre um chá e deixe a página do pedido aberta. O ERP simulado falha 20% das vezes, e ela confirma mesmo assim.
2. Rode `docker compose stop redis` e compre de novo. A loja abre e vende. Ligue com `docker compose start redis`, e o pedido confirma sozinho.
3. Rode `pnpm demo:webhook`. São três avisos do marketplace e um pedido só no painel. (Precisa da API na porta 4000, no modo de desenvolvimento.)

![Painel da equipe](docs/img/painel.png)

## Testes

```bash
pnpm test             # regras de negócio e integração, com PostgreSQL e Redis de verdade
pnpm e2e              # casos de uso no navegador, com a loja rodando
pnpm build && pnpm peak   # mede o pico e falha se uma meta não for cumprida
```

O banco de teste se chama `loja_test`: `docker compose exec postgres createdb -U loja loja_test`.

O trabalho seguiu a ordem **spec, teste, código**. Os requisitos e os critérios de "pronto quando" estão na [`SPEC.md`](SPEC.md), e o histórico de commits mostra os testes da loja chegando antes dela.

### Medição

Uma máquina virtual de 2 núcleos rodando tudo junto: banco, Redis, API, worker e o próprio gerador de carga. Os números servem para comparar, não para prometer capacidade.

| | Sem cache | Com cache |
|---|--:|--:|
| Respostas por segundo | 1.256 | 4.360 |
| 99% respondem em até | 139 ms | 42 ms |

| 500 compradores, 100 unidades, 2 cliques cada | |
|---|--:|
| Pedidos criados | 100 |
| Cliques repetidos reconhecidos | 100 |
| Avisos de esgotado | 800 |
| Erros 5xx | 0 |
| 99% dos 1.000 cliques simultâneos respondidos em até | 4,9 s |
| Registros no ERP, com 20% de falha e 10% de respostas perdidas | 100 |

Os 4,9 s são o limite atual: todas as compras do mesmo produto passam pela mesma linha do banco. O próximo passo está no [ADR 0002](docs/adr/0002-estoque.md).

## Qualidade e segurança

Cada push passa por estas verificações:

| Ferramenta | O que olha |
|---|---|
| ESLint com as regras do Sonar e TypeScript estrito | Erros e código confuso |
| Vitest, com cobertura mínima de 90% das linhas | Regras e integração |
| Playwright | Casos de uso, nas imagens de produção |
| Prisma `migrate diff` | Migração e schema iguais |
| SonarQube | Dívida técnica e duplicação |
| CodeQL | Falhas de segurança no código |
| Trivy | Dependências, configuração e imagens Docker |
| Gitleaks | Segredos no histórico |
| Dependabot | Atualizações semanais |

O SonarQube na nuvem liga quando existir o segredo `SONAR_TOKEN`. Para usar na sua máquina:

```bash
docker compose --profile analise up -d sonarqube   # abra http://localhost:9000 e gere um token
pnpm test:cov && SONAR_TOKEN=seu-token pnpm analise
```

## O que falta para ser uma loja de verdade

- Pagamento. A reserva de estoque passaria a ter prazo.
- CDN na frente da vitrine, para a maior parte da live nem chegar ao servidor.
- Rastreamento distribuído e alertas. Hoje há log estruturado com o id de cada requisição.
- Um proxy na frente que sobrescreva o `X-Forwarded-For`, com `TRUST_PROXY=true` na loja. Sem ele, o limite de login por endereço vale para todos os visitantes juntos.

## Como foi feito

Com desenvolvimento guiado por especificação e apoio de IA: a spec e os critérios vêm primeiro, a IA ajuda a implementar, e nada entra sem teste e revisão.

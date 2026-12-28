# SPEC — Loja ao Vivo

E-commerce de estudo que resolve um problema específico: **vender em live sem cair, sem vender o que não tem e sem perder pedido.**

A loja é fictícia. Os sistemas externos (ERP e marketplace) são simulados, e isso está marcado no código.

## 1. O problema

Numa live, milhares de pessoas abrem a mesma página e compram o mesmo produto no mesmo minuto. É aí que uma loja comum quebra:

| # | Problema | O que o cliente ou a empresa sente |
|---|---|---|
| P1 | Todo mundo lê o catálogo ao mesmo tempo | Site lento ou fora do ar |
| P2 | Duas pessoas compram a última unidade | Pedido cancelado depois |
| P3 | O cliente clica duas vezes em "Comprar" | Dois pedidos |
| P4 | O ERP está lento ou fora | A compra trava, ou o pedido some |
| P5 | O ERP grava, mas a resposta se perde | Pedido duplicado no ERP |
| P6 | O marketplace avisa o mesmo pedido duas vezes | Pedido duplicado na loja |
| P7 | A tela não atualiza | O cliente aperta F5 e gera mais carga |
| P8 | Um cliente troca o número do pedido na URL | Vazamento de dados (IDOR) |

## 2. Requisitos e critérios de "pronto quando"

| Req. | Requisito | Pronto quando |
|---|---|---|
| R1 (P1) | Catálogo com cache no Redis; se vencer, serve o anterior e atualiza em segundo plano | 200 leituras simultâneas com o cache vazio fazem 1 consulta ao banco |
| R2 (P1) | Redis fora do ar não derruba o catálogo | A leitura cai para o banco e responde |
| R3 (P2) | O estoque é baixado numa operação atômica | 50 compras simultâneas de 10 unidades geram 10 pedidos e estoque 0 |
| R4 (P3) | Toda compra leva uma chave única | 10 envios simultâneos com a mesma chave geram 1 pedido |
| R5 (P4) | Pedido e aviso para a fila são gravados na mesma transação | Se a transação falha, não sobra nem pedido nem aviso |
| R6 (P4) | Falha no ERP gera nova tentativa; esgotadas, o pedido vai para atenção humana | O painel lista o pedido e permite reprocessar |
| R7 (P5) | O envio ao ERP pode ser repetido sem duplicar | Resposta perdida seguida de nova tentativa deixa 1 registro no ERP |
| R8 (P6) | Webhook assinado, com resposta rápida e processamento na fila | O mesmo evento 5 vezes gera 1 pedido; assinatura inválida é recusada |
| R9 (P7) | O status do pedido chega sozinho na tela | A página muda sem recarregar |
| R10 (P8) | Cliente só vê o próprio pedido; rota nova nasce fechada | Pedido de outra pessoa responde 404 |
| R11 (P2) | Produto esgotado responde sem abrir transação de escrita | Um pedido sem estoque não grava nada, e o clique repetido de quem comprou a última unidade recebe o mesmo pedido |
| R12 (P4) | Nenhum pedido fica preso | Pedido "recebido" há mais de 5 minutos volta sozinho para a fila, mesmo que o Redis tenha perdido tudo |
| R13 (P6) | Nenhum aviso do marketplace se perde | Aviso que falhou em todas as tentativas é refeito até virar pedido |
| R14 | Desligar não pendura | Com uma página ao vivo aberta, a API termina em até 5 s |
| R15 (P8) | Enxurrada de logins não derruba a loja | Há limite por endereço e por conta, trocar de endereço não ajuda, e só 4 senhas são conferidas ao mesmo tempo |
| R16 (P1) | Preço antigo não volta | Uma atualização lenta, que leu antes da mudança de preço, não sobrescreve o cache |
| R17 (P7) | A tela se corrige mesmo se o aviso ao vivo se perder | O status certo chega em até 15 s sem recarregar |
| R18 | Painel abre com o Redis fora | Mostra os pedidos e diz que a fila está indisponível |
| R19 | O cliente nunca paga um total que não viu | Se o preço mudou, a compra para, a tela mostra o novo total e ele decide |

R11 a R19 nasceram depois: R11 da medição do pico, os outros de duas revisões que atacaram o projeto.

## 3. Fora do escopo

- Pagamento, frete e nota fiscal. Um pedido aqui já nasce "aceito".
- Integração real com VTEX ou ERP. As portas existem; os adaptadores são simulados.
- Microsserviços, Kubernetes e outra linguagem. Ver ADR 0001.

## 4. Fases

1. Contratos, banco e catálogo com cache (R1, R2)
2. Checkout: estoque e chave única (R3, R4, R5)
3. Fila e ERP (R6, R7)
4. Webhook de marketplace (R8)
5. Loja, status ao vivo e painel (R9, R10)
6. Medição do pico

Cada fase só fecha com o critério acima coberto por teste automatizado.

## 5. Ordem de trabalho

Spec, depois teste, depois código:

1. O requisito entra na seção 2 com o critério de "pronto quando".
2. O critério vira um teste, que precisa **falhar** antes de existir código.
3. O código é escrito até o teste passar, e só então é limpo.

As fases 1 a 4 (API) tiveram os testes escritos junto com o código. A partir da fase 5 (loja), os testes vieram antes, e o histórico de commits mostra isso.

### Casos de uso da loja (fase 5)

| Caso | Pronto quando |
|---|---|
| C1 Comprar | Visitante escolhe, entra, compra e vê o pedido mudar para "Confirmado" sem recarregar |
| C2 Clicar duas vezes | Dois cliques rápidos em "Comprar" geram 1 pedido |
| C3 Estoque acabou | A loja avisa qual produto acabou e o carrinho continua lá |
| C4 Pedido de outra pessoa | A página mostra "não encontrado" |
| C5 Pedido parado | A equipe vê o pedido no painel e manda tentar de novo |
| C6 Celular | A vitrine não rola para o lado numa tela de 360 px |
| C7 Preço mudou | A loja avisa, mostra o novo total e só vende depois de um novo clique |
| C8 Conexão caiu | Se a API reiniciar, a página do pedido volta a acompanhar sozinha |
| C9 Voltar do login | O endereço de volta nunca leva para outro site |
| C10 Leitor de tela | O link do produto diz também o preço e se esgotou |

### Medição do pico (fase 6)

Metas escritas antes de medir, numa máquina só, com banco, Redis, API, fila e gerador de carga juntos:

| Medida | Meta |
|---|---|
| M1 Catálogo, 100 conexões por 10 s | 99% das respostas em até 100 ms, nenhum erro |
| M2 500 compradores, 100 unidades, cada um clicando duas vezes ao mesmo tempo | Exatamente 100 pedidos, estoque 0, nenhum erro 5xx |
| M3 Fila com o ERP falhando 20% e perdendo 10% das respostas | Os 100 pedidos terminam confirmados ou no painel, com no máximo 1 registro cada no ERP |

`pnpm peak` mede e **falha** se uma meta não for cumprida.

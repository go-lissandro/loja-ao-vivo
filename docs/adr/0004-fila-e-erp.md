# 0004. Pedido e aviso na mesma transação, ERP pela fila

**Contexto.** O ERP é lento e cai. Se a compra esperar por ele, a loja cai junto. Se a compra gravar o pedido e depois avisar a fila, uma queda entre os dois passos perde o pedido em silêncio.

**Decisão.** O pedido e um aviso são gravados na mesma transação. O worker leva os avisos à fila (BullMQ), que tenta até 5 vezes, com espera crescente.

São quatro redes de proteção, uma embaixo da outra:

1. Falhou uma vez: a fila tenta de novo.
2. Falhou todas: o pedido vai para o painel, e uma pessoa manda tentar de novo.
3. Ficou "recebido" por mais de 5 minutos, por qualquer motivo: o worker anuncia de novo.
4. Foi enviado duas vezes: o ERP reconhece pelo número do pedido.

**O que custa.** O cliente vê "Recebido" por alguns instantes antes de "Confirmado". A tabela de avisos cresce e, numa loja de verdade, precisaria de limpeza.

**Como a terceira rede surgiu.** Numa revisão, simulamos o banco fora do ar durante as 5 tentativas. O pedido ficava preso, sem aparecer no painel.

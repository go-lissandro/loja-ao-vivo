# 0003. Uma chave por compra

**Contexto.** O cliente clica duas vezes, ou a rede cai depois da compra e ele tenta de novo.

**Decisão.** O carrinho cria uma chave única e a envia em `Idempotency-Key`. O banco tem um índice único por cliente e chave. A repetição devolve o pedido que já existe.

**Por quê no banco.** Travar o botão ajuda, mas não resolve outra aba, outro servidor ou a rede. O índice único resolve todos, inclusive cliques no mesmo milissegundo.

**Detalhes.** A chave muda quando o carrinho muda e sobrevive a um F5. Usar a mesma chave com outro conteúdo é erro (422), e não o pedido antigo em silêncio.

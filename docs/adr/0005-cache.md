# 0005. Cache que entrega o valor anterior

**Contexto.** Quando um cache comum vence no meio da live, todos vão ao banco no mesmo instante.

**Decisão.** O catálogo vale por 3 segundos. Depois disso, por mais 10, todos continuam recebendo o valor anterior enquanto **uma** requisição atualiza. Com o cache vazio, uma vai ao banco e as outras esperam por ela.

**Se o Redis cair**, a leitura vai ao banco. O cliente do cache desiste em 300 ms, porque cache lento é pior que nenhum.

**Se o preço mudar** no meio de uma atualização, o valor antigo é recusado: cada mudança aumenta uma versão, e só grava quem leu a versão atual.

**O que custa.** O estoque da vitrine pode estar até 13 segundos atrasado. Tudo bem: quem decide é o checkout.

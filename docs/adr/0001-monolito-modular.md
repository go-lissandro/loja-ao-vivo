# 0001. Um monólito modular com dois processos

**Contexto.** O projeto tem catálogo, checkout, integração e painel. Todos usam o mesmo pedido.

**Decisão.** Um código só, dividido por assunto, que sobe como dois processos: API e worker.

**Por quê.** Estoque e pedido precisam mudar juntos. Em serviços separados, essa transação simples viraria uma coordenação pela rede. O worker é separado porque tem outro ritmo: um ERP lento não pode tirar CPU de quem atende a loja.

**O que custa.** API e worker são publicados juntos. Se um assunto crescer a ponto de ter time próprio, ele sai do monólito pela porta (`ports.ts`) que já existe.

**Descartado.** Microsserviços e uma segunda linguagem. O gargalo medido é o banco, não o Node.

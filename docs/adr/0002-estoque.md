# 0002. O banco decide quem leva a última unidade

**Contexto.** Centenas de pessoas compram o mesmo produto no mesmo segundo. Ler o estoque e gravar depois vende a mesma unidade duas vezes.

**Decisão.** Conferir e baixar num único `UPDATE ... WHERE stock >= quantidade`. Se nenhuma linha mudou, acabou. O banco ainda tem um `CHECK (stock >= 0)`, caso alguém erre o código no futuro.

Dois cuidados para o pico:

- O estoque é o **último** passo da transação. A linha disputada fica travada só dali até o commit.
- Os produtos são baixados sempre na mesma ordem. Dois carrinhos com os mesmos itens nunca travam um ao outro.

Quem chega depois do fim recebe "esgotado" com uma leitura, sem disputar a linha. Esse atalho não decide nada: quem decide continua sendo o `UPDATE`.

**O que custa.** As compras de um mesmo produto entram em fila no banco. Na medição, 1.000 cliques simultâneos levaram até 4,4 s para receber resposta, sem erro.

**Quando mudar.** Se a live passar disso, o caminho é reservar no Redis com um contador atômico e gravar no banco em seguida. É bem mais rápido, mas passa a existir o risco de os dois discordarem. Não vale antes de precisar.

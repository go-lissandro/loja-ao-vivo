# 0006. Server-Sent Events em vez de WebSocket

**Contexto.** A página do pedido precisa mudar sozinha. Perguntar de segundo em segundo multiplica a carga justo no pico.

**Decisão.** Server-Sent Events. A conversa só tem um sentido, do servidor para a página. É HTTP comum, usa o mesmo cookie de sessão e o navegador reconecta sozinho.

**Entre vários servidores**, o worker avisa pelo Redis, e cada API repassa para as páginas que tem abertas. Uma conexão com o Redis por processo atende todas.

**Se o aviso se perder**, a API relê o pedido a cada 15 segundos.

**Quando mudar.** WebSocket faria sentido num chat, em que o cliente também fala o tempo todo.

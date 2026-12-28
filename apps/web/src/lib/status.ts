import type { OrderStatus } from '@loja/contracts';

export const STATUS_TEXT: Record<OrderStatus, { title: string; detail: string }> = {
  RECEIVED: { title: 'Recebido', detail: 'As latas já são suas. Estamos confirmando, e esta página muda sozinha.' },
  INTEGRATED: { title: 'Confirmado', detail: 'Tudo certo com o seu pedido.' },
  NEEDS_ATTENTION: { title: 'Em conferência', detail: 'O pedido está guardado. Nossa equipe vai terminar de confirmar.' },
};
export const REASON_TEXT: Record<string, string> = {
  ERP_UNAVAILABLE: 'O ERP não respondeu depois de 5 tentativas',
  OUT_OF_STOCK: 'Venda do marketplace sem estoque na loja',
};

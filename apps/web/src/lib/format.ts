const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const when = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

export const money = (cents: number) => brl.format(cents / 100);
export const dateTime = (iso: string) => when.format(new Date(iso));
export const shortId = (id: string) => id.slice(0, 8).toUpperCase();
const HERE = 'https://store.invalid';
/** Only paths of this store. The URL parser decides, because it is the one the browser will obey. */
export function safeBack(path: string | undefined): string {
  if (!path?.startsWith('/') || !URL.canParse(path, HERE)) return '/';
  const url = new URL(path, HERE);
  return url.origin === HERE ? `${url.pathname}${url.search}` : '/';
}

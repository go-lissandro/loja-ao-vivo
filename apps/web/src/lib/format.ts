const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const when = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

export const money = (cents: number) => brl.format(cents / 100);
export const dateTime = (iso: string) => when.format(new Date(iso));
export const shortId = (id: string) => id.slice(0, 8).toUpperCase();
/** Only paths of this store: "//other-site" and "/\other-site" would take the person elsewhere. */
export const safeBack = (path: string | undefined) => (path && /^\/(?![/\\])/.test(path) ? path : '/');

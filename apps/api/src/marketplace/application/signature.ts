import { createHmac, timingSafeEqual } from 'node:crypto';

const FIVE_MINUTES = 5 * 60 * 1000;

/** Header format: `t=<ms>,v1=<hmac of "t.body">`. The time is signed so an old call cannot be replayed. */
export function sign(body: string, secret: string, now = Date.now()): string {
  const digest = hmac(`${now}.${body}`, secret);
  return `t=${now},v1=${digest}`;
}

export function isSignatureValid(header: string | undefined, body: string, secret: string, now = Date.now()): boolean {
  const match = /^t=(\d{1,15}),v1=([0-9a-f]{64})$/.exec(header ?? '');
  if (!match?.[1] || !match[2]) return false;
  if (Math.abs(now - Number(match[1])) > FIVE_MINUTES) return false;
  return timingSafeEqual(Buffer.from(hmac(`${match[1]}.${body}`, secret)), Buffer.from(match[2]));
}

const hmac = (text: string, secret: string) => createHmac('sha256', secret).update(text).digest('hex');

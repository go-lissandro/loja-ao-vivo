import { apiUrl } from '@/lib/server-api';

const FORWARD = ['cookie', 'content-type', 'idempotency-key', 'x-signature', 'x-request-id', 'last-event-id'];
// Anyone can write this header. It is worth something only when our own proxy overwrites it.
if (process.env.TRUST_PROXY === 'true') FORWARD.push('x-forwarded-for');

/**
 * Same origin for the browser: the session cookie never leaves the store's domain and there is
 * no CORS to open. The body passes straight through, live events included.
 */
async function forward(req: Request, { params }: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const path = (await params).path.map(encodeURIComponent).join('/');
  const headers = new Headers();
  for (const name of FORWARD) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  try {
    const res = await fetch(`${apiUrl()}/${path}${new URL(req.url).search}`, {
      method: req.method,
      headers,
      ...(hasBody ? { body: await req.arrayBuffer() } : {}),
      cache: 'no-store',
      redirect: 'manual',
      signal: req.signal,
    });
    const out = new Headers();
    for (const name of ['content-type', 'x-request-id']) {
      const value = res.headers.get(name);
      if (value) out.set(name, value);
    }
    for (const cookie of res.headers.getSetCookie()) out.append('set-cookie', cookie);
    out.set('cache-control', 'no-store, no-transform');
    return new Response(res.body, { status: res.status, headers: out });
  } catch {
    return Response.json({ code: 'UNAVAILABLE', message: 'A loja está fora do ar. Tente de novo.' }, { status: 503 });
  }
}

export { forward as GET, forward as PATCH, forward as POST };

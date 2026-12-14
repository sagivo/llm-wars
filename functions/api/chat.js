// LLM Wars — same-origin model proxy (Cloudflare Pages Function, also mounted by server.mjs).
// Why: some providers (notably the Vercel AI Gateway) omit CORS headers on errors, so browsers only see an opaque
// NetworkError. Routing through the page's own origin surfaces the real status and message.
// Safety: forwards only to a fixed allowlist of provider hosts, never to arbitrary URLs, and rejects cross-site callers.
// The API key travels in the request (Authorization header) and is never stored here.

const UPSTREAM = {
  anthropic: 'https://api.anthropic.com/v1/messages',
  openai: 'https://api.openai.com/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  google: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  xai: 'https://api.x.ai/v1/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  mistral: 'https://api.mistral.ai/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
  gateway: 'https://ai-gateway.vercel.sh/v1/chat/completions',
};
const MAX_BODY = 512 * 1024;

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestGet() {
  return json(200, { ok: true, proxy: 'llm-wars', providers: Object.keys(UPSTREAM) });
}

export async function onRequestPost({ request }) {
  const origin = request.headers.get('origin');
  if (origin) {
    const self = new URL(request.url);
    try { if (new URL(origin).host !== self.host) return json(403, { error: { message: 'cross-origin requests are not allowed' } }); }
    catch { return json(403, { error: { message: 'bad origin' } }); }
  }
  const provider = (request.headers.get('x-llm-provider') || '').toLowerCase();
  const target = UPSTREAM[provider];
  if (!target) return json(400, { error: { message: `unknown provider "${provider}"` } });
  const auth = request.headers.get('authorization') || '';
  const key = auth.replace(/^Bearer\s+/i, '').trim();
  if (!key) return json(401, { error: { message: 'missing API key' } });
  const body = await request.text();
  if (body.length > MAX_BODY) return json(413, { error: { message: 'request too large' } });

  const headers = { 'content-type': 'application/json' };
  if (provider === 'anthropic') { headers['x-api-key'] = key; headers['anthropic-version'] = '2023-06-01'; }
  else headers.authorization = 'Bearer ' + key;
  if (provider === 'openrouter') { headers['http-referer'] = new URL(request.url).origin; headers['x-title'] = 'LLM Wars'; }

  let upstream;
  try {
    upstream = await fetch(target, { method: 'POST', headers, body });
  } catch (e) {
    return json(502, { error: { message: `could not reach ${provider}: ${String(e && e.message || e)}` } });
  }
  const out = new Headers({ 'cache-control': 'no-store', 'content-type': upstream.headers.get('content-type') || 'application/json' });
  const ra = upstream.headers.get('retry-after');
  if (ra) out.set('retry-after', ra);
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export async function onRequest(ctx) {
  const m = ctx.request.method;
  if (m === 'GET') return onRequestGet(ctx);
  if (m === 'POST') return onRequestPost(ctx);
  return json(405, { error: { message: 'method not allowed' } });
}

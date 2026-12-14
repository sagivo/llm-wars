/* LLM Wars — model plumbing.
 * A model ref is "provider:model", e.g. "openrouter:anthropic/claude-sonnet-4.5" or "anthropic:claude-sonnet-5-5".
 * "mock" is the built-in deterministic policy. Calls go straight from the browser when the provider allows CORS,
 * and fall back to the same-origin proxy (/api/chat) when it does not.
 */
(function () {
  'use strict';
  const PROVIDERS = {
    openrouter: { label: 'OpenRouter', kind: 'openai', url: 'https://openrouter.ai/api/v1/chat/completions', keys: 'https://openrouter.ai/keys', blurb: 'One key, hundreds of models from every lab. Best for mixed matches.',
      models: ['anthropic/claude-sonnet-4.5', 'anthropic/claude-haiku-4.5', 'openai/gpt-5-mini', 'openai/gpt-5', 'google/gemini-2.5-flash', 'google/gemini-2.5-pro', 'x-ai/grok-4-fast', 'deepseek/deepseek-chat-v3.1', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507', 'moonshotai/kimi-k2', 'mistralai/mistral-medium-3.1'] },
    anthropic: { label: 'Anthropic', kind: 'anthropic', url: 'https://api.anthropic.com/v1/messages', keys: 'https://console.anthropic.com/settings/keys', blurb: 'Claude models, called directly.',
      models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'] },
    openai: { label: 'OpenAI', kind: 'openai', url: 'https://api.openai.com/v1/chat/completions', keys: 'https://platform.openai.com/api-keys', blurb: 'GPT models.', tokenField: 'max_completion_tokens',
      models: ['gpt-5-mini', 'gpt-5', 'gpt-5-nano', 'gpt-4.1-mini'] },
    google: { label: 'Google Gemini', kind: 'openai', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', keys: 'https://aistudio.google.com/apikey', blurb: 'Gemini via its OpenAI-compatible endpoint.',
      models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite'] },
    xai: { label: 'xAI', kind: 'openai', url: 'https://api.x.ai/v1/chat/completions', keys: 'https://console.x.ai', blurb: 'Grok models.', models: ['grok-4-fast', 'grok-4', 'grok-3-mini'] },
    groq: { label: 'Groq', kind: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', keys: 'https://console.groq.com/keys', blurb: 'Very fast open models.', models: ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'moonshotai/kimi-k2-instruct'] },
    mistral: { label: 'Mistral', kind: 'openai', url: 'https://api.mistral.ai/v1/chat/completions', keys: 'https://console.mistral.ai/api-keys', blurb: 'Mistral models.', models: ['mistral-medium-latest', 'mistral-small-latest'] },
    deepseek: { label: 'DeepSeek', kind: 'openai', url: 'https://api.deepseek.com/chat/completions', keys: 'https://platform.deepseek.com/api_keys', blurb: 'DeepSeek models.', models: ['deepseek-chat', 'deepseek-reasoner'] },
    gateway: { label: 'Vercel AI Gateway', kind: 'openai', url: 'https://ai-gateway.vercel.sh/v1/chat/completions', proxyOnly: true, keys: 'https://vercel.com/docs/ai-gateway', blurb: 'Routed through the same-origin proxy (the gateway drops CORS headers on errors).',
      models: ['openai/gpt-5-mini', 'anthropic/claude-sonnet-4.5', 'google/gemini-2.5-flash', 'xai/grok-4-fast'] },
    custom: { label: 'Custom (OpenAI-compatible)', kind: 'openai', url: null, keys: null, blurb: 'Ollama, LM Studio, vLLM or any /v1/chat/completions endpoint. Called directly from your browser.', models: ['llama3.1', 'qwen2.5'] },
  };
  // $ per million tokens [input, output]; matched by substring, most specific first. Estimates only.
  const PRICES = [
    ['claude-opus', 5, 25], ['claude-sonnet', 3, 15], ['claude-haiku', 1, 5], ['claude-fable', 3, 15], ['claude', 3, 15],
    ['gpt-5-nano', 0.05, 0.4], ['gpt-5-mini', 0.25, 2.0], ['gpt-5', 1.25, 10], ['gpt-4.1-mini', 0.4, 1.6], ['gpt-oss', 0.15, 0.6],
    ['gemini-2.5-flash-lite', 0.1, 0.4], ['gemini-2.5-flash', 0.3, 2.5], ['gemini-2.5-pro', 1.25, 10],
    ['grok-4-fast', 0.2, 0.5], ['grok-3-mini', 0.3, 0.5], ['grok', 3, 15],
    ['deepseek', 0.28, 0.42], ['llama-4', 0.15, 0.6], ['llama', 0.2, 0.6], ['qwen', 0.2, 0.6], ['kimi', 0.6, 2.5], ['mistral-small', 0.1, 0.3], ['mistral', 0.4, 2],
    ['jev', 0.042, 0],
  ];
  function priceOf(model) {
    const m = String(model || '').toLowerCase();
    for (const [k, i, o] of PRICES) if (m.includes(k)) return [i, o];
    return [1, 3];
  }

  const store = {
    get(k, d) { try { const v = localStorage.getItem('llmwars.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('llmwars.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  };
  function settings() {
    return Object.assign({ keys: {}, customBase: 'http://localhost:11434/v1', proxyUrl: '/api/chat', timeoutSec: 25, forceProxy: false, analystModel: '' }, store.get('settings', {}));
  }
  function saveSettings(s) { store.set('settings', s); }

  function parseRef(ref) {
    if (!ref || ref === 'mock') return { provider: 'mock', model: 'mock' };
    const i = ref.indexOf(':');
    if (i < 0) return { provider: 'openrouter', model: ref };
    return { provider: ref.slice(0, i), model: ref.slice(i + 1) };
  }
  function shortName(ref) {
    const { provider, model } = parseRef(ref);
    if (provider === 'mock') return 'Mock AI';
    return model.split('/').pop();
  }
  function labOf(ref) {
    const { provider, model } = parseRef(ref);
    if (provider === 'mock') return 'mock';
    const m = model.toLowerCase();
    if (provider === 'anthropic' || m.includes('claude')) return 'anthropic';
    if (provider === 'openai' || /gpt|o\d-|openai/.test(m)) return 'openai';
    if (provider === 'google' || m.includes('gemini') || m.includes('gemma')) return 'google';
    if (provider === 'xai' || m.includes('grok')) return 'xai';
    if (m.includes('deepseek')) return 'deepseek';
    if (m.includes('llama') || m.includes('meta')) return 'meta';
    if (m.includes('qwen')) return 'qwen';
    if (m.includes('mistral')) return 'mistral';
    if (m.includes('kimi') || m.includes('moonshot')) return 'moonshot';
    return provider;
  }

  let proxyState = null; // null unknown, true/false
  async function proxyAvailable() {
    if (proxyState != null) return proxyState;
    if (location.protocol === 'file:') return (proxyState = false);
    try {
      const r = await fetch(settings().proxyUrl, { method: 'GET', cache: 'no-store' });
      const j = await r.json().catch(() => null);
      proxyState = !!(j && j.ok);
    } catch { proxyState = false; }
    return proxyState;
  }

  function err(code, message, extra) { const e = new Error(message); e.code = code; Object.assign(e, extra || {}); return e; }

  function buildRequest(p, prov, model, key, system, user, maxTokens, minimal) {
    if (prov.kind === 'anthropic') {
      const body = { model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] };
      if (!minimal) body.temperature = 0.7;
      return { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body };
    }
    const body = { model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
    if (!minimal) {
      body.temperature = 0.7;
      body.response_format = { type: 'json_object' };
      body[prov.tokenField || 'max_tokens'] = maxTokens;
      if (p === 'openai' && /^(gpt-5|o\d)/.test(model)) { body.reasoning_effort = 'low'; delete body.temperature; body.max_completion_tokens = Math.max(maxTokens, 2500); }
      if (p === 'openrouter') body.reasoning = { effort: 'low', exclude: true };
    }
    const headers = { Authorization: 'Bearer ' + key };
    if (p === 'openrouter') { headers['HTTP-Referer'] = location.origin; headers['X-Title'] = 'LLM Wars'; }
    return { headers, body };
  }
  function readReply(prov, j) {
    if (prov.kind === 'anthropic') {
      const text = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
      const u = j.usage || {};
      return { text, inTok: u.input_tokens || 0, outTok: u.output_tokens || 0, finish: j.stop_reason };
    }
    const ch = (j.choices || [])[0] || {};
    let text = ch.message ? ch.message.content : ch.text;
    if (Array.isArray(text)) text = text.map(x => x.text || '').join('');
    const u = j.usage || {};
    return { text: text || '', inTok: u.prompt_tokens || u.input_tokens || 0, outTok: u.completion_tokens || u.output_tokens || 0, finish: ch.finish_reason };
  }
  async function httpError(r) {
    let detail = '';
    try { const t = await r.text(); try { const j = JSON.parse(t); detail = (j.error && (j.error.message || j.error)) || j.message || t; } catch { detail = t; } } catch { }
    if (typeof detail !== 'string') detail = JSON.stringify(detail);
    const hint = r.status === 401 || r.status === 403 ? 'the provider rejected the key' : r.status === 404 ? 'unknown model or endpoint' : r.status === 429 ? 'rate limited' : r.status >= 500 ? 'provider error' : 'bad request';
    return err('http_' + r.status, `${r.status} ${hint}: ${String(detail).slice(0, 220)}`, { status: r.status });
  }

  async function chat(ref, system, user, opts) {
    opts = opts || {};
    const S = settings();
    const { provider: p, model } = parseRef(ref);
    const prov = PROVIDERS[p];
    if (!prov) throw err('config', `unknown provider "${p}"`);
    const key = (S.keys[p] || '').trim();
    if (!key && p !== 'custom') throw err('no_key', `no API key set for ${prov.label}`);
    let url = prov.url;
    if (p === 'custom') url = S.customBase.replace(/\/+$/, '') + '/chat/completions';
    const maxTokens = opts.maxTokens || 600;
    const timeoutMs = (opts.timeoutSec || S.timeoutSec || 25) * 1000;
    const viaProxy = prov.proxyOnly || (S.forceProxy && p !== 'custom');
    const t0 = performance.now();

    async function attempt(minimal, useProxy) {
      const req = buildRequest(p, prov, model, key, system, user, maxTokens, minimal);
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        let r;
        if (useProxy) {
          const h = { 'Content-Type': 'application/json', 'X-LLM-Provider': p, Authorization: 'Bearer ' + key };
          r = await fetch(S.proxyUrl, { method: 'POST', headers: h, body: JSON.stringify(req.body), signal: ctl.signal });
        } else {
          r = await fetch(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, req.headers), body: JSON.stringify(req.body), signal: ctl.signal });
        }
        if (!r.ok) throw await httpError(r);
        const j = await r.json().catch(() => { throw err('bad_json', 'provider returned non-JSON'); });
        return readReply(prov, j);
      } catch (e) {
        if (e.name === 'AbortError') throw err('timeout', `no reply within ${timeoutMs / 1000}s`);
        if (e instanceof TypeError) throw err('network', useProxy ? 'proxy unreachable' : 'network/CORS error', { cors: true });
        throw e;
      } finally { clearTimeout(timer); }
    }
    async function withTransport(minimal) {
      if (viaProxy) {
        if (!(await proxyAvailable())) throw err('no_proxy', `${prov.label} needs the same-origin proxy (/api/chat). Run "node server.mjs" or deploy to Cloudflare Pages.`);
        return attempt(minimal, true);
      }
      try { return await attempt(minimal, false); }
      catch (e) {
        if (e.cors && p !== 'custom' && await proxyAvailable()) return attempt(minimal, true);
        throw e;
      }
    }
    let res;
    try {
      res = await withTransport(false);
      if (!res.text || !res.text.trim()) throw err('empty', 'empty reply');
    } catch (e) {
      if (!(e.status === 400 || e.code === 'empty')) throw e;
      res = await withTransport(true); // some reasoning models reject response_format / temperature
      if (!res.text || !res.text.trim()) throw err('empty', 'empty reply (twice)');
    }
    const [pi, po] = priceOf(model);
    res.cost = (res.inTok * pi + res.outTok * po) / 1e6;
    res.ms = performance.now() - t0;
    return res;
  }

  /* Thinkers the engine calls. hooks: { start(k, phase), end(k, phase, info), usage(k, res) } */
  function makeThinkers(hooks) {
    hooks = hooks || {};
    const S = () => settings();
    function account(w, k, res, failed) {
      k.usage.calls++; if (failed) k.usage.fails++;
      if (res) { k.usage.inTok += res.inTok || 0; k.usage.outTok += res.outTok || 0; k.usage.cost += res.cost || 0; k.usage.ms += res.ms || 0; }
      if (hooks.usage) hooks.usage(k, res);
    }
    async function run(w, k, phase) {
      const ref = phase === 'A' ? k.talkModel : k.actModel;
      if (!ref || ref === 'mock') return phase === 'A' ? Engine.mockPhaseA(w, k) : Engine.mockPhaseB(w, k);
      const legal = phase === 'B' ? Engine.legalActions(w, k) : null;
      const prompt = phase === 'A' ? Engine.buildPhaseAPrompt(w, k) : Engine.buildPhaseBPrompt(w, k, legal);
      if (hooks.start) hooks.start(k, phase);
      let res = null;
      try {
        res = await chat(ref, prompt.system, prompt.user, { maxTokens: phase === 'A' ? 700 : 400, timeoutSec: S().timeoutSec });
        let obj;
        try { obj = Engine.parseJSONLoose(res.text); } catch (e) { throw Object.assign(new Error('unparseable reply: ' + e.message), { code: 'bad_json' }); }
        const out = phase === 'A' ? Engine.validateTalk(w, k, obj) : Engine.validateDecision(w, k, obj, legal);
        if (phase === 'B') out.by = ref;
        k.lastThinkBy = ref;
        account(w, k, res, false);
        if (hooks.end) hooks.end(k, phase, { ok: true, raw: res.text, ms: res.ms });
        return out;
      } catch (e) {
        if (!e.code) e.code = /illegal|target|unknown action|no such offer/.test(e.message) ? 'illegal' : 'error';
        account(w, k, res, true);
        if (hooks.end) hooks.end(k, phase, { ok: false, error: e.message, code: e.code, raw: res && res.text });
        throw e; // engine emits ThinkFailure and falls back to the mock for this call
      }
    }
    return { phaseA: (w, k) => run(w, k, 'A'), phaseB: (w, k) => run(w, k, 'B') };
  }

  async function testModel(ref) {
    const r = await chat(ref, 'Reply with ONLY this JSON: {"ok": true, "model": "<your model name>"}', 'ping', { maxTokens: 200, timeoutSec: 30 });
    return r;
  }

  window.LLM = { PROVIDERS, priceOf, settings, saveSettings, store, parseRef, shortName, labOf, chat, makeThinkers, testModel, proxyAvailable };
})();

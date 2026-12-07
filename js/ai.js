/* The AI writer. It talks to any provider with an OpenAI-compatible API; Groq (https://groq.com) is the default
   because it is fast and has a free plan. You bring your own API key. Keys are kept only in this browser:
   never in projects, backups or the published site. Text goes to the provider only when you press a ✨ button
   or ask a question in Ask AI. */
(function () {
  const PROVIDERS = {
    groq: {
      name: 'Groq', api: 'https://api.groq.com/openai/v1', keys: 'https://console.groq.com/keys', hint: 'gsk_…',
      note: 'runs open models very fast and has a free plan', limits: 'https://console.groq.com/settings/limits',
      maxParam: 'max_completion_tokens',
      preferred: ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant'],
      labels: {
        'llama-3.3-70b-versatile': 'Llama 3.3 70B: good writing (recommended)',
        'openai/gpt-oss-120b': 'GPT-OSS 120B: strongest, a little slower',
        'openai/gpt-oss-20b': 'GPT-OSS 20B: quick',
        'llama-3.1-8b-instant': 'Llama 3.1 8B: fastest, simplest'
      }
    },
    openai: { name: 'OpenAI', api: 'https://api.openai.com/v1', keys: 'https://platform.openai.com/api-keys', hint: 'sk-…', note: 'the GPT models, billed by use', maxParam: 'max_completion_tokens' },
    openrouter: { name: 'OpenRouter', api: 'https://openrouter.ai/api/v1', keys: 'https://openrouter.ai/settings/keys', hint: 'sk-or-…', note: 'one key for models from many companies (Claude, GPT, Gemini, Llama and more); some are free', checkPath: '/key' },
    gemini: { name: 'Google Gemini', api: 'https://generativelanguage.googleapis.com/v1beta/openai', keys: 'https://aistudio.google.com/apikey', hint: 'AIza…', note: 'Google’s models; has a free plan' },
    mistral: { name: 'Mistral', api: 'https://api.mistral.ai/v1', keys: 'https://console.mistral.ai/api-keys', hint: 'API key', note: 'Mistral’s models; has a free plan' },
    deepseek: { name: 'DeepSeek', api: 'https://api.deepseek.com', keys: 'https://platform.deepseek.com/api_keys', hint: 'sk-…', note: 'low-cost models, billed by use' },
    custom: { name: 'Custom', custom: true, hint: 'API key (leave empty if none is needed)', note: 'any service with an OpenAI-compatible API, including one on your own computer such as Ollama or LM Studio' }
  };
  const DEFAULT = 'groq';
  const NOT_CHAT = /whisper|guard|orpheus|tts|playai|distil|embed|moderation|dall-e|image|audio|realtime|transcribe|babbage|davinci|sora|ocr|rerank|aqa|imagen|veo/i;
  const A = { busy: false };
  let controller = null;

  const get = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const put = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} };

  /** The provider in use (Groq until another is chosen). */
  const pid = () => { const id = get('pm.aiProvider'); return PROVIDERS[id] ? id : DEFAULT; };
  const info = (id = pid()) => Object.assign({ id }, PROVIDERS[id]);
  const providers = () => Object.keys(PROVIDERS).map((id) => info(id));
  const setProvider = (id) => put('pm.aiProvider', PROVIDERS[id] && id !== DEFAULT ? id : '');
  // Groq's storage names are older than the provider choice; they stay as they are so saved keys keep working.
  const sk = (what, id = pid()) => id === 'groq' ? { key: 'pm.groqKey', model: 'pm.groqModel', list: 'pm.groqModels' }[what] : `pm.ai.${id}.${what}`;
  const baseUrl = (id = pid()) => (PROVIDERS[id].custom ? get(sk('url', id)) : PROVIDERS[id].api).replace(/\/+$/, '');
  const setBaseUrl = (u) => put(sk('url'), String(u || '').trim().replace(/\/+$/, ''));

  const key = (id = pid()) => get(sk('key', id));
  const setKey = (k) => { put(sk('key'), (k || '').trim()); if (!k) put(sk('list'), ''); };
  /** Ready to use: a key is saved (a custom service needs its address; its key is optional). */
  const hasKey = (id = pid()) => PROVIDERS[id].custom ? !!baseUrl(id) : !!key(id);
  /** Forget everything saved for the provider in use. */
  const clear = () => ['key', 'list', 'model', 'url'].forEach((w) => put(sk(w), ''));

  const rank = (id) => { const i = (info().preferred || []).indexOf(id); return i < 0 ? 99 : i; };
  /** Chat models this key can use (from the last check), best first. */
  function models() {
    let list = [];
    try { list = JSON.parse(get(sk('list'))) || []; } catch (e) {}
    if (!list.length) list = (info().preferred || []).slice();
    return list.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }
  const label = (id) => (info().labels || {})[id] || id;
  function model() { const m = get(sk('model')), list = models(); return list.includes(m) ? m : (list[0] || m); }
  const setModel = (id) => put(sk('model'), String(id || '').trim());

  /** The provider's own words for what went wrong (their error shapes differ). */
  async function errText(res) {
    try {
      let j = await res.json();
      if (Array.isArray(j)) j = j[0] || {};
      const e = j.error;
      return String((e && (e.message || e.code)) || (typeof e === 'string' && e) || j.message || (typeof j.detail === 'string' && j.detail) || '');
    } catch (e) { return ''; }
  }
  function fail(res, msg) {
    const p = info();
    if (res.status === 401 || res.status === 403 || (res.status === 400 && /api.?key/i.test(msg))) return new Error(`${p.name} didn’t accept the API key. Check it in Settings → AI writer.`);
    if (res.status === 429) {
      const wait = +res.headers.get('retry-after');
      return new Error(`${p.name}’s limit is used up for now. Try again ${wait ? 'in ' + Math.ceil(wait) + ' seconds' : 'in a minute'} (or tomorrow, if it’s a daily limit).`);
    }
    if (/model/i.test(msg) && /(not found|does not exist|decommission|deprecat|invalid model)/i.test(msg)) return new Error(`The model “${model()}” isn’t available. Choose another one in Settings → AI writer.`);
    return new Error(msg || `${p.name} answered with an error (${res.status}).`);
  }
  const auth = (k) => (k ? { Authorization: 'Bearer ' + k } : {});

  /** Check a key and remember which chat models it can use. */
  async function check(k = key()) {
    const p = info(), api = baseUrl();
    if (!api) throw new Error('Add the service’s address first.');
    if (p.checkPath) { // the model list is public here, so ask something only a real key can answer
      const r = await fetch(api + p.checkPath, { headers: auth(k) });
      if (!r.ok) throw fail(r, await errText(r));
    }
    const res = await fetch(api + '/models', { headers: auth(k) });
    if (!res.ok) throw fail(res, await errText(res));
    const j = await res.json();
    const ids = (j.data || j.models || []).filter((m) => m.active !== false && !NOT_CHAT.test(m.id || m.name || '')).map((m) => String(m.id || m.name).replace(/^models\//, ''));
    if (ids.length) put(sk('list'), JSON.stringify(ids));
    return models();
  }

  // Some models think out loud in <think> tags; keep only the answer.
  const clean = (t) => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/^\s+/, '');

  /** Chat with streaming. onToken gets the text so far. With tools, the model may also propose tool calls.
      Returns { text, calls: [{ name, args }], stopped }. stop() ends it early. */
  async function chat(messages, { max = 400, onToken, tools, temperature = 0.4 } = {}) {
    const p = info(), k = key(), api = baseUrl();
    if (!hasKey()) throw new Error(p.custom ? 'Add the service’s address in Settings → AI writer first.' : `Add your ${p.name} API key in Settings → AI writer first.`);
    const m = model();
    if (!m) throw new Error('Choose a model in Settings → AI writer first.');
    let maxParam = p.maxParam || 'max_tokens';
    const body = { model: m, messages, [maxParam]: max, temperature, stream: true };
    if (tools && tools.length) Object.assign(body, { tools, tool_choice: 'auto' });
    if (p.id === 'groq') {
      if (/gpt-oss/.test(m)) Object.assign(body, { reasoning_effort: 'low', include_reasoning: false });
      else if (/qwen/.test(m)) body.reasoning_format = 'hidden';
    }
    controller = new AbortController();
    A.busy = true;
    let text = '', stopped = false;
    const calls = [];
    try {
      let res;
      for (let tries = 0; ; tries++) {
        res = await fetch(api + '/chat/completions', {
          method: 'POST', signal: controller.signal,
          headers: Object.assign({ 'Content-Type': 'application/json' }, auth(k)),
          body: JSON.stringify(body)
        });
        if (res.ok) break;
        const msg = await errText(res);
        // Providers and models differ in the settings they take: adjust and ask once more.
        if (tries < 2 && res.status === 400 && /temperature/i.test(msg) && 'temperature' in body) { delete body.temperature; continue; }
        if (tries < 2 && (res.status === 400 || res.status === 422) && /max_(completion_)?tokens/i.test(msg)) {
          const other = maxParam === 'max_tokens' ? 'max_completion_tokens' : 'max_tokens';
          body[other] = body[maxParam]; delete body[maxParam]; maxParam = other; continue;
        }
        throw fail(res, msg);
      }
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (!data || data === '[DONE]') continue;
          let j; try { j = JSON.parse(data); } catch (e) { continue; }
          if (j.error) throw new Error(j.error.message || `${p.name} stopped with an error`);
          const d = j.choices && j.choices[0] && j.choices[0].delta;
          if (!d) continue;
          if (d.content) { text += d.content; if (onToken) onToken(clean(text)); }
          (d.tool_calls || []).forEach((tc) => {
            const n = tc.index || 0;
            const c = calls[n] || (calls[n] = { name: '', argText: '' });
            if (tc.function && tc.function.name) c.name += tc.function.name;
            if (tc.function && tc.function.arguments) c.argText += tc.function.arguments;
          });
        }
      }
    } catch (e) {
      if (e.name !== 'AbortError') throw e;
      stopped = true;
    } finally { A.busy = false; controller = null; }
    const parsed = calls.filter(Boolean).map((c) => { let args = {}; try { args = JSON.parse(c.argText || '{}'); } catch (e) { args = { _bad: c.argText }; } return { name: c.name, args }; });
    return { text: clean(text).trim(), calls: stopped ? [] : parsed, stopped };
  }
  /** Just the text of a chat reply. */
  async function write(messages, opts = {}) { return (await chat(messages, opts)).text; }
  function stop() { if (controller) controller.abort(); }

  window.AI = { state: () => A, providers, provider: info, setProvider, baseUrl, setBaseUrl, key, setKey, hasKey, clear, models, model, setModel, label, check, chat, write, stop };
})();

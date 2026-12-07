/* Sentence embeddings in the browser (all-MiniLM-L6-v2 via transformers.js).
   The model is downloaded once (~23 MB) and cached by the browser. Your text never leaves your device.
   Vectors are cached in IndexedDB so suggestions are instant on the next visit. */
(function () {
  const MODEL = 'Xenova/all-MiniLM-L6-v2';
  const CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1';
  const DB_NAME = 'pmreports-embeddings-' + MODEL.replace(/\W/g, '_');
  const STORE = 'vec';

  const E = { status: 'off', progress: 0, error: null, mode: null };
  const listeners = new Set();
  const cache = new Map();          // normalised text -> Float32Array
  const inflight = new Map();       // normalised text -> Promise
  const files = {};                 // download progress per file
  let backend = null;
  let db = null;
  let startPromise = null;
  const bgQueue = new Set();
  let bgRunning = false;

  const norm = (t) => String(t || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const emit = () => listeners.forEach((f) => { try { f(E); } catch (e) {} });

  function onProgress(p) {
    if (!p || !p.file) return;
    if (p.status === 'progress' || p.status === 'done') {
      files[p.file] = { loaded: p.loaded || (files[p.file] && files[p.file].total) || 0, total: p.total || (files[p.file] && files[p.file].total) || 0 };
      let l = 0, t = 0;
      Object.values(files).forEach((f) => { l += f.loaded; t += f.total; });
      E.progress = t ? l / t : 0;
      emit();
    }
  }

  function split(data, dims) {
    const n = dims[0], d = dims[dims.length - 1], out = [];
    for (let i = 0; i < n; i++) out.push(data.slice(i * d, (i + 1) * d));
    return out;
  }

  // ---------- IndexedDB cache ----------
  function openDb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function loadCache() {
    try {
      db = await openDb();
      await new Promise((res) => {
        const req = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
        req.onsuccess = () => {
          const c = req.result;
          if (c) { cache.set(c.key, new Float32Array(c.value)); c.continue(); } else res();
        };
        req.onerror = () => res();
      });
    } catch (e) { db = null; }
  }
  function persist(pairs) {
    if (!db || !pairs.length) return;
    try {
      const st = db.transaction(STORE, 'readwrite').objectStore(STORE);
      pairs.forEach(([k, v]) => st.put(v.buffer.slice(0), k));
    } catch (e) {}
  }

  // ---------- backends ----------
  function workerBackend() {
    return new Promise((resolve, reject) => {
      let w;
      try { w = new Worker('js/embed-worker.js', { type: 'module' }); } catch (e) { reject(e); return; }
      let seq = 0, settled = false;
      const pend = new Map();
      w.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === 'progress') { onProgress(m.p); return; }
        const p = pend.get(m.id); if (!p) return;
        pend.delete(m.id);
        m.ok ? p.res(m) : p.rej(new Error(m.error));
      };
      w.onerror = (ev) => {
        ev.preventDefault && ev.preventDefault();
        const err = new Error(ev.message || 'Embedding worker failed to start');
        pend.forEach((p) => p.rej(err)); pend.clear();
        if (!settled) { settled = true; reject(err); }
      };
      const call = (type, texts) => new Promise((res, rej) => {
        const id = ++seq; pend.set(id, { res, rej }); w.postMessage({ id, type, texts });
      });
      call('init').then(() => {
        settled = true;
        resolve({ embed: async (texts) => { const m = await call('embed', texts); return split(m.data, m.dims); } });
      }).catch((e) => { if (!settled) { settled = true; reject(e); } });
    });
  }

  async function mainBackend() {
    const T = await import(CDN);
    T.env.allowLocalModels = false;
    const ex = await T.pipeline('feature-extraction', MODEL, { dtype: 'q8', progress_callback: onProgress });
    return { embed: async (texts) => { const out = await ex(texts, { pooling: 'mean', normalize: true }); return split(out.data, out.dims); } };
  }

  // ---------- public API ----------
  function start() {
    if (startPromise) return startPromise;
    E.status = 'loading'; emit();
    startPromise = (async () => {
      await loadCache();
      try { backend = await workerBackend(); E.mode = 'worker'; }
      catch (e) {
        try { backend = await mainBackend(); E.mode = 'main'; }
        catch (e2) { E.status = 'error'; E.error = String(e2 && e2.message || e2); emit(); return false; }
      }
      E.status = 'ready'; E.progress = 1; emit();
      drain();
      return true;
    })();
    return startPromise;
  }

  const ready = () => E.status === 'ready';
  const get = (text) => cache.get(norm(text)) || null;

  async function embed(texts) {
    const keys = texts.map(norm);
    if (!ready()) return keys.map((k) => cache.get(k) || null);
    const missing = [...new Set(keys.filter((k) => k && !cache.has(k) && !inflight.has(k)))];
    for (let i = 0; i < missing.length; i += 16) {
      const batch = missing.slice(i, i + 16);
      const p = backend.embed(batch).then((vecs) => {
        const pairs = batch.map((k, j) => [k, vecs[j]]);
        pairs.forEach(([k, v]) => cache.set(k, v));
        persist(pairs);
      }).finally(() => batch.forEach((k) => inflight.delete(k)));
      batch.forEach((k) => inflight.set(k, p));
    }
    await Promise.all(keys.map((k) => inflight.get(k)).filter(Boolean));
    return keys.map((k) => cache.get(k) || null);
  }

  // Embed texts quietly in the background (used to pre-warm the suggestion pool).
  function warm(texts) {
    texts.forEach((t) => { const k = norm(t); if (k && !cache.has(k)) bgQueue.add(t); });
    drain();
  }
  async function drain() {
    if (bgRunning || !ready() || !bgQueue.size) return;
    bgRunning = true;
    try {
      while (bgQueue.size) {
        const batch = [...bgQueue].slice(0, 16);
        batch.forEach((t) => bgQueue.delete(t));
        try { await embed(batch); } catch (e) {}
        await new Promise((r) => setTimeout(r, 15));
      }
    } finally { bgRunning = false; emit(); }
  }

  function sim(a, b) {
    if (!a || !b) return 0;
    let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }

  window.Embed = {
    MODEL, start, ready, get, embed, warm, sim, norm,
    state: () => E,
    cacheSize: () => cache.size,
    onChange: (f) => { listeners.add(f); return () => listeners.delete(f); },
    clearCache: async () => {
      cache.clear();
      if (db) { try { db.transaction(STORE, 'readwrite').objectStore(STORE).clear(); } catch (e) {} }
      emit();
    }
  };
})();

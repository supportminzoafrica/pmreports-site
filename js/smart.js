/* Smart autocomplete: mixes word matching (instant) with sentence-embedding similarity
   (finds suggestions that mean the same thing even when the words differ).
   Tab accepts the top suggestion, arrow keys move, Enter picks the highlighted one, Esc closes. */
(function () {
  const STOP = new Set('a an the and or of to for in on at with by is are be it this that from as into our we i my'.split(' '));
  const tokens = (s) => Embed.norm(s).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w && !STOP.has(w));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function lexScore(q, c) {
    const qt = tokens(q);
    if (!qt.length) return 0;
    const ct = tokens(c);
    let hit = 0;
    for (const t of qt) {
      if (ct.some((w) => w.startsWith(t))) hit += 1;
      else if (t.length > 3 && ct.some((w) => w.includes(t) || t.startsWith(w.slice(0, 4)))) hit += 0.5;
    }
    let s = hit / qt.length;
    if (Embed.norm(c).startsWith(Embed.norm(q))) s = Math.min(1, s + 0.25);
    return s;
  }

  function uniq(list) {
    const seen = new Set(), out = [];
    for (const t of list) {
      const k = Embed.norm(t);
      if (k && !seen.has(k)) { seen.add(k); out.push(String(t).trim()); }
    }
    return out;
  }

  /** Rank candidate strings against a query. Returns [{text, score, lex, sem}] */
  async function rank(query, pool, { limit = 6, semantic = true } = {}) {
    const q = String(query || '').trim();
    const cands = uniq(pool).filter((c) => Embed.norm(c) !== Embed.norm(q));
    let qv = null;
    if (semantic && Embed.ready() && q.length >= 3) {
      try { [qv] = await Embed.embed([q]); } catch (e) { qv = null; }
    }
    const missing = [];
    const out = cands.map((text) => {
      const lex = lexScore(q, text);
      let sem = null;
      if (qv) { const v = Embed.get(text); if (v) sem = Embed.sim(qv, v); else missing.push(text); }
      const score = sem == null ? lex : 0.55 * sem + 0.45 * lex;
      return { text, lex, sem, score };
    }).filter((r) => r.lex >= 0.5 || (r.sem != null && r.sem >= 0.3));
    if (missing.length) Embed.warm(missing);
    out.sort((a, b) => b.score - a.score);
    const top = out.length ? out[0].score : 0;
    return out.filter((r) => r.lex >= 0.5 || r.score >= top * 0.6).slice(0, limit);
  }

  // ---------- dropdown ----------
  let pop = null, active = null;
  function ensurePop() {
    if (pop) return pop;
    pop = document.createElement('div');
    pop.className = 'suggest';
    pop.setAttribute('role', 'listbox');
    pop.addEventListener('mousedown', (e) => {
      const li = e.target.closest('[data-i]');
      if (!li || !active) return;
      e.preventDefault();
      active.pick(+li.dataset.i);
    });
    document.body.appendChild(pop);
    window.addEventListener('resize', () => active && active.place());
    document.addEventListener('scroll', () => active && active.place(), true);
    return pop;
  }

  function highlight(text, q) {
    const qt = tokens(q);
    if (!qt.length) return esc(text);
    return text.split(/(\s+)/).map((w) => {
      const lw = w.toLowerCase();
      const t = qt.find((t) => lw.startsWith(t));
      return t ? '<b>' + esc(w.slice(0, t.length)) + '</b>' + esc(w.slice(t.length)) : esc(w);
    }).join('');
  }

  /**
   * attach(el, opts)
   *  opts.pool:     () => string[]           all candidates for this field
   *  opts.context:  async (el) => string[]   shown when the field (or current line) is empty, already ordered
   *  opts.title:    string                   label shown on top of the dropdown
   *  opts.onAccept: (text) => void
   */
  function attach(el, opts = {}) {
    if (el._smart) return el._smart;
    const multiline = el.tagName === 'TEXTAREA';
    let items = [], sel = -1, seq = 0, timer = null, open = false, lastQ = null;

    function lineBounds() {
      if (!multiline) return [0, el.value.length];
      const v = el.value, pos = el.selectionStart;
      const s = v.lastIndexOf('\n', pos - 1) + 1;
      let e = v.indexOf('\n', pos); if (e < 0) e = v.length;
      return [s, e];
    }
    const currentQuery = () => { const [s, e] = lineBounds(); return el.value.slice(s, e).replace(/^[-•*]\s*/, ''); };

    function place() {
      if (!open) return;
      const r = el.getBoundingClientRect();
      const p = ensurePop();
      const w = Math.max(260, Math.min(r.width, 560));
      p.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
      p.style.width = w + 'px';
      const below = window.innerHeight - r.bottom;
      if (below < 240 && r.top > 260) { p.style.top = ''; p.style.bottom = (window.innerHeight - r.top + 4) + 'px'; }
      else { p.style.bottom = ''; p.style.top = (r.bottom + 4) + 'px'; }
    }

    function render(q, label) {
      const p = ensurePop();
      if (!items.length) { close(); return; }
      active = api; open = true;
      const st = Embed.state();
      const semOn = st.status === 'ready';
      p.innerHTML =
        '<div class="suggest-head"><span>' + esc(label || opts.title || 'Suggestions') + '</span>' +
        '<span class="suggest-ai ' + (semOn ? 'on' : '') + '" title="' + (semOn ? 'Ranked by meaning with sentence embeddings' : 'Smart suggestions are loading — word matching only for now') + '">' +
        (semOn ? '✦ smart' : '… loading smart') + '</span></div>' +
        items.map((it, i) =>
          '<div class="suggest-item' + (i === sel ? ' sel' : '') + '" data-i="' + i + '" role="option">' +
          '<span class="suggest-text">' + highlight(it.text, q) + '</span>' +
          (it.sem != null && it.lex < 0.34 ? '<span class="tag-sim" title="Similar meaning">≈ similar</span>' : '') +
          (i === 0 && sel < 0 ? '<kbd>Tab</kbd>' : '') + '</div>').join('') +
        '<div class="suggest-foot"><kbd>Tab</kbd> accept · <kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Esc</kbd> close</div>';
      p.style.display = 'block';
      place();
    }

    function close() {
      open = false; sel = -1; items = [];
      if (active === api && pop) { pop.style.display = 'none'; active = null; }
    }

    async function update() {
      const my = ++seq;
      const q = currentQuery().trim();
      lastQ = q;
      if (q.length < 2) {
        if (!opts.context) { close(); return; }
        const ctx = uniq(await opts.context(el) || []);
        if (my !== seq) return;
        items = ctx.slice(0, 7).map((text) => ({ text, lex: 1, sem: null }));
        sel = -1; render('', opts.contextTitle || 'Suggested for you');
        return;
      }
      const pool = opts.pool ? opts.pool() : [];
      // 1) instant word matches
      items = await rank(q, pool, { semantic: false });
      if (my !== seq) return;
      sel = -1; render(q);
      // 2) refine with meaning
      if (Embed.ready()) {
        const r = await rank(q, pool, { semantic: true });
        if (my !== seq) return;
        items = r; sel = -1; render(q);
      }
    }

    function schedule() { clearTimeout(timer); timer = setTimeout(update, 120); }

    function pick(i) {
      const it = items[i]; if (!it) return;
      if (multiline) {
        const [s, e] = lineBounds();
        const prefix = (el.value.slice(s, e).match(/^[-•*]\s*/) || [''])[0];
        el.value = el.value.slice(0, s) + prefix + it.text + el.value.slice(e);
        const caret = s + prefix.length + it.text.length;
        el.setSelectionRange(caret, caret);
      } else {
        el.value = it.text;
      }
      close();
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new CustomEvent('smart-accept', { detail: it.text, bubbles: true }));
      opts.onAccept && opts.onAccept(it.text);
      setTimeout(close, 0);
    }

    el.setAttribute('autocomplete', 'off');
    el.addEventListener('input', (e) => { if (!e.isTrusted) return; schedule(); });
    el.addEventListener('focus', schedule);
    el.addEventListener('click', () => { if (multiline) schedule(); });
    el.addEventListener('blur', () => setTimeout(close, 120));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { clearTimeout(timer); seq++; }
      if (!open || !items.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % items.length; render(lastQ); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % items.length; render(lastQ); }
      else if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); pick(sel < 0 ? 0 : sel); }
      else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); pick(sel); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });

    const api = { el, place, pick, close, refresh: schedule };
    el._smart = api;
    return api;
  }

  // ---------- classification by meaning ----------
  /** protos: [{id, texts: string[]}] → returns [{id, score}] best first, or [] if model not ready */
  async function classify(text, protos) {
    if (!Embed.ready() || !String(text || '').trim()) return [];
    const all = protos.flatMap((p) => p.texts);
    const [qv] = await Embed.embed([text]);
    await Embed.embed(all);
    return protos.map((p) => {
      const sims = p.texts.map((t) => Embed.sim(qv, Embed.get(t))).sort((a, b) => b - a);
      const top = sims.slice(0, 3);
      const score = top.length ? top.reduce((a, b) => a + b, 0) / top.length : 0;
      return { id: p.id, score };
    }).sort((a, b) => b.score - a.score);
  }

  /** Greedy clustering of short texts by meaning. Returns [{label, items}] largest first. */
  async function cluster(texts, threshold = 0.62) {
    const list = uniq(texts);
    if (!Embed.ready() || list.length < 2) return list.map((t) => ({ label: t, items: [t] }));
    const vecs = await Embed.embed(list);
    const groups = [];
    list.forEach((t, i) => {
      let best = null, bs = threshold;
      groups.forEach((g) => { const s = Embed.sim(vecs[i], g.v); if (s > bs) { bs = s; best = g; } });
      if (best) best.items.push(t); else groups.push({ label: t, v: vecs[i], items: [t] });
    });
    return groups.sort((a, b) => b.items.length - a.items.length).map((g) => ({ label: g.label, items: g.items }));
  }

  window.Smart = { attach, rank, classify, cluster, lexScore, tokens };
})();

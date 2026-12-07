/* Team sharing: a project is kept as one JSON file in a GitHub repository, so everyone sees the same plan.
   Each browser reads the file, merges it with its own changes item by item, and saves the result back.
   Reading a public repository needs no token; saving always needs one that allows "Contents: read and write".
   The token is the one from Settings → GitHub and never leaves this browser except to go to GitHub. */
(function () {
  const API = 'https://api.github.com';
  const PROXY_KEY = 'pmreports.shareProxy';
  const PASS_KEY = 'pmreports.teamPasscode';
  let defaultProxy = '';
  let defaultRepo = '';
  const normProxy = (u) => String(u || '').trim().replace(/\/+$/, '').replace(/\/api\/share$/i, '');
  const setDefaultProxy = (u, repo) => { defaultProxy = normProxy(u); defaultRepo = String(repo || '').trim(); };
  const proxyUrl = () => { try { return normProxy(localStorage.getItem(PROXY_KEY)) || defaultProxy; } catch (e) { return defaultProxy; } };
  const setProxyUrl = (u) => { try { const v = normProxy(u); v ? localStorage.setItem(PROXY_KEY, v) : localStorage.removeItem(PROXY_KEY); } catch (e) {} };
  const passcode = () => { try { return localStorage.getItem(PASS_KEY) || ''; } catch (e) { return ''; } };
  const setPasscode = (p) => { try { p ? localStorage.setItem(PASS_KEY, String(p).trim()) : localStorage.removeItem(PASS_KEY); } catch (e) {} };
  const activeProxy = (c) => {
    const p = normProxy(c && c.proxy) || proxyUrl();
    if (!p) return '';
    if (c && (c.proxy || (defaultRepo && c.repo && c.repo.toLowerCase() === defaultRepo.toLowerCase()))) return p;
    return window.GH.token() ? '' : p;
  };
  const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

  // ------------------------------------------------------------------ merging
  /** What identifies an item in a list: its id, or its time and text for log entries. */
  const keyOf = (x) => (isObj(x) ? (x.id != null ? 'i' + x.id : x.ts != null ? 't' + x.ts + '|' + (x.text || '') : null) : null);
  const keyed = (list) => Array.isArray(list) && list.every((x) => keyOf(x) !== null);

  /** Lists of items (tasks, risks, check-ins…): each item is merged on its own, so two people editing
      different tasks, or adding tasks at the same time, both keep their work. */
  function mergeList(base, mine, theirs) {
    const B = new Map(base.map((x) => [keyOf(x), x])), M = new Map(mine.map((x) => [keyOf(x), x])), T = new Map(theirs.map((x) => [keyOf(x), x]));
    const item = (k) => {
      const b = B.get(k), m = M.get(k), t = T.get(k);
      if (m && t) return merge3(b, m, t);
      if (m) return b ? (same(b, m) ? undefined : m) : m;   // they removed it: gone, unless I changed it since
      return b ? (same(b, t) ? undefined : t) : t;          // I removed it: gone, unless they changed it since
    };
    // Keep my order if I rearranged the list, otherwise theirs; then slot the other side's new items in beside their neighbours.
    const order = (l) => l.map(keyOf).filter((k) => B.has(k) && M.has(k) && T.has(k)).join('\n');
    const iMoved = order(mine) !== order(base) && order(theirs) === order(base);
    const first = iMoved ? mine : theirs, second = iMoved ? theirs : mine;
    const keys = first.map(keyOf), seen = new Set(keys);
    second.forEach((x, i) => {
      const k = keyOf(x); if (seen.has(k)) return;
      const prev = i ? keys.indexOf(keyOf(second[i - 1])) : -1;
      keys.splice(prev + 1, 0, k); seen.add(k);
    });
    let out = keys.map(item).filter((x) => x !== undefined);
    if (out.length && out.every((x) => x.id == null && x.ts != null)) out = out.sort((a, b) => b.ts - a.ts).slice(0, 300); // the activity log: newest first
    return out;
  }

  /** Three-way merge. base is what both sides last agreed on; mine is this browser; theirs is the shared file.
      A change made on one side only is kept. If both changed the very same value, this browser's change wins. */
  function merge3(base, mine, theirs) {
    if (same(mine, theirs)) return mine;
    if (same(base, mine)) return theirs;
    if (same(base, theirs)) return mine;
    if (keyed(mine) && keyed(theirs)) return mergeList(keyed(base) ? base : [], mine, theirs);
    if (isObj(mine) && isObj(theirs)) {
      const b = isObj(base) ? base : {}, out = {};
      [...new Set([...Object.keys(theirs), ...Object.keys(mine)])].forEach((k) => {
        const inB = k in b, inM = k in mine, inT = k in theirs;
        if (inM && inT) out[k] = merge3(b[k], mine[k], theirs[k]);
        else if (inM) { if (!inB || !same(b[k], mine[k])) out[k] = mine[k]; }
        else if (!inB || !same(b[k], theirs[k])) out[k] = theirs[k];
      });
      return out;
    }
    return mine;
  }

  // ------------------------------------------------------------------ the file on GitHub
  const enc = (text) => { const bytes = new TextEncoder().encode(text); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
  const dec = (b64) => { const bin = atob(String(b64).replace(/\s/g, '')); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return new TextDecoder().decode(bytes); };
  const url = (c) => `${API}/repos/${c.repo}/contents/${String(c.path).split('/').map(encodeURIComponent).join('/')}`;
  function headers(extra) {
    const h = Object.assign({ Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, extra);
    const t = window.GH.token(); if (t) h.Authorization = 'Bearer ' + t;
    return h;
  }
  function problem(res, saving) {
    const limited = res.headers.get('x-ratelimit-remaining') === '0';
    if (res.status === 401) return new Error('GitHub didn’t accept the token. Check it in Settings → GitHub.');
    if (limited) return new Error('GitHub’s hourly limit is used up for now. It picks up again by itself' + (window.GH.token() ? '.' : '; adding a token in Settings → GitHub raises the limit.'));
    if (saving && (res.status === 403 || res.status === 404)) return new Error('You can see this project but not save to it. Your GitHub token needs “Contents: read and write” on the repository.');
    if (res.status === 403) return new Error('GitHub refused access to the repository. Check that your token covers it.');
    if (res.status === 404) return new Error('The repository wasn’t found. If it is private, add a GitHub token that can read it.');
    return new Error(`GitHub answered with an error (${res.status}).`);
  }

  async function proxyProblem(res, saving) {
    let detail = '';
    try { const j = await res.json(); detail = j && j.error ? j.error : ''; } catch (e) {}
    if (res.status === 401) {
      const msg = passcode()
        ? 'Incorrect team passcode. Update it in Settings → Team sharing.'
        : (saving ? 'Enter the team passcode to save your changes for the team.' : (detail || 'Enter the team passcode to view this project.'));
      const err = new Error(msg); err.code = 'PASSCODE'; return err;
    }
    return new Error(detail || `Sync service answered with an error (${res.status}).`);
  }

  /** Is the repository there, is it private, may this person save to it? */
  async function repo(name) {
    const p = activeProxy({ repo: name });
    if (p) return { private: false, canPush: true, viaProxy: true };
    const res = await fetch(`${API}/repos/${name}`, { headers: headers(), cache: 'no-store' });
    if (!res.ok) throw problem(res);
    const j = await res.json();
    return { private: !!j.private, canPush: !!(j.permissions && j.permissions.push) };
  }

  async function verifyPasscode(code, proxyOverride) {
    const p = normProxy(proxyOverride) || proxyUrl();
    if (!p) throw new Error('Add the Vercel sync service URL first.');
    const res = await fetch(`${p}/api/share?action=verify`, { method: 'POST', headers: { 'X-Team-Passcode': String(code || '').trim() } });
    if (!res.ok) throw await proxyProblem(res, true);
    return true;
  }

  /** Read the file. Returns { text, sha, etag }, { unchanged: true } when it still matches etag, or { missing: true }. */
  async function read(c, etag) {
    const p = activeProxy(c);
    if (p) {
      const h = {};
      if (etag) h['If-None-Match'] = etag;
      if (passcode()) h['X-Team-Passcode'] = passcode();
      const res = await fetch(`${p}/api/share?repo=${encodeURIComponent(c.repo)}&path=${encodeURIComponent(c.path)}`, { headers: h, cache: 'no-store' });
      if (res.status === 304) return { unchanged: true };
      if (res.status === 404) {
        let j = null; try { j = await res.json(); } catch (e) {}
        if (j && j.missing) return { missing: true };
        throw new Error((j && j.error) || 'The repository wasn’t found on the sync service.');
      }
      if (!res.ok) throw await proxyProblem(res);
      const j = await res.json();
      return { text: dec(j.content), sha: j.sha, etag: res.headers.get('etag') || '' };
    }
    const res = await fetch(url(c), { headers: headers(etag ? { 'If-None-Match': etag } : null), cache: 'no-store' });
    if (res.status === 304) return { unchanged: true };
    if (res.status === 404) { await repo(c.repo); return { missing: true }; } // the repository is there, the file isn't yet
    if (!res.ok) throw problem(res);
    const j = await res.json();
    let b64 = j.encoding === 'base64' ? j.content : '';
    if (!b64) { // files over 1 MB come without their content: fetch it by its id
      const blob = await fetch(`${API}/repos/${c.repo}/git/blobs/${j.sha}`, { headers: headers(), cache: 'no-store' });
      if (!blob.ok) throw problem(blob);
      b64 = (await blob.json()).content;
    }
    return { text: dec(b64), sha: j.sha, etag: res.headers.get('etag') || '' };
  }

  /** Save the file. sha is the version this replaces (none for a new file).
      Returns { sha }, or { conflict: true } when someone else saved first. */
  async function write(c, text, sha, message) {
    const p = activeProxy(c);
    if (p) {
      const body = { message, content: enc(text) };
      if (sha) body.sha = sha;
      const h = { 'Content-Type': 'application/json' };
      if (passcode()) h['X-Team-Passcode'] = passcode();
      const res = await fetch(`${p}/api/share?repo=${encodeURIComponent(c.repo)}&path=${encodeURIComponent(c.path)}`, { method: 'PUT', headers: h, body: JSON.stringify(body) });
      if (res.status === 409 || res.status === 422) return { conflict: true };
      if (!res.ok) throw await proxyProblem(res, true);
      const j = await res.json();
      return { sha: j.content.sha };
    }
    const body = { message, content: enc(text) };
    if (sha) body.sha = sha;
    const res = await fetch(url(c), { method: 'PUT', headers: headers({ 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
    if (res.status === 409 || res.status === 422) return { conflict: true };
    if (!res.ok) throw problem(res, true);
    const j = await res.json();
    return { sha: j.content.sha };
  }

  window.Share = { merge3, same, repo, read, write, setDefaultProxy, proxyUrl, setProxyUrl, passcode, setPasscode, activeProxy, verifyPasscode };
})();

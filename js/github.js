/* GitHub "plugs": link tasks to issues and pull requests, create issues, import issues,
   and sync status (a closed issue or merged PR can mark its task done).
   Public repositories work without a token (GitHub allows 60 requests an hour).
   For private repositories, or to create issues in one click, add a fine-grained token in Settings.
   The token is kept only in this browser and is never included in backups. */
(function () {
  const TOKEN_KEY = 'pmreports.githubToken';
  const API = 'https://api.github.com';

  const token = () => { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } };
  const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t.trim()) : localStorage.removeItem(TOKEN_KEY); } catch (e) {} };

  /** 'https://github.com/owner/repo(.git)(/...)' or 'owner/repo' → 'owner/repo' */
  function repoPath(url) {
    if (!url) return null;
    const s = String(url).trim();
    let m = s.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/#?]|$)/i);
    if (m) return m[1] + '/' + m[2];
    m = s.match(/^([\w.-]+)\/([\w.-]+)$/);
    return m ? m[1] + '/' + m[2] : null;
  }

  /** Issue/PR reference: full URL, 'owner/repo#12', or '#12' / '12' with a default repo. */
  function parseRef(ref, defaultRepo) {
    if (!ref) return null;
    const s = String(ref).trim();
    let m = s.match(/github\.com\/([\w.-]+\/[\w.-]+)\/(issues|pull)\/(\d+)/i);
    if (m) return { repo: m[1], number: +m[3], kind: m[2] === 'pull' ? 'pull' : 'issue', url: `https://github.com/${m[1]}/${m[2]}/${m[3]}` };
    m = s.match(/^([\w.-]+\/[\w.-]+)#(\d+)$/);
    if (m) return { repo: m[1], number: +m[2], kind: 'issue', url: `https://github.com/${m[1]}/issues/${m[2]}` };
    m = s.match(/^#?(\d+)$/);
    if (m && defaultRepo) return { repo: defaultRepo, number: +m[1], kind: 'issue', url: `https://github.com/${defaultRepo}/issues/${m[1]}` };
    return null;
  }

  async function call(path, opts = {}) {
    const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    const t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    if (opts.body) headers['Content-Type'] = 'application/json';
    const res = await fetch(API + path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
    if (!res.ok) {
      let msg = res.status + ' ' + res.statusText;
      if (res.status === 404) msg = 'Repository not found (is it private? add a token in Settings)';
      if (res.status === 401) msg = 'The GitHub token was rejected';
      if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0') msg = 'GitHub rate limit reached — try again later or add a token in Settings';
      throw new Error(msg);
    }
    return res.json();
  }

  /** All issues and PRs (up to 300 most recent) of a repo, keyed by number. */
  async function fetchRepo(repo) {
    const out = new Map();
    for (let page = 1; page <= 3; page++) {
      const list = await call(`/repos/${repo}/issues?state=all&per_page=100&page=${page}&sort=updated`);
      list.forEach((i) => out.set(i.number, { number: i.number, title: i.title, state: i.state, url: i.html_url, isPull: !!i.pull_request, body: i.body || '', labels: (i.labels || []).map((l) => l.name), updated: i.updated_at }));
      if (list.length < 100) break;
    }
    if ([...out.values()].some((i) => i.isPull && i.state === 'closed')) {
      const pulls = await call(`/repos/${repo}/pulls?state=closed&per_page=100&sort=updated&direction=desc`);
      pulls.forEach((p) => { const i = out.get(p.number); if (i) i.merged = !!p.merged_at; });
    }
    return out;
  }

  function newIssueUrl(repo, title, body) {
    const u = `https://github.com/${repo}/issues/new?title=${encodeURIComponent(title)}`;
    const withBody = u + `&body=${encodeURIComponent(body || '')}`;
    return withBody.length < 7500 ? withBody : u;
  }

  async function createIssue(repo, title, body) {
    if (!token()) { window.open(newIssueUrl(repo, title, body), '_blank', 'noopener'); return null; }
    const i = await call(`/repos/${repo}/issues`, { method: 'POST', body: { title, body } });
    return { repo, number: i.number, kind: 'issue', url: i.html_url, state: i.state, title: i.title };
  }

  /** A short label for a status. */
  function stateOf(info) {
    if (!info) return null;
    if (info.isPull) return info.merged ? 'merged' : info.state === 'closed' ? 'closed' : 'open';
    return info.state;
  }

  window.GH = { token, setToken, repoPath, parseRef, fetchRepo, newIssueUrl, createIssue, stateOf, call };
})();

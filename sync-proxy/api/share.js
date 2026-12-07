const crypto = require('crypto');

const API = 'https://api.github.com';

function corsOrigin(origin) {
  if (!origin) return '';
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return origin;
  const allowed = (process.env.ALLOWED_ORIGIN || 'https://supportminzoafrica.github.io')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return allowed.includes(origin.replace(/\/+$/, '')) ? origin : '';
}

function setCors(req, res) {
  const origin = corsOrigin(req.headers.origin);
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, If-None-Match, X-Team-Passcode');
  res.setHeader('Access-Control-Expose-Headers', 'ETag');
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (!ba.length || ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function checkPasscode(req) {
  const expected = process.env.TEAM_PASSCODE || '';
  if (!expected) return false;
  return safeEqual(req.headers['x-team-passcode'] || '', expected);
}

function validateTarget(repo, path) {
  const allowedRepos = (process.env.ALLOWED_REPOS || 'supportminzoafrica/pmdata')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return 'Invalid repository name';
  if (!allowedRepos.includes(repo.toLowerCase())) return `Repository "${repo}" is not enabled on this sync proxy`;
  if (!path || !/\.json$/i.test(path) || path.includes('..') || path.includes('\\')) return 'Invalid JSON file path';
  return '';
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function ghHeaders(token, extra) {
  return Object.assign(
    {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      Authorization: 'Bearer ' + token,
      'User-Agent': 'pmreports-sync-proxy'
    },
    extra
  );
}

module.exports = async function handler(req, res) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  const token = process.env.GITHUB_TOKEN || '';
  if (!token) return res.status(500).json({ error: 'Sync proxy is missing GITHUB_TOKEN' });

  const url = new URL(req.url, 'http://localhost');
  const action = url.searchParams.get('action') || '';

  if (req.method === 'POST' && action === 'verify') {
    if (!process.env.TEAM_PASSCODE) return res.status(500).json({ error: 'Sync proxy is missing TEAM_PASSCODE' });
    if (!checkPasscode(req)) return res.status(401).json({ error: 'Incorrect team passcode' });
    return res.status(200).json({ ok: true });
  }

  const repo = String(url.searchParams.get('repo') || '').trim();
  const path = String(url.searchParams.get('path') || '').trim().replace(/^\/+/, '');
  const targetErr = validateTarget(repo, path);
  if (targetErr) return res.status(400).json({ error: targetErr });

  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  const ghUrl = `${API}/repos/${repo}/contents/${encodedPath}`;

  if (req.method === 'GET') {
    if (process.env.REQUIRE_PASSCODE_ON_READ === 'true' && !checkPasscode(req)) {
      return res.status(401).json({ error: 'Enter the team passcode to view this project' });
    }
    const extra = {};
    if (req.headers['if-none-match']) extra['If-None-Match'] = req.headers['if-none-match'];
    const ghRes = await fetch(ghUrl, { headers: ghHeaders(token, extra), cache: 'no-store' });
    const etag = ghRes.headers.get('etag');
    if (etag) res.setHeader('ETag', etag);

    if (ghRes.status === 304) return res.status(304).end();
    if (ghRes.status === 404) {
      const repoRes = await fetch(`${API}/repos/${repo}`, { headers: ghHeaders(token), cache: 'no-store' });
      if (repoRes.ok) return res.status(404).json({ missing: true });
      return res.status(404).json({ error: 'Repository not found or token lacks access' });
    }
    if (!ghRes.ok) {
      const err = await ghRes.text();
      return res.status(ghRes.status).json({ error: err || ghRes.statusText });
    }
    const j = await ghRes.json();
    let content = j.encoding === 'base64' ? j.content : '';
    if (!content) {
      const blobRes = await fetch(`${API}/repos/${repo}/git/blobs/${j.sha}`, { headers: ghHeaders(token), cache: 'no-store' });
      if (!blobRes.ok) return res.status(blobRes.status).json({ error: 'Could not read project blob' });
      content = (await blobRes.json()).content;
    }
    return res.status(200).json({ content, encoding: 'base64', sha: j.sha });
  }

  if (req.method === 'PUT') {
    if (!process.env.TEAM_PASSCODE) return res.status(500).json({ error: 'Sync proxy is missing TEAM_PASSCODE' });
    if (!checkPasscode(req)) return res.status(401).json({ error: 'Incorrect or missing team passcode' });

    let body;
    try { body = await readJsonBody(req); } catch (e) { return res.status(400).json({ error: 'Invalid JSON body' }); }
    if (!body || typeof body.content !== 'string') return res.status(400).json({ error: 'Missing file content' });

    const putBody = { message: String(body.message || 'pm: update project'), content: body.content };
    if (body.sha) putBody.sha = body.sha;

    const ghRes = await fetch(ghUrl, {
      method: 'PUT',
      headers: ghHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(putBody)
    });
    if (ghRes.status === 409 || ghRes.status === 422) return res.status(409).json({ conflict: true });
    if (!ghRes.ok) {
      const err = await ghRes.text();
      return res.status(ghRes.status).json({ error: err || ghRes.statusText });
    }
    const j = await ghRes.json();
    return res.status(200).json({ content: { sha: j.content.sha } });
  }

  return res.status(405).json({ error: 'Method not allowed' });
};

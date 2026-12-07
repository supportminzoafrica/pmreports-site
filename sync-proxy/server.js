const fs = require('fs');
const http = require('http');
const path = require('path');
const handler = require('./api/share');

// Load local .env if present (no external dependencies required).
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]] !== undefined) continue;
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
} catch (e) {}

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';

const server = http.createServer(async (req, res) => {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => {
    if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(data));
    return res;
  };

  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') {
    return res.status(200).json({ ok: true });
  }
  if (url.pathname === '/api/share' || url.pathname === '/') {
    try {
      await handler(req, res);
    } catch (e) {
      if (!res.headersSent) res.status(500).json({ error: e.message || 'Internal error' });
      else res.end();
    }
    return;
  }
  res.status(404).json({ error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(`pmreports sync proxy listening on http://${HOST}:${PORT}`);
});

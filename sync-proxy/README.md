# pmreports Sync Proxy (Dokploy / VPS / Vercel)

Tiny zero-dependency sync proxy so teammates can sync `supportminzoafrica/pmdata` without creating personal GitHub tokens.

## Environment variables

| Name | Required | Value |
|---|---|---|
| `GITHUB_TOKEN` | Yes | Fine-grained GitHub PAT with **Contents: read and write** on `supportminzoafrica/pmdata` |
| `TEAM_PASSCODE` | Yes | Shared team passcode teammates enter once in the app |
| `ALLOWED_REPOS` | No | Comma-separated repos (defaults to `supportminzoafrica/pmdata`) |
| `ALLOWED_ORIGIN` | No | Comma-separated browser origins (defaults to `https://supportminzoafrica.github.io`; `localhost` is always allowed) |
| `REQUIRE_PASSCODE_ON_READ` | No | Set to `true` if you make `pmdata` private and want reads gated by the passcode too |
| `PORT` / `HOST` | VPS/Dokploy | Listen port and host for `server.js` (defaults to `8787` and `0.0.0.0`) |

## Option A: Dokploy (VPS)

1. In Dokploy, create a new **Application** in your project and connect your GitHub provider to `Issimonmutunga/pmreports` (`main` branch).
2. Set **Build Type** to **Dockerfile**, **Build Path / Context** to `sync-proxy`, and **Docker File** to `Dockerfile` (or `sync-proxy/Dockerfile` if using repo root context).
3. Under **Environment**, add:
   - `GITHUB_TOKEN=github_pat_...`
   - `TEAM_PASSCODE=your-team-passcode`
4. Under **Domains**, add a domain (e.g. `pm-sync.yourdomain.com` or a `traefik.me` / `sslip.io` domain), enable **HTTPS** (Let's Encrypt), and set **Container Port** to `8787`.
5. Click **Deploy**, then test `https://your-domain/health` (should return `{"ok":true}`).

## Option B: Vercel

```powershell
vercel --cwd sync-proxy --prod
```

Or import this repo in Vercel with **Root Directory** set to `sync-proxy` and set `GITHUB_TOKEN` and `TEAM_PASSCODE` in Vercel Environment Variables.

## Connect the site

Paste your HTTPS proxy URL into **Settings → Team sharing → Vercel sync service URL** (works for any HTTPS proxy URL, Dokploy or Vercel), or send it to me to hardcode as `DEFAULT_PROXY` in `js/app.js` and redeploy once.

# PoE2 Character Tracker

Personal, read-only tracker for Path of Exile 2 character data, built on the official
GGG API. Angular 22 frontend, Python server that handles OAuth, caching, and rate limits.

![PoE2 Character Tracker dashboard](docs/screenshot.png)

`Angular 22` · `Python 3 (stdlib)` · `GGG OAuth 2.1 PKCE` · `MIT`

## Features

- **Connect your account.** OAuth 2.1 with PKCE against the official GGG endpoints.
  Tokens stay server-side; the browser never sees them.
- **Overview.** Level, XP progress against the official cumulative level table
  (1–100), and quick counts for gear, skills, passives, and jewels.
- **Equipment.** Cards mapped from GGG's `inventoryId` (never item order), with rarity
  colors, item level, and expandable properties, requirements, and every explicit and
  implicit mod.
- **Skills.** Active skills with gem-tab variants and their socketed support gems.
- **Passives.** Allocated node hashes, specialisations, overrides, and quest stats,
  shown exactly as the API returns them.
- **History.** Local SQLite snapshots of XP, level, and gear taken when they change,
  charted as an XP sparkline.
- **API archive.** The full raw character response as expandable JSON, plus account
  leagues with your current one marked when the client's scope allows.
- **Rate-limit aware.** GGG throttling headers are honored; cached data stays visible
  with its age instead of blanking the page.
- **Responsive.** Dark data-workbench styling that holds from ultrawide down to phone.

## How it works

```
Browser (Angular 22 build)
   │  same-origin fetch, no tokens in JS
   ▼
Python server (stdlib only, port 8090)
   ├── serves the Angular build (SPA fallback)
   ├── OAuth 2.1 PKCE proxy, callback on port 8080
   ├── rate-limit + cache layer over the GGG API
   └── SQLite snapshot store (data/tracker.db)
   ▼
GGG API — api.pathofexile.com
   GET /profile · /character/poe2 · /character/poe2/{name} · /account/leagues/poe2
```

The character API is account-scoped: the server can only read characters of the
account that authorized it. There is no public deep API for arbitrary characters.

## Quick start

Install Git, Python 3, and Node.js with npm. The tested versions are Python 3.14.9
and Node.js 26.12.1. You do not need a Python package manager, API key, or any
files from the original developer's computer.

```bash
git clone https://github.com/T-J-DEV/poe2-tracker.git
cd poe2-tracker
cd web && npm ci && npm run build && cd ..
python3 server.py
```

Open http://127.0.0.1:8090 and click **Connect account**. Sign in to your own
Path of Exile account in the authorization tab. If the browser blocks the tab,
use the copyable link in the app. Leave the server running while you use it.

If `npm ci` fails, check your Node.js version and network access to the npm
registry. If the browser cannot connect, make sure ports 8090 and 8080 are free
before starting the server. Build the Angular UI before starting the server;
otherwise the server falls back to the older single-file page.

- UI: http://127.0.0.1:8090 · OAuth callback: http://127.0.0.1:8080/callback
- All state lives in `data/` (tokens, SQLite history, API cache). Gitignored.
- The public client `dillapoe2stat` requests `account:profile account:characters`.
  It has no secret; GGG currently accepts no new app registrations. The client is not
  registered for `account:leagues`, so requesting it makes GGG reject the whole
  authorize request ("An unsupported scope was requested"); the Leagues pane therefore
  degrades to an explanatory notice and character data is unaffected.
- If the access token expires without a refresh token, the app shows Connect again.
  Re-linking is a one-click consent in your browser.

## Windows 11

Dependencies (the server is stdlib Python, so nothing else is needed at runtime).
The versions below were tested on Linux; the Windows commands use the same tools.

| Tool | Needed for | Version tested on Linux | Download |
|------|-----------|-------------|----------|
| Python 3 | server + OAuth proxy | 3.14.9 | https://www.python.org/downloads/ |
| Node.js + npm | building the Angular UI | v26.12.1 / npm 12.2.2 | https://nodejs.org/ |
| Git | cloning | 2.53.0 | https://git-scm.com/downloads |

In the Python installer, tick **Add python.exe to PATH**. On Windows the command is
`python`, not `python3`.

```powershell
git clone https://github.com/T-J-DEV/poe2-tracker.git
cd poe2-tracker
cd web
npm.cmd ci
npm.cmd run build
cd ..
python server.py
```

Then open http://127.0.0.1:8090. The server binds to loopback only, so no firewall
rule or port forward is needed. Ports used: 8090 (UI) and 8080 (OAuth callback).

## What the data does and does not include

The character endpoint provides level and XP, equipment with mods and requirements,
skills and gems, passive allocation data, and profile basics. It does not provide
calculated life, mana, energy shield, resistances, attribute totals, DPS, or defenses.
This tracker shows what is returned and never invents the rest.

## Development

- Tested on Linux with Python 3.14.9, Node 26.12.1, and Git 2.53.0.
- Rebuild the UI after changes: `cd web && npx ng build`. The server picks up
  `web/dist/web/browser` on the next request.
- Angular CLI compiles `web/src/styles.scss` during `npm run build`. That file
  generates the Angular Material dark theme and the tracker layout; no Sass
  command or external stylesheet is needed.
- `web/node_modules`, `web/dist`, and `data/` are gitignored.
- The legacy single-file UI remains at `index.html` and is served when no Angular
  build is present.

## Notes

- Snapshots are recorded locally when XP, level, or equipped items change. The
  progression chart builds up over sessions.
- This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

## License

MIT. See [LICENSE](LICENSE).
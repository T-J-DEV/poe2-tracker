<div align="center">

# PoE2 Character Tracker

Read-only Path of Exile 2 character data on the official GGG API. Angular 22 frontend, stdlib-only Python server.

![Python](https://img.shields.io/badge/Python-3.14-3776AB?logo=python&logoColor=white)
![Angular](https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white)
![GGG API](https://img.shields.io/badge/GGG%20API-OAuth%202.1-e8590c)
![Local-first](https://img.shields.io/badge/data-stays%20local-2da44e)
![License MIT](https://img.shields.io/badge/License-MIT-8b5cf6)

</div>

![PoE2 Character Tracker dashboard](docs/screenshot.png)

![PoE2 live character details](docs/screenshot-character-detail.png)

## Features

| Page | What you see |
|------|--------------|
| Overview | Level and XP against the official cumulative level table (1–100), plus quick counts for gear, skills, passives, and jewels |
| Equipment | Cards mapped from GGG's `inventoryId`, never item order, with rarity colors, item level, and expandable properties, requirements, and every explicit and implicit mod |
| Skills | Active skills with gem-tab variants and their socketed support gems |
| Passives | Allocated node hashes, specialisations, overrides, and quest stats, shown exactly as the API returns them |
| History | Local SQLite snapshots of XP, level, and gear taken when they change, charted as an XP sparkline |
| API archive | The full raw character response as expandable JSON, plus account leagues |

- OAuth 2.1 with PKCE against the official GGG endpoints. Tokens stay server-side. The browser never sees them.
- GGG throttling headers are honored. Cached data stays visible with its age instead of blanking the page.
- Dark data-workbench styling that holds from ultrawide down to phone.

## How it works

The Python server serves the Angular build, proxies OAuth, caches GGG responses, and records local snapshots. It uses only the standard library.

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

The character API is account-scoped: the server can only read characters of the account that authorized it. There is no public deep API for arbitrary characters.

## Quick start

Install Git, Python 3, and Node.js with npm. The tested versions are Python 3.14.9 and Node.js 26.12.1. You do not need a Python package manager, an API key, or any files from the original developer's computer.

```bash
git clone https://github.com/T-J-DEV/poe2-tracker.git
cd poe2-tracker
python3 run.py
```

On Windows, use `python run.py`. The launcher installs the locked Angular packages on first run, builds the UI, and starts the Python server. Open http://127.0.0.1:8090, click **Connect account**, and sign in to your own Path of Exile account in the authorization tab. Leave the server running while you use it.

| What | Where |
|------|-------|
| UI | http://127.0.0.1:8090 |
| OAuth callback | http://127.0.0.1:8080/callback |
| State: tokens, SQLite history, API cache | `data/`, gitignored |

If installation fails, check your Node.js version and network access to the npm registry. If the server cannot start, make sure ports 8090 and 8080 are free. If the access token expires without a refresh token, the app shows Connect again. Re-linking is a one-click consent in your browser.

<details>
<summary><strong>GGG client and scope notes</strong></summary>

- The public client `dillapoe2stat` requests `account:profile account:characters`. It has no secret. GGG currently accepts no new app registrations.
- The client is not registered for `account:leagues`, so requesting it makes GGG reject the whole authorize request ("An unsupported scope was requested"). The Leagues pane degrades to an explanatory notice. Character data is unaffected.
- If the browser blocks the authorization tab, use the copyable link in the app.

</details>

<details>
<summary><strong>Windows 11</strong></summary>

The Windows commands use the same tools as Linux. Install Python 3 (select **Add python.exe to PATH**), Node.js with npm, and Git. The versions below were tested on Linux, not Windows.

| Tool | Version tested on Linux | Download |
|------|-------------------------|----------|
| Python 3 | 3.14.9 | https://www.python.org/downloads/ |
| Node.js with npm | v26.12.1, npm 12.2.2 | https://nodejs.org/ |
| Git | 2.53.0 | https://git-scm.com/downloads |

```powershell
git clone https://github.com/T-J-DEV/poe2-tracker.git
cd poe2-tracker
python run.py
```

Open http://127.0.0.1:8090. Both servers bind to loopback only, so no firewall rule or port forward is needed. Ports used: 8090 (UI) and 8080 (OAuth callback).

</details>

## What the data does and does not include

**Returned by the API.** Level and XP, equipment with mods and requirements, skills and gems, passive allocation data, and profile basics.

**Not returned.** Calculated life, mana, energy shield, resistances, attribute totals, DPS, and defenses. This tracker shows what is returned and never invents the rest.

<details>
<summary><strong>Development</strong></summary>

- Dev mode: `python3 run.py dev` from the repository root (`python run.py dev` on Windows). Angular CLI serves a development build with source maps and live reload, so the Angular DevTools browser extension can inspect components and injectors. The Python API and OAuth callback run alongside it. The dev server proxies `/api` and `/auth` to 8090, and the OAuth callback returns to 4200 in this mode. Press Ctrl+C to stop both servers. Stop a normal tracker instance before switching modes, since both need ports 8090 and 8080.
- Manual control: start the Python server from the repository root, run `npm ci` in `web/` first, then `npm run serve` in another terminal. Set `POE2_DEV=1` for the Python server if you want the OAuth callback tab to return to 4200. For a standalone build, use `npm run build` in `web/` and open 8090. Angular CLI compiles `web/src/styles.scss`, including the Material dark theme.
- Frontend quality gates: `npm test -- --watch=false` (or `ng test --watch=false`) for the Vitest suite, `npm run lint` (or `ng lint`) for ESLint, `npm run format:check` or `npm run format` for Prettier.
- Python regression suite: `python3 -m unittest test_server test_run` from the repository root runs the server and launcher tests without npm, a browser, or GGG credentials.
- The launcher checks `web/package-lock.json` and `web/package.json` before each run and reruns `npm ci` when they change. `web/node_modules`, `web/dist`, and `data/` are gitignored. The legacy single-file UI remains at `index.html` as a fallback when someone starts `server.py` without an Angular build.

</details>

## Contributors

Thanks to [@TinyMemoria](https://github.com/TinyMemoria) for the developer workflow improvements in [PR #1](https://github.com/T-J-DEV/poe2-tracker/pull/1): `npm start` now launches the Python backend alongside the frontend, `npm run format` wires up Prettier, and the analytics prompt is suppressed.

## Notes

- Snapshots are recorded locally when XP, level, or equipped items change. The progression chart builds up over sessions.
- This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

## License

MIT. See [LICENSE](LICENSE).
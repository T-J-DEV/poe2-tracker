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
- **Leagues and API archive.** Account leagues with your current one marked, plus the
  full raw character response as expandable JSON.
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

```bash
git clone https://github.com/T-J-DEV/poe2-tracker.git
cd poe2-tracker
cd web && npm install && npx ng build && cd ..
python3 server.py
```

Open http://127.0.0.1:8090 and click **Connect account**. Approval happens in your
own logged-in browser session; the app shows a copyable link if the popup is blocked.

- UI: http://127.0.0.1:8090 · OAuth callback: http://127.0.0.1:8080/callback
- All state lives in `data/` (tokens, SQLite history, API cache). Gitignored.
- The public client `dillapoe2stat` requests `account:profile account:characters
  account:leagues`. It has no secret; GGG currently accepts no new app registrations.
- If the access token expires without a refresh token, the app shows Connect again.
  Re-linking is a one-click consent in your browser.

## What the data does and does not include

The character endpoint provides level and XP, equipment with mods and requirements,
skills and gems, passive allocation data, and profile basics. It does not provide
calculated life, mana, energy shield, resistances, attribute totals, DPS, or defenses.
This tracker shows what is returned and never invents the rest.

## Development

- Rebuild the UI after changes: `cd web && npx ng build`. The server picks up
  `web/dist/web/browser` on the next request.
- The Python server has no dependencies. The Angular app uses the Angular CLI.
- `web/node_modules`, `web/dist`, and `data/` are gitignored.
- The legacy single-file UI remains at `index.html` and is served when no Angular
  build is present.

## Notes

- Snapshots are recorded locally when XP, level, or equipped items change. The
  progression chart builds up over sessions.
- This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

## License

MIT. See [LICENSE](LICENSE).
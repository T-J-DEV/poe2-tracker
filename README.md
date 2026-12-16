# PoE2 Character Tracker

Local read-only tracker for Path of Exile 2 character data via the official GGG API.

## What it does

- Angular 22 standalone UI (signals, no router) served by the Python server.
- OAuth 2.1 (PKCE, public client) connection to a GGG account.
- Shows character overview, equipment (mapped by `inventoryId`), skills, passives,
  progression history (SQLite), account leagues, and the raw API response.
- Server-side proxy keeps the OAuth token out of the browser.
- Honors GGG rate-limit headers; keeps cached data visible while throttled.

## Run

```
cd web && npm install && npx ng build   # once, and after UI changes
cd .. && python3 server.py
```

- UI: http://127.0.0.1:8090 (serves `web/dist/web/browser`, SPA fallback)
- OAuth callback: http://127.0.0.1:8080/callback (registered redirect)
- State lives in `data/` (tokens, SQLite history, API cache). Gitignored.

The Python server is stdlib only. The Angular app builds with the Angular CLI;
`data/`, `web/node_modules`, and `web/dist` are gitignored. The legacy single-file
UI remains at `index.html` and is served when the Angular build is absent.

## Notes

- Public client `dillapoe2stat` (no secret). Scopes: `account:profile account:characters account:leagues`.
- Character details provide level/XP, equipment, skills, passives, and profile basics.
  Derived stats (life, mana, resistances, DPS) are not in the API and are not shown.
- Not affiliated with Grinding Gear Games.

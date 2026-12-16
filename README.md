# PoE2 Character Tracker

Local read-only tracker for Path of Exile 2 character data via the official GGG API.

## What it does

- OAuth 2.1 (PKCE, public client) connection to a GGG account.
- Shows character overview, equipment (mapped by `inventoryId`), skills, passives,
  progression history (SQLite), account leagues, and the raw API response.
- Server-side proxy keeps the OAuth token out of the browser.
- Honors GGG rate-limit headers; keeps cached data visible while throttled.

## Run

```
python3 server.py
```

- UI: http://127.0.0.1:8090
- OAuth callback: http://127.0.0.1:8080/callback (registered redirect)
- State lives in `data/` (tokens, SQLite history, API cache). Gitignored.

Stdlib only, no dependencies.

## Notes

- Public client `dillapoe2stat` (no secret). Scopes: `account:profile account:characters account:leagues`.
- Character details provide level/XP, equipment, skills, passives, and profile basics.
  Derived stats (life, mana, resistances, DPS) are not in the API and are not shown.
- Not affiliated with Grinding Gear Games.

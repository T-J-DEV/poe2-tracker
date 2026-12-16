# Angular UI

Run the tracker from `web/`:

```bash
npm start
```

You can also run `python3 run.py dev` from the repository root. Open http://127.0.0.1:4200. Angular CLI
serves a development build with source maps and live reload; use the Angular
DevTools browser extension to inspect components and injectors. The launcher
also starts the Python API on 8090 and the OAuth callback on 8080. Angular
proxies `/api` and `/auth` to the Python server. Stop any existing tracker
server before starting the dev command.

To run the two processes separately after `npm ci` in this directory, start
`python3 server.py` from the repository root in one terminal. Run `npm run serve`
from `web/` in another. The OAuth callback returns to the dev tab when the
Python server starts with `POE2_DEV=1`.

Use `npm run format:check` and `npm run format` from `web/` to check and apply
Prettier formatting.

For the normal, built UI on http://127.0.0.1:8090, run `python3 run.py` from the
repository root. Angular CLI compiles `src/styles.scss` in both modes.

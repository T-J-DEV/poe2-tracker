# Angular UI

Run the tracker from the repository root:

```bash
python3 run.py dev
```

On Windows, use `python run.py dev`. Open http://127.0.0.1:4200. Angular CLI
serves a development build with source maps and live reload; use the Angular
DevTools browser extension to inspect components and injectors. The launcher
also starts the Python API on 8090 and the OAuth callback on 8080. Angular
proxies `/api` and `/auth` to the Python server. Stop any existing tracker
server before starting the dev command.

To run the two processes separately after `npm ci` in this directory, start
`python3 server.py` from the repository root in one terminal. Start `npm start`
from `web/` in another. The OAuth callback returns to the dev tab when the
Python server starts with `POE2_DEV=1`.

For the normal, built UI on http://127.0.0.1:8090, run `python3 run.py` from the
repository root. Angular CLI compiles `src/styles.scss` in both modes.

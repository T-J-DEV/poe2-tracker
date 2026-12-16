#!/usr/bin/env python3
"""PoE2 Player Stat Tracker — local server.

Serves the dashboard UI on http://127.0.0.1:8090 and an OAuth callback on
http://127.0.0.1:8080/callback (the redirect URI registered for the public
OAuth client). Fetches account data from GGG's documented API:
  GET https://api.pathofexile.com/profile                  -> public profile
  GET https://api.pathofexile.com/account/leagues/poe2     -> account leagues
  GET https://api.pathofexile.com/character/poe2           -> character list
  GET https://api.pathofexile.com/character/poe2/{name}    -> full character

Snapshots (level / xp / gear) are stored in data/tracker.db so the UI can
show progression over time.
"""

import base64
import hashlib
import http.server
import json
import os
import secrets
import sqlite3
import subprocess
import email.utils
import threading
import tempfile
import time
import urllib.parse
import urllib.request
from typing import Any

BASE = os.path.dirname(os.path.abspath(__file__))
WEB_DIST = os.path.join(BASE, "web", "dist", "web", "browser")
DATA_DIR = os.path.join(BASE, "data")
TOKENS_FILE = os.path.join(DATA_DIR, "tokens.json")
DB_FILE = os.path.join(DATA_DIR, "tracker.db")
CACHE_FILE = os.path.join(DATA_DIR, "api-cache.json")
UI_PORT = 8090
CB_PORT = 8080

API = "https://api.pathofexile.com"
WWW = "https://www.pathofexile.com"
CLIENT_ID = "dillapoe2stat"  # public client (PKCE, no secret)
REDIRECT_URI = f"http://127.0.0.1:{CB_PORT}/callback"
DEV_MODE = os.environ.get("POE2_DEV") == "1"
# The dillapoe2stat client is registered for these two scopes only. GGG rejects
# the whole authorize request with "An unsupported scope was requested" if any
# requested scope is not registered, so account:leagues is deliberately absent;
# get_leagues() degrades gracefully and the Leagues pane explains itself.
SCOPES = "account:profile account:characters"
LEGACY_SCOPES = "account:profile account:characters"
UA = "OAuth dillapoe2stat/1.1.0 (contact: kempy-poe2-tracker) local personal tracker"

CHAR_TTL = 30          # seconds before re-fetching the character list
CHARACTER_TTL = 30     # seconds before re-fetching a character detail
LEAGUES_TTL = 3600     # seconds before refreshing account leagues
PROFILE_TTL = 3600     # account profile rarely changes
UPDATE_CHECK_TTL = 900  # seconds between anonymous GitHub comparisons
GITHUB_COMPARE_URL = "https://api.github.com/repos/T-J-DEV/poe2-tracker/compare/{base}...main"
update_cache_at = 0.0
update_cache_data = None
update_cache_lock = threading.Lock()

state_lock = threading.Lock()
oauth_pending = {}     # {verifier, state, started_at}
char_cache: dict[str, Any] = {"ts": 0, "data": None}
profile_cache = {"ts": 0, "data": None}
api_cache_lock = threading.RLock()
account_generation = 0
token_lock = threading.RLock()
rate_limit_lock = threading.Lock()
rate_limit_until = 0.0


def prepare_data_dir():
    os.makedirs(DATA_DIR, mode=0o700, exist_ok=True)
    if os.name == "posix":
        os.chmod(DATA_DIR, 0o700)
        for path in (TOKENS_FILE, CACHE_FILE, DB_FILE, TOKENS_FILE + ".tmp", CACHE_FILE + ".tmp"):
            if os.path.islink(path):
                raise OSError(f"Refusing symlink in private storage: {path}")
            if os.path.isfile(path):
                os.chmod(path, 0o600)


def _save_private_json(path, value, **kwargs):
    prepare_data_dir()
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", dir=DATA_DIR, prefix=".tracker-", delete=False) as f:
            tmp = f.name
            json.dump(value, f, **kwargs)
        os.replace(tmp, path)
    finally:
        if tmp and os.path.exists(tmp):
            os.unlink(tmp)


def load_api_cache():
    try:
        with open(CACHE_FILE) as f:
            value = json.load(f)
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def save_api_cache(**updates):
    """Keep the last successful read so brief GGG throttles don't blank the UI."""
    with api_cache_lock:
        cache = load_api_cache()
        cache.update(updates)
        cache["updated_at"] = time.time()
        if "roster" in updates:
            cache["roster_updated_at"] = cache["updated_at"]
        if "profile" in updates:
            cache["profile_updated_at"] = cache["updated_at"]
        if "characters" in updates:
            cache["characters_updated_at"] = cache["updated_at"]
        if "leagues" in updates:
            cache["leagues_updated_at"] = cache["updated_at"]
        _save_private_json(CACHE_FILE, cache, separators=(",", ":"))


# ---------------------------------------------------------------- storage ---

def db():
    with api_cache_lock:
        prepare_data_dir()
        if not os.path.exists(DB_FILE):
            try:
                fd = os.open(DB_FILE, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                os.close(fd)
            except FileExistsError:
                pass
        conn = sqlite3.connect(DB_FILE)
        try:
            conn.execute(
                """CREATE TABLE IF NOT EXISTS snapshots (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    account TEXT,
                    char TEXT NOT NULL,
                    ts INTEGER NOT NULL,
                    level INTEGER NOT NULL,
                    xp INTEGER NOT NULL,
                    gear_hash TEXT NOT NULL,
                    gear_count INTEGER NOT NULL,
                    summary TEXT NOT NULL
                )"""
            )
            if "account" not in {row[1] for row in conn.execute("PRAGMA table_info(snapshots)")}:
                conn.execute("ALTER TABLE snapshots ADD COLUMN account TEXT")
                profile = load_api_cache().get("profile") or {}
                account = profile.get("uuid") if load_tokens() else None
                if account:
                    conn.execute("UPDATE snapshots SET account=? WHERE account IS NULL", (account,))
            conn.execute("CREATE INDEX IF NOT EXISTS idx_snap_account_char ON snapshots(account, char, ts)")
            conn.commit()
            return conn
        except BaseException:
            conn.close()
            raise


def load_tokens():
    try:
        with open(TOKENS_FILE) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def save_tokens(t):
    with token_lock:
        _save_private_json(TOKENS_FILE, t, indent=1)


def _header_values(headers, name):
    value = headers.get(name) or headers.get(name.lower())
    if not value:
        return []
    if name.lower() == "retry-after":
        return [value]
    return value.split(",")


def _record_rate_limit(headers, now=None):
    """Update global API cooldown from GGG's dynamic rate-limit headers."""
    global rate_limit_until
    now = time.time() if now is None else now
    waits = []
    for value in _header_values(headers, "Retry-After"):
        value = value.strip()
        try:
            waits.append(max(0, int(value)))
        except ValueError:
            try:
                waits.append(max(0, int(email.utils.parsedate_to_datetime(value).timestamp() - now)))
            except (TypeError, ValueError, OverflowError):
                pass

    # State entries are count:period:retry-after; only positive retry values
    # indicate that GGG has placed this client in a restriction window.
    for value in _header_values(headers, "X-Rate-Limit-Rules"):
        rule = value.strip()
        if not rule:
            continue
        states = _header_values(headers, "X-Rate-Limit-" + rule + "-State")
        for state_group in states:
            for state in state_group.split(","):
                fields = state.strip().split(":")
                try:
                    retry = int(fields[2])
                    if retry > 0:
                        waits.append(retry)
                except (ValueError, IndexError):
                    continue
    if waits:
        with rate_limit_lock:
            rate_limit_until = max(rate_limit_until, now + max(waits))


def rate_limit_wait(now=None):
    with rate_limit_lock:
        return max(0, int(rate_limit_until - (time.time() if now is None else now) + 0.999))


def record_snapshot(name, char):
    """Store a snapshot row when something meaningful changed."""
    account = (get_profile() or {}).get("uuid")
    if not account:
        return
    equipment = char.get("equipment") or []
    skills = char.get("skills") or []
    gear_hash = hashlib.sha256(
        json.dumps(
            [[it.get("name"), it.get("ilvl"), it.get("rarity")] for it in equipment],
            sort_keys=True,
        ).encode()
    ).hexdigest()[:16]
    summary = json.dumps(
        {
            "gear": [it.get("name") or it.get("baseType") for it in equipment],
            "skills": [it.get("name") for it in skills if it.get("name")],
        }
    )
    now = int(time.time())
    conn = db()
    try:
        row = conn.execute(
            "SELECT level, xp, gear_hash, ts FROM snapshots WHERE account=? AND char=? ORDER BY ts DESC LIMIT 1",
            (account, name),
        ).fetchone()
        if row and row[0] == char.get("level") and row[1] == char.get("experience") and row[2] == gear_hash:
            conn.execute("UPDATE snapshots SET ts=? WHERE account=? AND char=? AND ts=?", (now, account, name, row[3]))
        else:
            conn.execute(
                "INSERT INTO snapshots (account, char, ts, level, xp, gear_hash, gear_count, summary) VALUES (?,?,?,?,?,?,?,?)",
                (account, name, now, char.get("level") or 0, char.get("experience") or 0,
                 gear_hash, len(equipment), summary),
            )
        conn.commit()
    finally:
        conn.close()


# ------------------------------------------------------------------ ggg -----

def http_json(url, data=None, headers=None, method=None):
    h = {"User-Agent": UA, "Accept": "application/json"}
    if headers:
        h.update(headers)
    body = None
    if data is not None:
        body = urllib.parse.urlencode(data).encode()
        h["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(url, data=body, headers=h, method=method)
    try:
        response = urllib.request.urlopen(req, timeout=30)
    except urllib.error.HTTPError as e:
        if url.startswith(API + "/"):
            _record_rate_limit(e.headers)
        raise
    with response as r:
        if url.startswith(API + "/"):
            _record_rate_limit(r.headers)
        raw = r.read().decode("utf-8", "replace")
    try:
        return json.loads(raw)
    except ValueError:
        return {"_raw": raw[:500]}


def ensure_token():
    """Return a valid access token, refreshing if needed. None if not linked."""
    with token_lock:
        t = load_tokens()
        if not t:
            return None
        if t.get("expires_at", 0) - 120 > time.time():
            return t["access_token"]
        if not t.get("refresh_token"):
            return None
        try:
            resp = http_json(
                f"{WWW}/oauth/token",
                data={
                    "client_id": CLIENT_ID,
                    "grant_type": "refresh_token",
                    "refresh_token": t["refresh_token"],
                    "scope": t.get("scope") or LEGACY_SCOPES,
                },
            )
            if "access_token" not in resp:
                return None
            t = {
                "access_token": resp["access_token"],
                "refresh_token": resp.get("refresh_token", t["refresh_token"]),
                "expires_at": time.time() + resp.get("expires_in", 36000),
                "scope": resp.get("scope") or t.get("scope") or LEGACY_SCOPES,
                "linked_at": t.get("linked_at", 0),
            }
            save_tokens(t)
            return t["access_token"]
        except Exception:
            return None


def ggg_get(path):
    if rate_limit_wait():
        return None, "http_429"
    tok = ensure_token()
    if not tok:
        return None, "not_connected"
    try:
        return http_json(API + path, headers={"Authorization": "Bearer " + tok}), None
    except urllib.error.HTTPError as e:
        return None, f"http_{e.code}"
    except Exception as e:
        return None, str(e)[:200]


def get_update_status(force=False):
    """Compare this checkout's HEAD with the public repository's main branch."""
    global update_cache_at, update_cache_data
    now = time.time()
    with update_cache_lock:
        if not force and update_cache_data and now - update_cache_at < UPDATE_CHECK_TTL:
            return update_cache_data

        try:
            local_sha = subprocess.run(
                ["git", "rev-parse", "--verify", "HEAD"], cwd=BASE,
                capture_output=True, text=True, timeout=3, check=True,
            ).stdout.strip()
            if len(local_sha) != 40 or any(c not in "0123456789abcdef" for c in local_sha.lower()):
                raise ValueError("invalid local revision")
            request = urllib.request.Request(
                GITHUB_COMPARE_URL.format(base=local_sha),
                headers={"Accept": "application/vnd.github+json", "User-Agent": "PoE2Tracker"},
            )
            with urllib.request.urlopen(request, timeout=5) as response:
                comparison = json.loads(response.read().decode("utf-8"))

            relation = comparison.get("status")
            ahead_by = comparison.get("ahead_by")
            if relation == "identical":
                state, behind_by = "current", 0
            elif relation == "ahead" and isinstance(ahead_by, int):
                state, behind_by = "behind", ahead_by
            elif relation == "behind":
                state, behind_by = "local-ahead", 0
            elif relation == "diverged":
                state, behind_by = "diverged", 0
            else:
                raise ValueError("unexpected GitHub comparison response")
            data = {
                "state": state,
                "behind_by": behind_by,
                "local_sha": local_sha,
                "checked_at": int(now),
                "url": "https://github.com/T-J-DEV/poe2-tracker/commits/main",
            }
        except Exception:
            data = {
                "state": "unknown",
                "behind_by": 0,
                "checked_at": int(now),
                "url": "https://github.com/T-J-DEV/poe2-tracker/commits/main",
            }

        update_cache_at = now
        update_cache_data = data
        return data


def get_characters(force=False):
    with state_lock:
        if not force and char_cache["data"] is not None and time.time() - char_cache["ts"] < CHAR_TTL:
            return char_cache["data"], None
        data, err = ggg_get("/character/poe2")
        if err:
            cached = char_cache["data"] if char_cache["data"] is not None else load_api_cache().get("roster")
            return cached, err
        if not isinstance(data, dict) or not isinstance(data.get("characters"), list) or any(
            not isinstance(c, dict) for c in data["characters"]
        ):
            cached = char_cache["data"] if char_cache["data"] is not None else load_api_cache().get("roster")
            return cached, "invalid_response"
        chars = [
            {
                "name": c.get("name"),
                "class": c.get("class"),
                "level": c.get("level"),
                "experience": c.get("experience"),
                "league": c.get("league"),
                "id": c.get("id"),
            }
            for c in data["characters"]
        ]
        char_cache["ts"] = time.time()
        char_cache["data"] = chars
        save_api_cache(roster=chars)
        return chars, None


def get_leagues():
    with api_cache_lock:
        generation = account_generation
        cache = load_api_cache()
        token = load_tokens() or {}
        granted = (token.get("scope") or LEGACY_SCOPES).split()
        if "account:leagues" not in granted:
            if not cache.get("leagues_scope_missing"):
                save_api_cache(leagues_scope_missing=True)
            return None, "scope_required"
        if cache.get("leagues_scope_missing"):
            return None, "scope_required"
        now = time.time()
        retry_at = cache.get("leagues_retry_at", 0)
        if cache.get("leagues_error") and now < retry_at:
            return cache.get("leagues"), cache["leagues_error"]
        if "leagues" in cache and now - cache.get("leagues_updated_at", 0) < LEAGUES_TTL:
            return cache.get("leagues"), None

    data, err = ggg_get("/account/leagues/poe2")
    with api_cache_lock:
        if generation != account_generation:
            return None, "account_changed"
        if err == "http_403":
            save_api_cache(leagues_scope_missing=True, leagues_error=err, leagues_retry_at=now + LEAGUES_TTL)
            return None, "scope_required"
        if err:
            if err != "http_429":
                delay = LEAGUES_TTL if err in ("http_400", "http_404") else 60
                save_api_cache(leagues_error=err, leagues_retry_at=now + delay)
            return cache.get("leagues"), err

        leagues = data.get("leagues", data) if isinstance(data, dict) else data
        save_api_cache(leagues=leagues, leagues_scope_missing=False, leagues_error=None, leagues_retry_at=0)
        return leagues, None


def get_character(name, force=False):
    """Return cached or current details, preserving the last successful copy."""
    with api_cache_lock:
        generation = account_generation
        cache = load_api_cache()
        characters = cache.get("characters") or {}
        character = characters.get(name)
        timestamps = cache.get("character_timestamps") or {}
        cached_at = timestamps.get(name) or cache.get("characters_updated_at")
        if character and cached_at and not force and time.time() - cached_at < CHARACTER_TTL:
            return character, None, cached_at

    data, err = ggg_get("/character/poe2/" + urllib.parse.quote(name, safe=""))
    with api_cache_lock:
        if generation != account_generation:
            return None, "account_changed", None
        if err:
            return character, err, cached_at
        if not isinstance(data, dict) or "_raw" in data:
            return character, "invalid_response", cached_at
        detail = data.get("character")
        if detail is not None and not isinstance(detail, dict):
            return character, "invalid_response", cached_at
        character = detail
        if not character:
            return None, "not_found", None

        record_snapshot(name, character)
        cache = load_api_cache()
        characters = cache.get("characters") or {}
        timestamps = cache.get("character_timestamps") or {}
        characters[name] = character
        timestamps[name] = time.time()
        save_api_cache(characters=characters, character_timestamps=timestamps)
        return character, None, timestamps[name]


def get_profile():
    with api_cache_lock:
        generation = account_generation
        if profile_cache["data"] and time.time() - profile_cache["ts"] < PROFILE_TTL:
            return profile_cache["data"]
        cache = load_api_cache()
        cached_profile = cache.get("profile")
        cached_at = cache.get("profile_updated_at", 0)
        if cached_profile and time.time() - cached_at < PROFILE_TTL:
            profile_cache["ts"] = cached_at
            profile_cache["data"] = cached_profile
            return cached_profile
    data, err = ggg_get("/profile")
    with api_cache_lock:
        if generation != account_generation:
            return None
        if not err and isinstance(data, dict) and "_raw" not in data:
            profile_cache["ts"] = time.time()
            profile_cache["data"] = data
            save_api_cache(profile={k: data[k] for k in ("name", "accountName", "locale", "uuid") if k in data})
            return data
        return profile_cache["data"] or cached_profile


# ---------------------------------------------------------------- oauth ----

def start_oauth():
    verifier = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode().rstrip("=")
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    st = secrets.token_urlsafe(24)
    oauth_pending.clear()
    oauth_pending.update({"verifier": verifier, "state": st, "started_at": time.time()})
    params = urllib.parse.urlencode(
        {
            "client_id": CLIENT_ID,
            "response_type": "code",
            "scope": SCOPES,
            "state": st,
            "redirect_uri": REDIRECT_URI,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        }
    )
    return f"{WWW}/oauth/authorize?{params}"


def exchange_code(code):
    global account_generation
    pending = dict(oauth_pending)
    pending_state = pending.get("state")
    if not pending_state:
        return {"error": "invalid_state", "error_description": "Authorization state is missing."}
    try:
        try:
            resp = http_json(
                f"{WWW}/oauth/token",
                data={
                    "client_id": CLIENT_ID,
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": REDIRECT_URI,
                    "scope": SCOPES,
                    "code_verifier": pending.get("verifier", ""),
                },
            )
        except urllib.error.HTTPError as e:
            try:
                body = json.loads(e.read().decode("utf-8", "replace"))
            except ValueError:
                body = {}
            return {
                "error": body.get("error") or f"http_{e.code}",
                "error_description": body.get("error_description") or str(e),
            }
        if "access_token" not in resp:
            return resp
        with state_lock, api_cache_lock:
            if os.path.exists(DB_FILE):
                conn = db()  # Bind legacy rows before discarding the previous account's profile.
                conn.close()
            save_api_cache(
                roster=None, characters={}, character_timestamps={}, profile=None,
                leagues=None, leagues_scope_missing=False, leagues_error=None, leagues_retry_at=0,
            )
            save_tokens(
                {
                    "access_token": resp["access_token"],
                    "refresh_token": resp.get("refresh_token"),
                    "expires_at": time.time() + resp.get("expires_in", 36000),
                    "linked_at": time.time(),
                    "scope": resp.get("scope") or SCOPES,
                }
            )
            account_generation += 1
            char_cache.update(ts=0, data=None)
            profile_cache.update(ts=0, data=None)
        return resp
    finally:
        if oauth_pending.get("state") == pending_state:
            oauth_pending.clear()


# --------------------------------------------------------------- server ----

def dist_file(path):
    root = os.path.realpath(WEB_DIST)
    return os.path.commonpath((root, os.path.realpath(path))) == root and os.path.isfile(path)


def valid_local_host(handler):
    hosts = handler.headers.get_all("Host", [])
    return len(hosts) == 1 and hosts[0].lower() in (
        f"127.0.0.1:{handler.server.server_port}",
        f"localhost:{handler.server.server_port}",
    )


class UIHandler(http.server.BaseHTTPRequestHandler):
    server_version = "PoE2Tracker/1.0"

    def log_message(self, fmt, *args):
        pass

    def send_json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not valid_local_host(self):
            self.send_error(400, "Invalid Host")
            return
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path in ("/", "/index.html") or not path.startswith(("/api/", "/auth/")):
            rel = path.lstrip("/") or "index.html"
            candidate = os.path.normpath(os.path.join(WEB_DIST, rel))
            if not dist_file(candidate):
                candidate = os.path.join(WEB_DIST, "index.html")
            if not dist_file(candidate):
                candidate = os.path.join(BASE, "index.html")
            if not os.path.isfile(candidate):
                self.send_error(404)
                return
            with open(candidate, "rb") as f:
                body = f.read()
            ctype = {
                ".html": "text/html; charset=utf-8", ".js": "text/javascript",
                ".css": "text/css", ".json": "application/json",
                ".ico": "image/x-icon", ".svg": "image/svg+xml",
                ".png": "image/png", ".woff2": "font/woff2",
            }.get(os.path.splitext(candidate)[1], "application/octet-stream")
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-cache" if candidate.endswith("index.html") else "public, max-age=3600")
            self.end_headers()
            self.wfile.write(body)

        elif path == "/api/status":
            tok = ensure_token()
            if not tok:
                response = {"connected": False}
                if rate_limit_wait():
                    response["rate_limit_wait"] = rate_limit_wait()
                return self.send_json(response)
            force = (qs.get("force") or [""])[0] == "1"
            chars, err = get_characters(force=force)
            profile = get_profile()
            leagues, leagues_error = get_leagues()
            cache = load_api_cache()
            response = {
                "connected": True,
                "account": (profile or {}).get("accountName") or (profile or {}).get("name"),
                "profile": {k: profile[k] for k in ("name", "accountName", "locale", "uuid") if k in (profile or {})},
                "characters": chars,
                "error": err,
                "cached": bool(err and chars),
                "cached_at": (cache.get("roster_updated_at") or cache.get("updated_at")) if err and chars else None,
                "leagues": leagues,
                "leagues_error": leagues_error,
                "scope_required": leagues_error == "scope_required",
            }
            if rate_limit_wait():
                response["rate_limit_wait"] = rate_limit_wait()
            return self.send_json(response)

        elif path == "/api/updates":
            force = (qs.get("force") or [""])[0] == "1"
            return self.send_json(get_update_status(force=force))

        elif path == "/api/character":
            name = (qs.get("name") or [""])[0]
            if not name:
                return self.send_json({"error": "name required"}, 400)
            force = (qs.get("force") or [""])[0] == "1"
            char, err, cached_at = get_character(name, force=force)
            if err == "not_found":
                return self.send_json({"error": err}, 404)
            if err:
                if char:
                    result = {"character": char, "cached": True, "cached_at": cached_at, "error": err}
                    if rate_limit_wait():
                        result["rate_limit_wait"] = rate_limit_wait()
                    return self.send_json(result)
                result = {"error": err}
                if rate_limit_wait():
                    result["rate_limit_wait"] = rate_limit_wait()
                return self.send_json(result, 502)
            return self.send_json({"character": char, "cached": False, "cached_at": cached_at})

        elif path == "/api/history":
            name = (qs.get("name") or [""])[0]
            with api_cache_lock:
                account = (get_profile() or {}).get("uuid") if load_tokens() else None
                conn = db()
                try:
                    rows = conn.execute(
                        "SELECT ts, level, xp, gear_count, summary FROM snapshots "
                        "WHERE account=? AND char=? ORDER BY ts ASC",
                        (account, name),
                    ).fetchall() if account else []
                finally:
                    conn.close()
            return self.send_json(
                {"history": [{"ts": r[0], "level": r[1], "xp": r[2], "gearCount": r[3],
                              "summary": json.loads(r[4])} for r in rows]}
            )

        elif path == "/auth/start":
            return self.send_json({"url": start_oauth()})

        elif path == "/auth/state":
            tok = load_tokens()
            return self.send_json(
                {"connected": bool(tok), "pending": bool(oauth_pending), "linked_at": (tok or {}).get("linked_at", 0)}
            )

        else:
            self.send_error(404)


class CallbackHandler(http.server.BaseHTTPRequestHandler):
    server_version = "PoE2TrackerCB/1.0"

    def log_message(self, fmt, *args):
        pass

    def do_GET(self):
        if not valid_local_host(self):
            self.send_error(400, "Invalid Host")
            return
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        target = f"http://127.0.0.1:{4200 if DEV_MODE else UI_PORT}/"
        if parsed.path != "/callback":
            self.send_error(404)
            return
        returned_state = (qs.get("state") or [""])[0]
        expected_state = oauth_pending.get("state", "")
        expired = time.time() - oauth_pending.get("started_at", 0) > 600
        if not expected_state or expired or not secrets.compare_digest(returned_state, expected_state):
            if expired:
                oauth_pending.clear()
            target += "?error=state_mismatch"
        elif "error" in qs:
            oauth_pending.clear()
            target += "?error=" + urllib.parse.quote(qs["error"][0])
        elif "code" in qs:
            try:
                resp = exchange_code(qs["code"][0])
                if "access_token" in resp:
                    target += "?connected=1"
                else:
                    msg = f"{resp.get('error', 'link_failed')}: {resp.get('error_description', '')}"
                    target += "?error=" + urllib.parse.quote(msg.strip()[:140])
            except Exception as e:
                target += "?error=" + urllib.parse.quote(str(e)[:140])
        self.send_response(302)
        self.send_header("Location", target)
        self.end_headers()


class ThreadingServer(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main():
    prepare_data_dir()
    cb = ThreadingServer(("127.0.0.1", CB_PORT), CallbackHandler)
    threading.Thread(target=cb.serve_forever, daemon=True).start()
    print(f"callback on http://127.0.0.1:{CB_PORT}/callback", flush=True)
    ui = ThreadingServer(("127.0.0.1", UI_PORT), UIHandler)
    print(f"tracker on http://127.0.0.1:{UI_PORT}/", flush=True)
    ui.serve_forever()


if __name__ == "__main__":
    main()
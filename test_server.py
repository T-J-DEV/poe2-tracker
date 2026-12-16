"""Offline regressions for the local tracker server."""
import http.client
import json
import os
import sqlite3
import stat
import tempfile
import threading
import time
import unittest
from unittest import mock

import server


class ServerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.data = os.path.join(self.temp.name, "data")
        os.mkdir(self.data)
        for name, value in (("DATA_DIR", self.data),
                            ("TOKENS_FILE", os.path.join(self.data, "tokens.json")),
                            ("CACHE_FILE", os.path.join(self.data, "api-cache.json")),
                            ("DB_FILE", os.path.join(self.data, "tracker.db"))):
            patcher = mock.patch.object(server, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        server.char_cache.update(ts=0, data=None)
        server.profile_cache.update(ts=0, data=None)
        server.oauth_pending.clear()
        server.rate_limit_until = 0

    def test_callback_returns_to_angular_dev_port_only_in_dev_mode(self):
        httpd = server.ThreadingServer(("127.0.0.1", 0), server.CallbackHandler)
        self.addCleanup(httpd.server_close)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.shutdown)
        for dev, port in ((False, 8090), (True, 4200)):
            with self.subTest(dev=dev), mock.patch.object(server, "DEV_MODE", dev):
                client = http.client.HTTPConnection("127.0.0.1", httpd.server_port)
                client.request("GET", "/callback?state=invalid")
                response = client.getresponse()
                self.assertEqual(response.status, 302)
                self.assertEqual(response.getheader("Location"),
                                 f"http://127.0.0.1:{port}/?error=state_mismatch")
                response.read()
                client.close()

    def test_storage_permissions_for_existing_and_new_files(self):
        if os.name != "posix":
            self.skipTest("POSIX permission bits are not Windows ACLs")
        os.chmod(self.data, 0o775)
        with open(server.TOKENS_FILE, "w") as f:
            f.write('{"access_token":"keep"}')
        with open(server.DB_FILE, "w") as f:
            f.write("")
        os.chmod(server.TOKENS_FILE, 0o644)
        os.chmod(server.DB_FILE, 0o644)
        server.prepare_data_dir()
        self.assertEqual(stat.S_IMODE(os.stat(self.data).st_mode), 0o700)
        self.assertEqual(stat.S_IMODE(os.stat(server.TOKENS_FILE).st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(os.stat(server.DB_FILE).st_mode), 0o600)
        self.assertEqual(server.load_tokens()["access_token"], "keep")
        os.unlink(server.DB_FILE)
        old_umask = os.umask(0)
        try:
            conn = server.db()
            conn.close()
            server.save_api_cache(profile={"uuid": "test-account"})
            server.save_tokens({"access_token": "keep"})
        finally:
            os.umask(old_umask)
        for path in (server.TOKENS_FILE, server.CACHE_FILE, server.DB_FILE):
            self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600, path)

    def test_history_migration_keeps_legacy_rows_with_original_account(self):
        server.save_tokens({"access_token": "old", "expires_at": time.time() + 3600})
        server.save_api_cache(profile={"uuid": "account-old", "name": "Old"})
        server.profile_cache.update(ts=time.time(), data={"uuid": "account-old"})
        raw = sqlite3.connect(server.DB_FILE)
        raw.execute("CREATE TABLE snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, char TEXT NOT NULL, "
                    "ts INTEGER NOT NULL, level INTEGER NOT NULL, xp INTEGER NOT NULL, "
                    "gear_hash TEXT NOT NULL, gear_count INTEGER NOT NULL, summary TEXT NOT NULL)")
        raw.execute("INSERT INTO snapshots (char, ts, level, xp, gear_hash, gear_count, summary) "
                    "VALUES (?,?,?,?,?,?,?)", ("Shared", 100, 10, 100, "old", 0, '{}'))
        raw.commit()
        raw.close()
        first = server.db()
        self.assertEqual(first.execute("SELECT account, xp FROM snapshots").fetchall(), [("account-old", 100)])
        first.close()
        server.oauth_pending.update(state="link", verifier="v", started_at=time.time())
        with mock.patch.object(server, "http_json", return_value={"access_token": "new", "refresh_token": "new"}):
            server.exchange_code("code")
        server.save_api_cache(profile={"uuid": "account-new"})
        server.profile_cache.update(ts=time.time(), data={"uuid": "account-new"})
        server.record_snapshot("Shared", {"level": 10, "experience": 200})
        conn = server.db()
        self.assertEqual(conn.execute("SELECT account, xp FROM snapshots ORDER BY id").fetchall(),
                         [("account-old", 100), ("account-new", 200)])
        conn.close()
        httpd = server.ThreadingServer(("127.0.0.1", 0), server.UIHandler)
        self.addCleanup(httpd.server_close)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.shutdown)
        client = http.client.HTTPConnection("127.0.0.1", httpd.server_port)
        client.request("GET", "/api/history?name=Shared")
        response = client.getresponse()
        self.assertEqual(response.status, 200)
        self.assertEqual([r["xp"] for r in json.loads(response.read())["history"]], [200])
        client.close()
        with mock.patch.object(server, "get_profile", return_value={"uuid": "account-old"}):
            client = http.client.HTTPConnection("127.0.0.1", httpd.server_port)
            client.request("GET", "/api/history?name=Shared")
            response = client.getresponse()
            self.assertEqual([r["xp"] for r in json.loads(response.read())["history"]], [100])
            client.close()

    def test_history_without_account_proof_preserves_unassigned_legacy_rows(self):
        conn = sqlite3.connect(server.DB_FILE)
        conn.execute("CREATE TABLE snapshots (id INTEGER PRIMARY KEY, char TEXT NOT NULL, ts INTEGER NOT NULL, "
                     "level INTEGER NOT NULL, xp INTEGER NOT NULL, gear_hash TEXT NOT NULL, "
                     "gear_count INTEGER NOT NULL, summary TEXT NOT NULL)")
        conn.execute("INSERT INTO snapshots VALUES (1, 'Shared', 100, 1, 100, 'h', 0, '{}')")
        conn.commit()
        conn.close()
        server.save_tokens({"access_token": "unidentified"})
        conn = server.db()
        self.assertEqual(conn.execute("SELECT account, xp FROM snapshots").fetchall(), [(None, 100)])
        conn.close()
        server.save_api_cache(profile={"uuid": "future-account"})
        conn = server.db()
        self.assertEqual(conn.execute("SELECT account, xp FROM snapshots").fetchall(), [(None, 100)])
        conn.close()

    def test_inflight_old_character_cannot_write_after_relink(self):
        server.save_tokens({"access_token": "old", "expires_at": time.time() + 3600})
        server.save_api_cache(profile={"uuid": "account-old"})
        server.profile_cache.update(ts=time.time(), data={"uuid": "account-old"})
        entered = threading.Event()
        release = threading.Event()
        results = []

        def fetch(path):
            entered.set()
            release.wait(timeout=3)
            return {"character": {"name": "Shared", "level": 10, "experience": 100}}, None

        with mock.patch.object(server, "ggg_get", side_effect=fetch):
            worker = threading.Thread(target=lambda: results.append(server.get_character("Shared")))
            worker.start()
            self.assertTrue(entered.wait(timeout=2))
            server.oauth_pending.update(state="link", verifier="v", started_at=time.time())
            with mock.patch.object(server, "http_json", return_value={"access_token": "new", "refresh_token": "new"}):
                server.exchange_code("code")
            release.set()
            worker.join(timeout=3)
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0][1], "account_changed")
        self.assertEqual(server.load_api_cache().get("characters"), {})
        conn = server.db()
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM snapshots").fetchone()[0], 0)
        conn.close()

    def test_inflight_old_profile_cannot_write_after_relink(self):
        server.save_tokens({"access_token": "old"})
        entered = threading.Event()
        release = threading.Event()
        results = []

        def fetch(path):
            entered.set()
            release.wait(timeout=3)
            return {"uuid": "old-account"}, None

        with mock.patch.object(server, "ggg_get", side_effect=fetch):
            worker = threading.Thread(target=lambda: results.append(server.get_profile()))
            worker.start()
            self.assertTrue(entered.wait(timeout=2))
            server.oauth_pending.update(state="link", verifier="v", started_at=time.time())
            with mock.patch.object(server, "http_json", return_value={"access_token": "new"}):
                server.exchange_code("code")
            release.set()
            worker.join(timeout=3)
        self.assertEqual(results, [None])
        self.assertIsNone(server.load_api_cache().get("profile"))

    def test_inflight_old_leagues_cannot_write_after_relink(self):
        server.save_tokens({"access_token": "old", "scope": "account:leagues"})
        entered = threading.Event()
        release = threading.Event()
        results = []

        def fetch(path):
            entered.set()
            release.wait(timeout=3)
            return {"leagues": ["old-league"]}, None

        with mock.patch.object(server, "ggg_get", side_effect=fetch):
            worker = threading.Thread(target=lambda: results.append(server.get_leagues()))
            worker.start()
            self.assertTrue(entered.wait(timeout=2))
            server.oauth_pending.update(state="link", verifier="v", started_at=time.time())
            with mock.patch.object(server, "http_json", return_value={"access_token": "new"}):
                server.exchange_code("code")
            release.set()
            worker.join(timeout=3)
        self.assertEqual(results, [(None, "account_changed")])
        self.assertIsNone(server.load_api_cache().get("leagues"))

    def test_fresh_clone_storage_creates_private_files(self):
        os.rmdir(self.data)
        server.save_tokens({"access_token": "test"})
        conn = server.db()
        self.assertEqual(conn.execute("SELECT count(*) FROM snapshots").fetchone()[0], 0)
        conn.close()
        self.assertTrue(os.path.isdir(self.data))
        if os.name == "posix":
            for path, expected in ((self.data, 0o700), (server.TOKENS_FILE, 0o600), (server.DB_FILE, 0o600)):
                self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), expected)

    def test_static_path_cannot_escape_dist_to_prefix_sibling(self):
        dist = os.path.join(self.temp.name, "browser")
        sibling = os.path.join(self.temp.name, "browser-private")
        os.mkdir(dist)
        os.mkdir(sibling)
        with open(os.path.join(dist, "index.html"), "w") as f:
            f.write("safe index")
        with open(os.path.join(sibling, "secret.txt"), "w") as f:
            f.write("sibling secret")
        with mock.patch.object(server, "WEB_DIST", dist):
            httpd = server.ThreadingServer(("127.0.0.1", 0), server.UIHandler)
            thread = threading.Thread(target=httpd.serve_forever, daemon=True)
            thread.start()
            try:
                conn = http.client.HTTPConnection("127.0.0.1", httpd.server_port)
                conn.request("GET", "/../browser-private/secret.txt")
                response = conn.getresponse()
                body = response.read().decode()
                conn.close()
            finally:
                httpd.shutdown()
                httpd.server_close()
                thread.join()
        self.assertNotIn("sibling secret", body)

    def test_foreign_host_cannot_read_local_api(self):
        httpd = server.ThreadingServer(("127.0.0.1", 0), server.UIHandler)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            conn = http.client.HTTPConnection("127.0.0.1", httpd.server_port)
            conn.request("GET", "/auth/state", headers={"Host": "attacker.example"})
            response = conn.getresponse()
            status = response.status
            response.read()
            conn.close()
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join()
        self.assertEqual(status, 400)

    def test_static_symlink_cannot_escape_dist(self):
        dist = os.path.join(self.temp.name, "browser")
        secret = os.path.join(self.temp.name, "outside.txt")
        os.mkdir(dist)
        with open(os.path.join(dist, "index.html"), "w") as f:
            f.write("safe index")
        with open(secret, "w") as f:
            f.write("outside secret")
        try:
            os.symlink(secret, os.path.join(dist, "link.txt"))
        except (OSError, NotImplementedError) as exc:
            self.skipTest(f"symlinks unavailable: {exc}")
        with mock.patch.object(server, "WEB_DIST", dist):
            httpd = server.ThreadingServer(("127.0.0.1", 0), server.UIHandler)
            thread = threading.Thread(target=httpd.serve_forever, daemon=True)
            thread.start()
            try:
                conn = http.client.HTTPConnection("127.0.0.1", httpd.server_port)
                conn.request("GET", "/link.txt")
                response = conn.getresponse()
                body = response.read().decode()
                conn.close()
            finally:
                httpd.shutdown()
                httpd.server_close()
                thread.join()
        self.assertNotIn("outside secret", body)

    def test_static_fallback_index_symlink_cannot_escape_dist(self):
        dist = os.path.join(self.temp.name, "browser")
        secret = os.path.join(self.temp.name, "outside.html")
        os.mkdir(dist)
        with open(secret, "w") as f:
            f.write("outside secret")
        try:
            os.symlink(secret, os.path.join(dist, "index.html"))
        except (OSError, NotImplementedError) as exc:
            self.skipTest(f"symlinks unavailable: {exc}")
        with mock.patch.object(server, "WEB_DIST", dist):
            httpd = server.ThreadingServer(("127.0.0.1", 0), server.UIHandler)
            thread = threading.Thread(target=httpd.serve_forever, daemon=True)
            thread.start()
            try:
                conn = http.client.HTTPConnection("127.0.0.1", httpd.server_port)
                conn.request("GET", "/missing")
                response = conn.getresponse()
                body = response.read().decode()
                conn.close()
            finally:
                httpd.shutdown()
                httpd.server_close()
                thread.join()
        self.assertNotIn("outside secret", body)

    def test_concurrent_roster_reads_share_one_ggg_request(self):
        entered = threading.Event()
        release = threading.Event()
        results = []

        def fetch(path):
            entered.set()
            release.wait(timeout=2)
            return {"characters": [{"name": "A"}]}, None

        with mock.patch.object(server, "ggg_get", side_effect=fetch) as request:
            threads = [threading.Thread(target=lambda: results.append(server.get_characters())) for _ in range(2)]
            threads[0].start()
            self.assertTrue(entered.wait(timeout=2))
            threads[1].start()
            time.sleep(0.05)
            release.set()
            for thread in threads:
                thread.join(timeout=3)
        self.assertEqual(len(results), 2)
        self.assertEqual(request.call_count, 1)

    def test_empty_roster_uses_fresh_memory_cache(self):
        with mock.patch.object(server, "ggg_get", return_value=({"characters": []}, None)) as get:
            self.assertEqual(server.get_characters(), ([], None))
            self.assertEqual(server.get_characters(), ([], None))
            self.assertEqual(get.call_count, 1)

    def test_stale_saved_profile_refreshes(self):
        server.save_api_cache(profile={"name": "Old"})
        cache = server.load_api_cache()
        cache["profile_updated_at"] = time.time() - server.PROFILE_TTL - 5
        with open(server.CACHE_FILE, "w") as f:
            json.dump(cache, f)
        with mock.patch.object(server, "ggg_get", return_value=({"name": "New"}, None)) as get:
            self.assertEqual(server.get_profile()["name"], "New")
            get.assert_called_once_with("/profile")

    def test_malformed_success_does_not_erase_cached_roster(self):
        server.save_api_cache(roster=[{"name": "Existing"}])
        with mock.patch.object(server, "ggg_get", return_value=({"_raw": "upstream error"}, None)):
            roster, error = server.get_characters(force=True)
        self.assertEqual(roster, [{"name": "Existing"}])
        self.assertIsNotNone(error)
        self.assertEqual(server.load_api_cache()["roster"], [{"name": "Existing"}])

    def test_relink_does_not_serve_previous_account_cache(self):
        server.save_api_cache(profile={"name": "Old account"}, roster=[{"name": "Old character"}],
                              characters={"Old character": {"name": "Old character"}})
        server.profile_cache.update(ts=time.time(), data={"name": "Old account"})
        server.char_cache.update(ts=time.time(), data=[{"name": "Old character"}])
        server.oauth_pending.update(state="state", verifier="verifier", started_at=time.time())
        with mock.patch.object(server, "http_json", return_value={"access_token": "new-token", "refresh_token": "new-refresh"}):
            server.exchange_code("new-code")
        with mock.patch.object(server, "ggg_get", return_value=(None, "http_429")):
            roster, error = server.get_characters()
            profile = server.get_profile()
            character, _, _ = server.get_character("Old character")
        self.assertIsNone(roster)
        self.assertIsNone(profile)
        self.assertIsNone(character)
        self.assertEqual(error, "http_429")

    def test_rate_limit_cooldown_prevents_network_calls(self):
        server._record_rate_limit({"Retry-After": "60"}, now=1000)
        with mock.patch.object(server, "ensure_token", return_value="token"), \
             mock.patch.object(server, "http_json") as request, \
             mock.patch.object(server.time, "time", return_value=1001):
            self.assertEqual(server.ggg_get("/profile"), (None, "http_429"))
            request.assert_not_called()
        server.rate_limit_until = 0

    def test_update_comparison_maps_ahead_and_caches_result(self):
        sha = "a" * 40
        comparison = {"status": "ahead", "ahead_by": 3}
        response = mock.MagicMock()
        response.__enter__.return_value.read.return_value = json.dumps(comparison).encode()
        with mock.patch.object(server.subprocess, "run", return_value=mock.Mock(stdout=sha)) as git, \
             mock.patch.object(server.urllib.request, "urlopen", return_value=response) as github, \
             mock.patch.object(server, "update_cache_at", 0), \
             mock.patch.object(server, "update_cache_data", None):
            result = server.get_update_status()
            self.assertEqual((result["state"], result["behind_by"]), ("behind", 3))
            self.assertEqual(server.get_update_status(), result)
            git.assert_called_once()
            github.assert_called_once()

    def test_malformed_character_detail_does_not_crash_or_overwrite_cache(self):
        server.save_api_cache(characters={"A": {"name": "A"}})
        with mock.patch.object(server, "ggg_get", return_value=({"character": [1]}, None)):
            character, error, _ = server.get_character("A", force=True)
        self.assertEqual(character, {"name": "A"})
        self.assertEqual(error, "invalid_response")

    def test_concurrent_character_fetches_keep_both_cached_entries(self):
        barrier = threading.Barrier(2)
        results = []

        def fetch(path):
            barrier.wait(timeout=2)
            return {"character": {"name": path.rsplit("/", 1)[-1]}}, None

        with mock.patch.object(server, "ggg_get", side_effect=fetch), \
             mock.patch.object(server, "record_snapshot"):
            threads = [threading.Thread(target=lambda name=n: results.append(server.get_character(name)))
                       for n in ("A", "B")]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join(timeout=3)
        self.assertEqual(len(results), 2)
        self.assertEqual(set(server.load_api_cache()["characters"]), {"A", "B"})

    def test_concurrent_token_refresh_is_single_flight(self):
        server.save_tokens({"access_token": "expired", "refresh_token": "refresh", "expires_at": 0,
                            "linked_at": 123})
        entered = threading.Event()
        release = threading.Event()
        results = []

        def refresh(*args, **kwargs):
            entered.set()
            release.wait(timeout=2)
            return {"access_token": "new", "refresh_token": "rotated", "expires_in": 3600}

        with mock.patch.object(server, "http_json", side_effect=refresh) as request:
            first = threading.Thread(target=lambda: results.append(server.ensure_token()))
            second = threading.Thread(target=lambda: results.append(server.ensure_token()))
            first.start()
            self.assertTrue(entered.wait(timeout=2))
            second.start()
            time.sleep(0.05)
            release.set()
            first.join(timeout=3)
            second.join(timeout=3)
        self.assertEqual(results, ["new", "new"])
        self.assertEqual(request.call_count, 1)
        self.assertEqual(server.load_tokens()["linked_at"], 123)

    def test_expired_oauth_state_cannot_exchange_code(self):
        server.oauth_pending.update(state="old-state", verifier="v", started_at=time.time() - 3600)
        with mock.patch.object(server, "exchange_code") as exchange:
            httpd = server.ThreadingServer(("127.0.0.1", 0), server.CallbackHandler)
            thread = threading.Thread(target=httpd.serve_forever, daemon=True)
            thread.start()
            try:
                conn = http.client.HTTPConnection("127.0.0.1", httpd.server_port)
                conn.request("GET", "/callback?state=old-state&code=fake")
                response = conn.getresponse()
                location = response.getheader("Location")
                response.read()
                conn.close()
            finally:
                httpd.shutdown()
                httpd.server_close()
                thread.join()
            exchange.assert_not_called()
            self.assertIn("error=state_mismatch", location)


if __name__ == "__main__":
    unittest.main()

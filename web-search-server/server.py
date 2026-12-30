"""LessonCloud web search: a small API with a key, in front of SearXNG on the same PC.

    python server.py            install what is missing, then serve
    python server.py test       ask the running server a few questions
Only the standard library is used here. README.md describes the API.
"""

import hashlib
import hmac
import io
import json
import os
import re
import secrets
import shutil
import socket
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import zipfile
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlencode, urlsplit

from lessoncloud_status import status

HERE = Path(__file__).resolve().parent
RUNTIME, DATA, KEY_FILE = HERE / "runtime", HERE / "data", HERE / "key.txt"
ADDRESS = os.environ.get("SEARCH_ADDRESS", "0.0.0.0")
PORT = int(os.environ.get("SEARCH_PORT", "8090"))
SEARXNG_PORT = int(os.environ.get("SEARXNG_PORT", PORT + 1))
SEARXNG_COMMIT = "66aa12c6f5fa1a76d4be1918c6c1cd296f18a749"  # 29 December 2026

FIRST_ENGINES, SPARE_ENGINES = "yahoo,duckduckgo", "google cse"  # the spare is asked only when the first ones find too little
ENOUGH = 4
KEEP_S = 24 * 3600  # an answer is reused for a day
AT_ONCE, WAITING = 3, 30
PER_MINUTE = 60
MAX_BODY = 8192
NO_WINDOW = 0x08000000 if os.name == "nt" else 0


def say(text):
    """Into the log only: a console window that someone clicked in would hold up whoever prints to it."""
    with open(DATA / "server.log", "a", encoding="utf-8") as log:
        log.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')}  {text}\n")


# Installing -----------------------------------------------------------------

def install():
    wanted = f"{SEARXNG_COMMIT} {hashlib.sha256((HERE / 'requirements.txt').read_bytes()).hexdigest()}"
    marker = RUNTIME / "installed.txt"
    if marker.is_file() and marker.read_text() == wanted:
        return
    marker.unlink(missing_ok=True)
    print("  Installing the parts SearXNG needs (a minute or two, only the first time)...", flush=True)
    done = subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "--no-warn-script-location", "--disable-pip-version-check", "--only-binary", ":all:",
                           "-r", str(HERE / "requirements.txt")])
    if done.returncode:
        sys.exit("  They could not be installed. Check the internet connection and run start.cmd again.")
    print("  Downloading SearXNG...", flush=True)
    try:
        with urllib.request.urlopen(f"https://codeload.github.com/searxng/searxng/zip/{SEARXNG_COMMIT}", timeout=120) as answer:
            archive = zipfile.ZipFile(io.BytesIO(answer.read()))
    except (OSError, zipfile.BadZipFile) as error:
        sys.exit(f"  SearXNG could not be downloaded ({error}). Check the internet connection and run start.cmd again.")
    fresh, target = RUNTIME / "searxng.new", RUNTIME / "searxng"
    shutil.rmtree(fresh, ignore_errors=True)
    for item in archive.infolist():
        name = item.filename.split("/", 1)[1]
        if item.is_dir() or ".." in name or not (name.startswith("searx/") or name == "LICENSE"):
            continue
        path = fresh / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(archive.read(item))
    shutil.rmtree(target, ignore_errors=True)
    fresh.rename(target)
    marker.write_text(wanted)


def own_key():
    if not KEY_FILE.is_file():
        KEY_FILE.write_text("lcs_" + secrets.token_urlsafe(32), encoding="ascii")
    key = KEY_FILE.read_text(encoding="utf-8-sig").strip()
    if len(key) < 20:
        sys.exit("  key.txt is too short. Delete it, and a new key is made at the next start.")
    return key


# SearXNG --------------------------------------------------------------------

class SearXNG:
    """Starts it, watches it, and starts it again when it stops or no longer answers."""

    def __init__(self):
        self.process, self.ready, self.restarts = None, False, -1
        self.secret = secrets.token_hex(32)

    def start(self):
        self.restarts += 1
        log_path = DATA / "searxng.log"
        if log_path.is_file() and log_path.stat().st_size > 5_000_000:
            os.replace(log_path, DATA / "searxng.old.log")
        with open(log_path, "ab") as log:
            self.process = subprocess.Popen(
                [sys.executable, str(HERE / "searxng.py")], stdin=subprocess.PIPE, stdout=log, stderr=log, creationflags=NO_WINDOW, cwd=HERE,
                env={**os.environ, "SEARXNG_SETTINGS_PATH": str(HERE / "settings.yml"), "SEARXNG_SECRET": self.secret,
                     "SEARXNG_PORT": str(SEARXNG_PORT), "SEARCH_VERSION": SEARXNG_COMMIT[:9], "PYTHONUTF8": "1"})

    def answers(self):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{SEARXNG_PORT}/healthz", timeout=5) as answer:
                return answer.status == 200
        except OSError:
            return False

    def watch(self):
        self.start()
        started, missed, quick = time.monotonic(), 0, 0
        while True:
            time.sleep(5 if self.ready else 1)
            ended = self.process.poll() is not None
            self.ready = not ended and self.answers()
            missed = 0 if self.ready else missed + 1
            if self.ready or (not ended and (missed < 4 or time.monotonic() - started < 90)):
                continue
            say(f"SearXNG {'stopped' if ended else 'does not answer'}. Starting it again.")
            if not ended:
                self.process.kill()
                self.process.wait()
            # Something that keeps failing is tried less and less often, up to once a minute.
            quick = quick + 1 if time.monotonic() - started < 120 else 0
            time.sleep(min(60, 2 ** min(quick, 6)))
            self.start()
            started, missed = time.monotonic(), 0

    def search(self, query, language, period, engines):
        values = {"q": query, "format": "json", "language": language, "engines": engines, "safesearch": "2"}
        if period:
            values["time_range"] = period
        with urllib.request.urlopen(f"http://127.0.0.1:{SEARXNG_PORT}/search?{urlencode(values)}", timeout=15) as answer:
            return json.load(answer)


# Searching ------------------------------------------------------------------

class Refused(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def on_site(host, sites):
    return any(host == site or host.endswith("." + site) for site in sites)


def tidy(rows, sites):
    """Real links only, one per page, without the sites a lesson shouldn't use. Trusted sites come first."""
    kept, seen = [], set()
    for row in rows:
        title, url = str(row.get("title") or "").strip(), str(row.get("url") or "")
        try:
            parts = urlsplit(url)
            host = (parts.hostname or "").removeprefix("www.")
        except ValueError:
            continue
        page = (host, parts.path.rstrip("/"), parts.query)
        if parts.scheme not in ("http", "https") or "." not in host or not title or len(url) > 1000 or page in seen or on_site(host, sites["never"]):
            continue
        seen.add(page)
        snippet = re.sub(r"\s+", " ", str(row.get("content") or "")).strip()
        kept.append({"title": title[:300], "url": url, "site": host, "snippet": snippet[:1000], "trusted": on_site(host, sites["first"]),
                     "published": str(row.get("publishedDate") or "")[:10] or None, "engines": sorted(row.get("engines") or [])})
    # A trusted page moves up five places, so a poor match on a good site doesn't beat every good match.
    order = sorted(range(len(kept)), key=lambda i: i - (5 if kept[i]["trusted"] else 0))
    return [kept[i] for i in order]


class Search:
    def __init__(self, engine):
        self.engine, self.lock = engine, threading.Lock()
        self.slots, self.active, self.queued, self.count, self.failed = threading.Semaphore(AT_ONCE), 0, 0, 0, 0
        self.asking = {}  # the same question at the same moment is asked once
        self.problems = {}
        self.db = sqlite3.connect(DATA / "answers.db", check_same_thread=False)
        self.db.execute("CREATE TABLE IF NOT EXISTS answers (id TEXT PRIMARY KEY, at REAL, rows TEXT)")
        self.db.commit()

    def kept(self, identifier):
        with self.lock:
            row = self.db.execute("SELECT rows FROM answers WHERE id = ? AND at > ?", (identifier, time.time() - KEEP_S)).fetchone()
        return json.loads(row[0]) if row else None

    def keep(self, identifier, rows):
        with self.lock:
            self.db.execute("DELETE FROM answers WHERE at < ?", (time.time() - KEEP_S,))
            self.db.execute("INSERT OR REPLACE INTO answers VALUES (?, ?, ?)", (identifier, time.time(), json.dumps(rows)))
            self.db.commit()

    def run(self, body):
        query, language, period, limit = body.get("query"), body.get("language", "en"), body.get("period"), body.get("limit", 8)
        if not isinstance(query, str) or not query.strip() or len(query) > 300:
            raise Refused(400, "query must be 1 to 300 characters.")
        if not isinstance(language, str) or not re.fullmatch(r"[a-z]{2,3}(-[A-Z]{2})?", language):
            raise Refused(400, "language must be a code such as en or hi.")
        if period not in (None, "day", "month", "year"):
            raise Refused(400, "period must be day, month or year.")
        if type(limit) is not int or not 1 <= limit <= 20:
            raise Refused(400, "limit must be from 1 to 20.")
        # A word that starts with ! or : is a command to SearXNG, not something to look for.
        query = re.sub(r"(^|\s)[!:]+", r"\1", re.sub(r"\s+", " ", query)).strip()
        if not query:
            raise Refused(400, "query has no words.")
        identifier = hashlib.sha256(json.dumps([query.lower(), language, period]).encode()).hexdigest()  # the words are not stored
        with self.lock:
            turn = self.asking.setdefault(identifier, [threading.Lock(), 0])
            turn[1] += 1
        try:
            with turn[0]:
                rows = self.kept(identifier)
                cached = rows is not None
                if not cached:
                    rows = self.ask(query, language, period)
                    if rows:
                        self.keep(identifier, rows)
        finally:
            with self.lock:
                turn[1] -= 1
                if not turn[1]:
                    self.asking.pop(identifier, None)
        return {"object": "list", "cached": cached, "data": rows[:limit]}

    def ask(self, query, language, period):
        if not self.engine.ready:
            raise Refused(503, "The search engine is starting. Try again in a few seconds.")
        with self.lock:
            if self.queued >= WAITING:
                raise Refused(503, "Too many searches are waiting. Try again in a few seconds.")
            self.queued += 1
        self.slots.acquire()
        with self.lock:
            self.queued -= 1
            self.active += 1
            self.count += 1
        try:
            sites = json.loads((HERE / "sites.json").read_text(encoding="utf-8-sig"))
            found, rows, down = [], [], {}
            for engines in (FIRST_ENGINES, SPARE_ENGINES):
                try:
                    answer = self.engine.search(query, language, period, engines)
                except (OSError, ValueError) as error:
                    down[engines] = str(error)[:100]
                    continue
                found += answer.get("results") or []
                down.update({str(row[0]): str(row[1]) for row in answer.get("unresponsive_engines") or []})
                rows = tidy(found, sites)
                if len(rows) >= ENOUGH:
                    break
            self.problems = down
            if not rows and down:
                self.failed += 1
                say(f"No engine answered: {down}")
                raise Refused(503, "The search engines did not answer. Try again later.")
            return rows
        finally:
            with self.lock:
                self.active -= 1
            self.slots.release()


# The API --------------------------------------------------------------------

class Handler(BaseHTTPRequestHandler):
    server_version, sys_version, protocol_version, timeout = "LessonCloudSearch", "", "HTTP/1.1", 30
    key, search, engine, calls = "", None, None, deque()
    calls_lock = threading.Lock()

    def log_message(self, *_):
        pass  # what people look up is not written down

    def reply(self, code, data, kind="application/json; charset=utf-8", headers=()):
        body = data if isinstance(data, bytes) else json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        for name, value in (("Content-Type", kind), ("Content-Length", str(len(body))), ("Cache-Control", "no-store"),
                            ("X-Content-Type-Options", "nosniff"), *headers):
            self.send_header(name, value)
        if code >= 400:
            self.close_connection = True
            self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def fail(self, code, message):
        self.reply(code, {"error": {"message": message}}, headers=(("Retry-After", "5"),) if code in (429, 503) else ())

    def allowed(self):
        given = self.headers.get("Authorization", "").removeprefix("Bearer ").strip()
        if hmac.compare_digest(given.encode(), self.key.encode()):
            return True
        self.fail(401, "The key is missing or wrong.")
        return False

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/health":
            return self.reply(200 if self.engine.ready else 503, {"status": "ok" if self.engine.ready else "starting"})
        if path == "/":
            return self.reply(200, (HERE / "page.html").read_bytes(), "text/html; charset=utf-8", ((
                "Content-Security-Policy",
                "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"),))
        if path not in ("/v1/models", "/lessoncloud/status"):
            return self.fail(404, "Not found. Search with POST /v1/search.")
        if not self.allowed():
            return None
        if path == "/v1/models":
            return self.reply(200, {"object": "list", "data": []})  # no AI model here, so no gateway sends it chats
        search = self.search
        return self.reply(200, {**status([], slots=AT_ONCE, active=search.active, queued=search.queued, api="search"), "search": {
            "ready": self.engine.ready, "searches": search.count, "failed": search.failed, "restarts": max(0, self.engine.restarts),
            "engines_with_problems": search.problems}})

    def do_POST(self):
        if urlsplit(self.path).path != "/v1/search":
            return self.fail(404, "Not found. Search with POST /v1/search.")
        if not self.allowed():
            return None
        try:
            size = int(self.headers.get("Content-Length", ""))
        except ValueError:
            return self.fail(411, "Send a Content-Length.")
        if not 0 < size <= MAX_BODY:
            return self.fail(413, "Send a small JSON object.")
        try:
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            return self.fail(400, "Send a JSON object such as {\"query\": \"water cycle\"}.")
        with self.calls_lock:
            now = time.monotonic()
            while self.calls and self.calls[0] < now - 60:
                self.calls.popleft()
            full = len(self.calls) >= PER_MINUTE
            if not full:
                self.calls.append(now)
        if full:
            return self.fail(429, "Too many searches this minute. Try again shortly.")
        try:
            found = self.search.run(body)
        except Refused as error:
            return self.fail(error.code, str(error))
        except Exception as error:  # the caller gets a clean answer, the log the reason
            say(f"Search failed: {type(error).__name__}: {error}")
            return self.fail(500, "The search failed. See data\\server.log on the search PC.")
        return self.reply(200, found)


class Server(ThreadingHTTPServer):
    daemon_threads, allow_reuse_address, request_queue_size = True, False, 64

    def server_bind(self):
        if os.name == "nt":  # otherwise Windows lets two programs share a port
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def handle_error(self, request, client_address):
        pass  # a caller that hung up


def taken(port):
    with socket.socket() as probe:
        probe.settimeout(1)
        return probe.connect_ex(("127.0.0.1", port)) == 0


def main():
    for folder in (RUNTIME, DATA):
        folder.mkdir(exist_ok=True)
    for port in (PORT, SEARXNG_PORT):
        if taken(port):
            sys.exit(f"  Port {port} is already used on this PC: by another program, or because this server is already running.\n"
                     "  Nothing was started or changed. README.md says how to choose another port.")
    install()
    key, engine = own_key(), SearXNG()
    Handler.key, Handler.engine, Handler.search = key, engine, Search(engine)
    try:
        server = Server((ADDRESS, PORT), Handler)
    except OSError as error:
        sys.exit(f"  Port {PORT} could not be opened: {error}")
    threading.Thread(target=server.serve_forever, daemon=True).start()
    threading.Thread(target=engine.watch, daemon=True).start()
    print("  Starting SearXNG...", flush=True)
    for _ in range(90):
        if engine.ready:
            break
        time.sleep(1)
    else:
        print("  SearXNG has not started yet. The reason is in data\\searxng.log. It keeps trying.")
    say(f"Serving on {ADDRESS}:{PORT}")
    print(f"""
  LessonCloud web search is running. Keep this window open.

    Try it here:  http://localhost:{PORT}
    API:          POST http://localhost:{PORT}/v1/search
    Key:          in key.txt in this folder. Keep it secret.

  Press Ctrl+C to stop.
""", flush=True)
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        print("  Stopped.")


def test():
    key = own_key()
    for query, language in (("methods of irrigation", "en"), ("प्रकाश संश्लेषण", "hi"), ("latest discoveries about the Moon", "en")):
        request = urllib.request.Request(
            f"http://127.0.0.1:{PORT}/v1/search", json.dumps({"query": query, "language": language, "limit": 4}).encode(),
            {"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
        started = time.monotonic()
        try:
            with urllib.request.urlopen(request, timeout=40) as answer:
                found = json.load(answer)
        except urllib.error.HTTPError as error:
            sys.exit(f"  Failed: {json.load(error)['error']['message']}")
        except OSError:
            sys.exit("  The server is not running. Run start.cmd first and leave its window open.")
        print(f"\n  {query}  ({len(found['data'])} results, {time.monotonic() - started:.1f} s{', kept from before' if found['cached'] else ''})")
        for row in found["data"]:
            print(f"    {row['title'][:70]}\n      {row['url'][:100]}")
        if not found["data"]:
            sys.exit("  Failed: no results.")
    print("\n  It works.")


if __name__ == "__main__":
    test() if sys.argv[1:] == ["test"] else main()

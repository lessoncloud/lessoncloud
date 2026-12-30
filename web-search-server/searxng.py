"""Runs SearXNG on Windows, unchanged. server.py starts this file; do not start it yourself.

SearXNG is free software under the AGPL-3.0 (runtime\\searxng\\LICENSE, https://github.com/searxng/searxng).
"""

import os
import sys
import threading
import types
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "runtime" / "searxng"))

# Two things SearXNG expects from Linux and from git, and does not need here.
pwd = types.ModuleType("pwd")
pwd.getpwuid = lambda uid: types.SimpleNamespace(pw_name="user", pw_uid=uid)
sys.modules["pwd"] = pwd
version = types.ModuleType("searx.version_frozen")
version.VERSION_STRING = version.VERSION_TAG = version.DOCKER_TAG = os.environ["SEARCH_VERSION"]
version.GIT_URL, version.GIT_BRANCH = "https://github.com/searxng/searxng", "master"
sys.modules["searx.version_frozen"] = version


def stop_with_the_server():
    """server.py holds the other end of this pipe. When it is gone, however it ended, so is SearXNG."""
    os.read(0, 1)
    os._exit(0)


threading.Thread(target=stop_with_the_server, daemon=True).start()

from searx.webapp import app  # noqa: E402
from waitress import serve  # noqa: E402

serve(app, host="127.0.0.1", port=int(os.environ["SEARXNG_PORT"]), threads=12, ident=None)

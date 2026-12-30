# LessonCloud web search

A free search server for the Mig PC. [SearXNG](https://github.com/searxng/searxng) asks Yahoo and DuckDuckGo, and Google when those find too little. `server.py` puts a key and a small API in front of it on port **8090**. No account, no paid service, no graphics card; about 120 MB of memory.

## Set up on Mig

1. Copy this folder to Mig, for example to `D:\web-search-server`. Leave out `runtime`, `data` and `key.txt` if they exist.
2. Double-click **`start.cmd`**. The first time it downloads Python and SearXNG into this folder, which takes a minute or two. Nothing else on the PC is changed.
3. If Windows asks about the firewall, **Cancel** is fine when you use the tunnel below. Allow it only if other PCs on your network should reach it directly.
4. Open <http://localhost:8090>, paste the key from `key.txt` and search. Or run `.\start.cmd test`.
5. To start it whenever you sign in to Windows, run `.\start.cmd autostart` once (`noautostart` undoes it).

Keep the window open; minimising is fine. SearXNG is started again by itself if it stops.

## Connect LessonCloud

1. In Cloudflare, open the tunnel that runs on Mig and add a public hostname, for example `lc-search-server.lessoncloud.app`, to `http://localhost:8090`.
2. In the web app's settings on the host, add these and deploy again:

   | Name | Value |
   |---|---|
   | `WEB_SEARCH_URL` | `https://lc-search-server.lessoncloud.app` |
   | `WEB_SEARCH_KEY` | the text in `key.txt` |

   For local development put the same two lines in the `.env` file at the repository root.

If this server is off, LessonCloud uses Wikipedia alone.

## The AI gateway (port 8080)

Nothing has to be changed or added there. This server follows the rules in the gateway's `connect/README.md` (key, `/health`, `/v1/models`, `/lessoncloud/status`, error format), and says that it has no AI models, so it is never sent chats. **Do not add it in the control panel as a device**: the panel takes only text, image and speech servers and will say so.

Port 8090 on the gateway PC belongs to Strata, the main text model. `start.cmd` refuses to start there and changes nothing.

## API

`Authorization: Bearer <key>` on everything except `/health` and the test page.

```
POST /v1/search
{"query": "water cycle", "language": "en", "limit": 8, "period": "month"}
```

Only `query` is needed (up to 300 characters). `limit` is 1 to 20. `period` is `day`, `month` or `year`.

```json
{"object": "list", "cached": false, "data": [
  {"title": "...", "url": "https://...", "site": "nasa.gov", "snippet": "...", "trusted": true, "published": "2026-12-01", "engines": ["yahoo"]}
]}
```

Errors are `{"error": {"message": "..."}}`: 400 wrong request, 401 wrong key, 429 more than 60 searches in a minute, 503 starting, busy or no engine answered. Wait a few seconds after 429 and 503.

| Address | Tells |
|---|---|
| `GET /health` | `{"status": "ok"}`, or 503 while starting |
| `GET /lessoncloud/status` | Load, memory, and which engines have problems |

## Change it

- **Sites that come first or never appear:** `sites.json`. It works from the next search.
- **Engines:** `settings.yml`, and `FIRST_ENGINES` in `server.py`. Restart afterwards.
- **Another port:** run `set SEARCH_PORT=8095` before `start.cmd` in the same window. SearXNG uses the port after it.
- **A new key:** delete `key.txt` and restart, then change `WEB_SEARCH_KEY` too.
- **A new SearXNG:** change `SEARXNG_COMMIT` in `server.py` and restart. Engines change their pages, so do this when `start.cmd test` finds little for more than a day.

## Good to know

- Engines can block the office's internet address for a while when there are many searches. Answers are therefore kept for a day, and other engines take over.
- Most search engines do not allow automated use in their terms. Keep the number of searches low.
- What people search for is never written down. Kept answers have no search words, only a code.
- SearXNG is used unchanged, under the AGPL-3.0. Its licence is in `runtime\searxng\LICENSE`.

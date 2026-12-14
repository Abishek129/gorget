# Gorget website

Static site built from `Gorget_Master_Website_Blueprint_copy.pdf`, plus one Vercel serverless function for the live tracker (`tracker_to_site.md`). No build step and no framework.

## Deploy (Vercel)
1. Import this folder as a Vercel project. Framework preset: **Other**. No build command.
2. Project → Settings → Environment Variables (Production, and Preview if wanted):
   | Name | Value | Secret? |
   | --- | --- | --- |
   | `TRACKER_FEED_URL` | the ngrok address of the Gorget PC | No |
   | `TRACKER_FEED_TOKEN` | the shared token from `tracker/.env` on the Gorget PC (get it privately) | **Yes** |
3. Redeploy after adding or changing them.

The token is used only in `api/tracker.js`, on Vercel's server. It never appears in any file sent to the browser, and the browser never calls ngrok. Keep the token out of code, commits and chats. If it leaks, generate a new one on the PC, restart the tracker, and update Vercel.

## Run locally
The pages use root paths and `/api/tracker`, so serve them with Vercel's dev server:

```
npx vercel dev
```

`npx serve .` also works for the static pages, but the tracker then shows OFFLINE because the API function doesn't run.

## How tracker data flows
```
browser ──▶ /api/tracker (api/tracker.js, on Vercel) ──▶ ngrok ──▶ Gorget PC feed
```
- `api/tracker.js` calls the feed at most once a minute per instance and sends `Cache-Control: public, s-maxage=60, stale-while-revalidate=60`.
- **LIVE** when the PC's data is less than 10 min old, **DELAYED** when older, **OFFLINE** when the feed doesn't answer. While offline, the page shows the last data received (up to 24 h old) and labels it with its age. If there is none, it shows no numbers.
- The homepage "Live monitor" chip and the $ stat in Section 5 use the same endpoint, and show "—" while offline.

## Structure
| Path | What |
| --- | --- |
| `index.html` | Homepage, sections 1–5 |
| `architecture/`, `company/` | Sub-pages |
| `incidents/` | Live Safe tracker page, served at `/tracker` (rewrite in `vercel.json`) and `/incidents` |
| `api/tracker.js` | Server-side feed loader: token, 8 s timeout, 60 s cache, LIVE/DELAYED/OFFLINE |
| `css/site.css` | Design system |
| `js/config.js` | Links (GitHub, Telegram) and scanner RPCs |
| `js/site.js` | Shared header, drawer, footer and disclaimers, live stats, tabs |
| `js/tracker.js` | Tracker page view, refreshes every 60 s |
| `js/scanner.js` | In-browser read-only Safe scanner |
| `js/safe-official.js` | Official Safe addresses (generated from `@safe-global/safe-deployments`) |
| `js/vendor/noble-hashes/` | keccak-256 (MIT) |
| `img/` | The 11 illustrations |

## Checks before going public (from tracker_to_site.md §8)
1. With the variables set: `/tracker` shows **LIVE** and incidents.
2. Wrong `TRACKER_FEED_URL` → **OFFLINE**, no crash.
3. The token appears in no static file, and the browser's network tab shows only `/api/tracker`, never ngrok.
4. On Vercel: stop the tracker for a minute → OFFLINE within about 2 minutes → LIVE again after restart.

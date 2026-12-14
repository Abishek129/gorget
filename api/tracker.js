// GET /api/tracker — Vercel serverless function (Node 18+). Port of site/lib/tracker.ts + app/api/tracker/route.ts
// from the Gorget repo. See tracker_to_site.md.
// - Only this server calls the feed; the browser never does. TRACKER_FEED_URL / TRACKER_FEED_TOKEN are Vercel
//   environment variables and never reach the browser (no NEXT_PUBLIC_*, nothing in the static files).
// - At most one feed call per server instance per minute; the CDN header below caches on top of that.
// - LIVE when live.updatedAt < 10 min old, DELAYED when older, OFFLINE when the feed doesn't answer correctly.
//   While offline, the last good data from this instance (≤ 24 h old) is returned, labelled offline, never as live.
"use strict";

const LIVE_MAX_AGE_MS = 10 * 60_000;
const KEEP_LAST_MS = 24 * 3600_000;
const CACHE_MS = 60_000;
const TIMEOUT_MS = 8_000;

let cache = null;    // { at, result }
let lastGood = null; // { at, feed }

function feedConfig() {
  const url = (process.env.TRACKER_FEED_URL || "").trim();
  const token = (process.env.TRACKER_FEED_TOKEN || "").trim();
  if (!url || !token) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.hostname !== "127.0.0.1") return null;
  } catch { return null; }
  return { url: url.replace(/\/+$/, ""), token };
}

const isFeed = (x) => !!x && x.kind === "gorget-tracker-feed" && x.version === 1 && Array.isArray(x.incidents)
  && !!x.chains && typeof x.chains === "object" && !!x.live && typeof x.live.updatedAt === "string";

async function loadTracker(now = Date.now()) {
  if (cache && now - cache.at < CACHE_MS) return cache.result;
  const fetchedAt = new Date(now).toISOString();
  let result = null;
  const cfg = feedConfig();
  if (cfg) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const r = await fetch(`${cfg.url}/v1/snapshot`, {
        headers: { authorization: `Bearer ${cfg.token}`, "ngrok-skip-browser-warning": "1", accept: "application/json" },
        signal: ctl.signal, cache: "no-store",
      });
      const body = r.ok ? await r.json() : null;
      if (isFeed(body)) {
        lastGood = { at: now, feed: body };
        result = { mode: now - Date.parse(body.live.updatedAt) < LIVE_MAX_AGE_MS ? "live" : "delayed", feed: body, fetchedAt };
      }
    } catch { /* PC off, tunnel down, bad JSON or timeout → offline */ }
    finally { clearTimeout(timer); }
  }
  if (!result) result = { mode: "offline", feed: lastGood && now - lastGood.at < KEEP_LAST_MS ? lastGood.feed : null, fetchedAt };
  cache = { at: now, result };
  return result;
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.statusCode = 405; res.setHeader("allow", "GET"); return res.end();
  }
  const result = await loadTracker();
  res.statusCode = 200;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "public, s-maxage=60, stale-while-revalidate=60");
  res.end(JSON.stringify(result));
};
module.exports.loadTracker = loadTracker;

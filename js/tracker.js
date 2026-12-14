// Live Safe tracker page (/tracker). Port of site/app/tracker/TrackerView.tsx from the Gorget repo.
// Reads only this site's own /api/tracker (never the feed directly) and refreshes every 60 s.
// The badge says honestly how fresh the data is: LIVE, DELAYED, or OFFLINE (with the last data received, if any).
(function () {
  "use strict";
  const RULES = {
    R0: "gas-refund fields set",
    R2: "delegatecall outside Safe's own batching",
    R3: "Safe logic contract (slot 0) changed",
    R4: "owners or threshold changed",
    R5: "module, guard or fallback handler changed",
    R10: "token spending permission granted",
    R14: "unlimited token approval",
  };
  const CHAIN_NAME = { base: "Base", ethereum: "Ethereum" };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (n) => (typeof n === "number" && isFinite(n) ? n : 0);
  const usd = (n) => { n = num(n); return n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(n < 10 ? 2 : 0)}`; };
  const int = (n) => Math.round(num(n)).toLocaleString("en-US");
  const cname = (k) => CHAIN_NAME[k] || k;
  function ago(iso, now) {
    if (!iso) return "unknown";
    const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
    if (s < 90) return `${s}s ago`;
    if (s < 5400) return `${Math.round(s / 60)} min ago`;
    if (s < 172800) return `${Math.round(s / 3600)} h ago`;
    return `${Math.round(s / 86400)} days ago`;
  }
  const lagText = (s) => (s === null || s === undefined ? "unknown" : s < 90 ? `${s}s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
  function sumDays(days, from) {
    const t = { safeTxs: 0, flaggedTxs: 0, usdAtRisk: 0, usdScanned: 0, moduleTxs: 0, moduleFlagged: 0, moduleUsdAtRisk: 0 };
    for (const [d, v] of Object.entries(days || {})) {
      if (from && d < from) continue;
      for (const k of Object.keys(t)) t[k] += num(v[k]);
    }
    return t;
  }
  const safeHref = (u) => (/^https:\/\//.test(u || "") ? u : null);

  const state = { res: null, now: Date.now(), chain: "all", modulesOnly: false };
  const root = () => document.getElementById("trk");

  function badge(mode) {
    return {
      live: '<span class="badge badge-live"><i></i>LIVE</span>',
      delayed: '<span class="badge badge-delayed">DELAYED</span>',
      offline: '<span class="badge badge-offline">OFFLINE</span>',
    }[mode];
  }

  function chainCard(k, f, now, showLive) {
    const c = f.chains[k] || {};
    const today = new Date(now).toISOString().slice(0, 10);
    const day = sumDays(c.days, today), week = sumDays(c.days);
    const m = (f.modules || {})[k];
    let lag = "";
    if (showLive && c.live) lag = c.live.lastScanOk ? `${lagText(c.live.lagSec)} behind the chain` : '<span class="bad">last scan failed, retrying</span>';
    return `
      <article class="chain-card glass">
        <header><h2>${esc(cname(k))}</h2><span class="lag ${showLive && c.live && !c.live.lastScanOk ? "bad" : ""}">block ${int(c.lastBlock)}${lag ? " · " + lag : ""}</span></header>
        <dl>
          <div><dt>Safe txs checked today</dt><dd>${int(day.safeTxs)}<small>${int(week.safeTxs)} in 7 days</small></dd></div>
          <div><dt>Flagged today</dt><dd class="${day.flaggedTxs > 0 ? "warn" : ""}">${int(day.flaggedTxs)}<small>${int(week.flaggedTxs)} in 7 days</small></dd></div>
          <div><dt>At risk in flagged txs (7 days)</dt><dd>${usd(week.usdAtRisk)}<small>of ${usd(week.usdScanned)} moved</small></dd></div>
          <div><dt>Module executions (7 days)</dt><dd class="${week.moduleFlagged > 0 ? "warn" : ""}">${int(week.moduleTxs)}<small>${int(week.moduleFlagged)} flagged · ${usd(week.moduleUsdAtRisk)} at risk</small></dd></div>
        </dl>
        ${m ? `<p class="foot">${int(m.withModules)} Safes seen with modules enabled${m.unknown ? ` · ${int(m.unknown)} couldn't be read` : ""}</p>` : ""}
      </article>`;
  }

  function incidentRow(x, now) {
    const rules = x.rules || [];
    const href = safeHref(x.explorer);
    const h = String(x.tx_hash || "");
    return `
      <li class="inc">
        <div class="inc-top">
          <span class="ago">${esc(ago(x.time, now))}</span>
          <span class="chn">${esc(cname(x.chain))}</span>
          ${rules.map((r) => `<span class="rule" title="${esc(RULES[r] || r)}">${esc(r)}</span>`).join("")}
          ${x.label ? `<span class="lbl">${esc(x.label)}</span>` : ""}
          ${x.executed === false ? '<span class="chn">tx failed</span>' : ""}
          <span class="risk">${num(x.usd_at_risk) > 0 ? `${usd(x.usd_at_risk)} at risk` : ""}</span>
        </div>
        <p class="what">${esc(rules.map((r) => RULES[r] || r).join(" · "))}</p>
        <ul class="det">${(x.details || []).slice(0, 3).map((d) => `<li>${esc(d)}</li>`).join("")}</ul>
        <p class="meta">Safe <span class="mono">${esc(x.safe)}</span>${href && h ? ` · <a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(h.slice(0, 10))}…${esc(h.slice(-6))} ↗</a>` : ""}</p>
      </li>`;
  }

  function modulesPanel(f) {
    const rows = Object.entries(f.modules || {}).flatMap(([k, m]) => (m.latest || []).slice(0, 12).map((s) => ({ k, ...s })));
    if (!rows.length) return "";
    return `
      <section class="trk-panel glass">
        <div class="trk-panel-head"><div>
          <h2>Safes with modules enabled</h2>
          <p style="font-size:14px;color:var(--slate);max-width:760px">A module can move a Safe's funds without any owner signature, and a Safe Guard (v1.4.1) never sees those transactions. Gorget's own rules refuse to add one.</p>
        </div></div>
        <ul class="mod-list">
          ${rows.map((s) => `<li><span class="chn">${esc(cname(s.k))}</span><span class="mono">${esc(s.safe)}</span><span>${s.status === "unknown" ? "couldn't read the list" : `${(s.modules || []).length}${s.more_than_10 ? "+" : ""} module${(s.modules || []).length === 1 ? "" : "s"}`}</span></li>`).join("")}
        </ul>
      </section>`;
  }

  function render() {
    const res = state.res, now = state.now, el = root();
    const howWasOpen = !!(el.querySelector(".how") || {}).open;
    queueMicrotask(() => { const h = el.querySelector(".how"); if (h && howWasOpen) h.open = true; });
    if (!res || !res.feed) {
      el.innerHTML = `<div class="trk-status">${badge("offline")}<span>The live tracker is not running right now, so there is no data to show. Check back soon.</span></div>
        <div class="trk-empty glass">No numbers are shown while the tracker is offline — we never present old data as live.</div>`;
      return;
    }
    const f = res.feed;
    const chains = Object.keys(f.chains || {}).sort();
    const list = (f.incidents || []).filter((x) => (state.chain === "all" || x.chain === state.chain) && (!state.modulesOnly || x.source === "module"));
    const statusText = {
      live: `Updated ${ago(f.live && f.live.updatedAt, now)} · refreshes every minute`,
      delayed: `The tracker PC last reported ${ago(f.live && f.live.updatedAt, now)}; it may be catching up or paused.`,
      offline: `The live tracker is not running right now. Showing the last data received, from ${ago(f.servedAt, now)}.`,
    }[res.mode];

    el.innerHTML = `
      <div class="trk-status">${badge(res.mode)}<span>${esc(statusText)}</span></div>
      <div class="chain-cards">${chains.map((k) => chainCard(k, f, now, res.mode !== "offline")).join("")}</div>

      <section class="trk-panel glass">
        <div class="trk-panel-head">
          <div><h2>Flagged transactions</h2><p>Newest ${int((f.incidents || []).length)} of ${int(f.incidentsTotal)} in the last 30 days</p></div>
          <div class="filters" role="group" aria-label="Filter flagged transactions">
            ${["all", ...chains].map((c) => `<button class="chip glass" type="button" data-chain="${esc(c)}" aria-pressed="${state.chain === c}">${c === "all" ? "All chains" : esc(cname(c))}</button>`).join("")}
            <label class="check"><input type="checkbox" data-modules ${state.modulesOnly ? "checked" : ""}> Via module only</label>
          </div>
        </div>
        ${list.length ? `<ul class="inc-list">${list.map((x) => incidentRow(x, now)).join("")}</ul>` : '<p class="muted" style="margin-top:22px;font-size:14px">Nothing flagged for this filter yet.</p>'}
      </section>

      ${modulesPanel(f)}

      <details class="how glass">
        <summary>How this is measured <span class="plus" aria-hidden="true" style="color:var(--gold)">+</span></summary>
        <ul>${(f.notes || []).map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
      </details>`;
  }

  // Event delegation survives re-renders.
  document.addEventListener("click", (e) => {
    const b = e.target.closest("#trk [data-chain]");
    if (b) { state.chain = b.dataset.chain; render(); }
  });
  document.addEventListener("change", (e) => {
    if (e.target.matches("#trk [data-modules]")) { state.modulesOnly = e.target.checked; render(); }
  });

  async function refresh(fresh) {
    try { state.res = await window.gorgetTracker(fresh); }
    catch { if (!state.res) state.res = { mode: "offline", feed: null }; else state.res = { ...state.res, mode: "offline" }; }
    state.now = Date.now();
    render();
  }

  document.addEventListener("DOMContentLoaded", () => {
    refresh(false);
    setInterval(() => refresh(true), 60_000);
    setInterval(() => { state.now = Date.now(); if (state.res) render(); }, 15_000);
  });
})();

// Shared page chrome (header, 3-line drawer, footer), live tracker stats, tabs and reveal-on-scroll.
(function () {
  "use strict";
  const C = window.GORGET_CONFIG || {};
  const path = location.pathname.replace(/index\.html$/, "");
  const here = (p) => [].concat(p).some((x) => (x === "/" ? path === "/" : path.startsWith(x)));
  const tg = C.telegramUrl || "/#scanner";
  const tgAttrs = C.telegramUrl ? ' target="_blank" rel="noopener"' : "";
  const gh = C.githubUrl || "#";

  const ICON = {
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    close: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    arrow: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  };
  window.GORGET_ICON = ICON;

  const NAV = [
    { href: "/#scanner", label: "Live Scanner", desc: "Read-only Safe vulnerability check & instant Telegram alerts", match: null },
    { href: "/architecture/", label: "Architecture", desc: "How our forked Rust simulator, 15 deterministic rules, and on-chain guard work", match: "/architecture" },
    { href: "/tracker", label: "Incident Tracker", desc: '<span data-stat="usdScanned">Live</span> moving Safe volume scanned and real risks flagged on Ethereum &amp; Base', match: ["/incidents", "/tracker"] },
    { href: "/company/", label: "Company", desc: "Our mission against the $17B/year crypto theft crisis, security ethos, and sovereignty model", match: "/company" },
    { href: gh, label: "GitHub", desc: "Open-source Solidity guard, Foundry exploit tests, and rule engine", match: null, ext: true },
  ];

  const header = `
  <header class="site-header">
    <div class="container header-inner">
      <div class="header-left">
        <button class="menu-trigger" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="drawer" data-drawer-open>${ICON.menu}</button>
        <a class="brand" href="/"${path === "/" ? ' aria-current="page"' : ""}><img src="/img/logo.png" width="516" height="159" alt="Gorget home"></a>
      </div>
      <nav aria-label="Primary">
        <ul class="nav-links">
          ${NAV.map((n) => `<li><a href="${n.href}"${n.ext ? ' target="_blank" rel="noopener"' : ""}${n.match && here(n.match) ? ' aria-current="page"' : ""}>${n.label}</a></li>`).join("")}
        </ul>
      </nav>
      <span aria-hidden="true"></span>
    </div>
  </header>
  <div class="drawer-backdrop" data-drawer-close></div>
  <aside class="drawer glass" id="drawer" role="dialog" aria-modal="true" aria-label="Menu" aria-hidden="true" inert>
    <div class="drawer-top">
      <span class="tag">Gorget · Menu</span>
      <button class="drawer-close" type="button" aria-label="Close menu" data-drawer-close>${ICON.close}</button>
    </div>
    <ul class="drawer-nav">
      ${NAV.map((n) => `<li><a href="${n.href}"${n.ext ? ' target="_blank" rel="noopener"' : ""} data-drawer-link><strong>${n.label}</strong><span class="arrow">${ICON.arrow}</span><span>${n.desc}</span></a></li>`).join("")}
    </ul>
    <div class="drawer-bottom">
      <a class="btn btn-gold" href="/#scanner" data-drawer-link data-focus-scan>Scan Safe Free</a>
      <a class="btn btn-glass glass" href="${tg}"${tgAttrs} data-drawer-link>Get Telegram Alerts</a>
    </div>
  </aside>`;

  const footer = `
  <footer class="site-footer">
    <div class="container">
      <div class="footer-top">
        <a class="footer-brand" href="/"><img src="/img/logo.png" width="516" height="159" alt="Gorget home"></a>
        <ul class="footer-links">
          <li><a href="/#scanner">Live Scanner</a></li>
          <li><a href="/architecture/">Architecture</a></li>
          <li><a href="/tracker">Live Safe tracker</a></li>
          <li><a href="/company/">Company</a></li>
          <li><a href="${gh}" target="_blank" rel="noopener">GitHub</a></li>
          <li><a href="${tg}"${tgAttrs}>Telegram Alerts</a></li>
        </ul>
      </div>
      <div class="disclaimers">
        <p><strong>1. Non-Custodial Software:</strong> Gorget is an independent pre-execution transaction simulation and policy-verification software provider, not a bank, broker-dealer, investment adviser, or qualified custodian. Gorget never holds, controls, or has unilateral authority to move user funds.</p>
        <p><strong>2. Mainnet vs. Testnet Status:</strong> Gorget Watch Mode, Public Incident Tracker, and read-only wallet diagnostics operate on live Ethereum and Base mainnet data without requiring wallet signatures or token approvals. On-chain transaction blocking (<code>GorgetGuard</code>) and autonomous x402 agent co-signing are currently deployed on the Base Sepolia testnet for evaluation and testing purposes only; mainnet deployment is pending independent third-party smart contract audits.</p>
        <p><strong>3. Fail-Closed Architecture &amp; Timelocked Exit:</strong> When on-chain enforcement is enabled, Gorget operates on a fail-closed basis—meaning unverified, timed-out, or rule-violating transactions will revert rather than execute. Safe owners retain sovereign control and may remove <code>GorgetGuard</code> at any time following the mandatory on-chain timelock period.</p>
        <p><strong>4. Incident Tracker &amp; Simulation Metrics:</strong> Moving volume scanned and risks flagged reflect automated simulations of publicly broadcast Safe{Wallet} transactions and historical exploit replays across Ethereum and Base.</p>
        <p><strong>5. Third-Party Trademarks:</strong> Safe{Wallet}, Base, Ethereum, Telegram, and x402 belong to their respective owners and are referenced solely to describe technical compatibility.</p>
      </div>
      <div class="footer-bottom">
        <span>© <span data-year></span> Gorget. Independent pre-execution security layer.</span>
        <a href="mailto:${C.securityEmail || "security@gorget.xyz"}" class="mono">${C.securityEmail || "security@gorget.xyz"}</a>
      </div>
    </div>
  </footer>`;

  function mount() {
    const h = document.querySelector("[data-include=header]");
    const f = document.querySelector("[data-include=footer]");
    if (h) h.outerHTML = header;
    if (f) f.outerHTML = footer;
    document.querySelectorAll("[data-year]").forEach((e) => (e.textContent = new Date().getFullYear()));
    document.querySelectorAll("[data-link=github]").forEach((a) => { a.href = gh; a.target = "_blank"; a.rel = "noopener"; });
    document.querySelectorAll("[data-link=telegram]").forEach((a) => { a.href = tg; if (C.telegramUrl) { a.target = "_blank"; a.rel = "noopener"; } });
  }

  // ---------- drawer ----------
  function drawer() {
    const d = document.getElementById("drawer");
    const trigger = document.querySelector("[data-drawer-open]");
    if (!d || !trigger) return;
    const open = () => {
      document.body.classList.add("drawer-open");
      d.removeAttribute("inert"); d.setAttribute("aria-hidden", "false");
      trigger.setAttribute("aria-expanded", "true");
      setTimeout(() => d.querySelector(".drawer-close").focus(), 50);
    };
    const close = (focusBack = true) => {
      document.body.classList.remove("drawer-open");
      d.setAttribute("inert", ""); d.setAttribute("aria-hidden", "true");
      trigger.setAttribute("aria-expanded", "false");
      if (focusBack) trigger.focus();
    };
    trigger.addEventListener("click", open);
    document.querySelectorAll("[data-drawer-close]").forEach((b) => b.addEventListener("click", () => close()));
    d.querySelectorAll("[data-drawer-link]").forEach((a) => a.addEventListener("click", () => close(false)));
    document.addEventListener("keydown", (e) => {
      if (!document.body.classList.contains("drawer-open")) return;
      if (e.key === "Escape") close();
      if (e.key === "Tab") { // keep focus inside the drawer
        const f = [...d.querySelectorAll("a[href], button")];
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  }

  // "Scan Safe" links focus the scanner input once they land.
  function focusScanLinks() {
    document.addEventListener("click", (e) => {
      const a = e.target.closest("[data-focus-scan], a[href='/#scanner'], a[href='#scanner']");
      if (!a) return;
      const input = document.getElementById("scan-input");
      if (input && (path === "/" || path === "")) { setTimeout(() => input.focus({ preventScroll: true }), 450); }
    });
    if (location.hash === "#scanner") setTimeout(() => document.getElementById("scan-input")?.focus({ preventScroll: true }), 300);
  }

  // ---------- live stats (from the tracker's stats.json) ----------
  const fmtUsd = (n) => {
    if (!isFinite(n)) return "—";
    if (n >= 1e9) return `$${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B+`;
    if (n >= 1e6) return `$${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M+`;
    if (n >= 1e3) return `$${Math.floor(n / 1e3)}K+`;
    return `$${Math.floor(n)}`;
  };
  const fmtInt = (n) => (isFinite(n) ? Math.round(n).toLocaleString("en-US") : "—");
  window.GORGET_FMT = { usd: fmtUsd, int: fmtInt };

  // One shared call to /api/tracker per page load. Resolves to { mode: live|delayed|offline, feed|null, fetchedAt }.
  let trackerPromise = null;
  window.gorgetTracker = function (fresh) {
    if (!trackerPromise || fresh) trackerPromise = fetch(C.trackerApi || "/api/tracker", { cache: "no-store" })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    return trackerPromise;
  };
  function stats() {
    const els = document.querySelectorAll("[data-stat]");
    if (!els.length) return;
    const setMode = (m) => document.querySelectorAll("[data-tracker-mode]").forEach((e) => {
      e.dataset.trackerMode = m;
      const l = e.querySelector("[data-mode-label]");
      if (l) l.textContent = { live: "Live monitor", delayed: "Monitor delayed", offline: "Monitor offline" }[m];
    });
    const none = () => { setMode("offline"); els.forEach((e) => { if (e.textContent === "Live") return; e.textContent = "—"; e.title = "The live tracker is not running right now"; }); };
    window.gorgetTracker().then((t) => {
      // Numbers only when the feed is live or delayed — never old data presented as live.
      if (!t || !t.feed || t.mode === "offline") return none();
      const w = t.feed.last7Days || {};
      const v = { usdScanned: fmtUsd(w.usdScanned), flaggedTxs: fmtInt(w.flaggedTxs), safeTxs: fmtInt(w.safeTxs), usdAtRisk: fmtUsd(w.usdAtRisk) };
      els.forEach((e) => { const k = e.dataset.stat; if (v[k] && isFinite(w[k])) { if (e.dataset.count !== undefined) countUp(e, k, w[k]); else e.textContent = v[k]; } });
      setMode(t.mode);
    }).catch(none);
  }
  function countUp(el, key, target) {
    const isUsd = key.startsWith("usd");
    const run = () => {
      const t0 = performance.now(), dur = 1400;
      const step = (t) => {
        const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        el.textContent = isUsd ? fmtUsd(target * e) : fmtInt(target * e);
        if (p < 1) requestAnimationFrame(step); else el.textContent = isUsd ? fmtUsd(target) : fmtInt(target);
      };
      requestAnimationFrame(step);
    };
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return (el.textContent = isUsd ? fmtUsd(target) : fmtInt(target));
    const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { io.disconnect(); run(); } }, { threshold: 0.4 });
    io.observe(el);
  }

  // ---------- tabs (Section 2) ----------
  function tabs() {
    document.querySelectorAll("[role=tablist]").forEach((list) => {
      const ts = [...list.querySelectorAll("[role=tab]")];
      const select = (t, focus) => {
        ts.forEach((x) => {
          const on = x === t;
          x.setAttribute("aria-selected", on); x.tabIndex = on ? 0 : -1;
          const p = document.getElementById(x.getAttribute("aria-controls"));
          if (p) { p.hidden = !on; p.classList.toggle("is-in", on); }
        });
        if (focus) t.focus();
      };
      ts.forEach((t, i) => {
        t.addEventListener("click", () => select(t));
        t.addEventListener("keydown", (e) => {
          const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (k) { e.preventDefault(); select(ts[(i + k + ts.length) % ts.length], true); }
          if (e.key === "Home") { e.preventDefault(); select(ts[0], true); }
          if (e.key === "End") { e.preventDefault(); select(ts[ts.length - 1], true); }
        });
      });
    });
  }

  // ---------- reveal on scroll ----------
  function reveal() {
    const els = document.querySelectorAll(".reveal");
    if (!("IntersectionObserver" in window)) return els.forEach((e) => e.classList.add("is-in"));
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    els.forEach((e) => io.observe(e));
  }

  document.addEventListener("DOMContentLoaded", () => { mount(); drawer(); focusScanLinks(); stats(); tabs(); reveal(); });
})();

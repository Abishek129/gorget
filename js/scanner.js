// Gorget Live Scanner — a read-only risk report on a Safe's setup, run entirely in the visitor's browser.
// Port of site/lib/safe-check.ts from the Gorget repo:
// - Read-only JSON-RPC only (eth_getCode / eth_getStorageAt / eth_getBalance / eth_blockNumber / eth_chainId).
//   No wallet connection, no keys, no signatures, no transactions.
// - Settings come from STORAGE (spec A6), never from the Safe's own functions: a hijacked Safe runs attacker code
//   and could lie through its getters.
// - Every read is pinned to one block, so the report is a consistent snapshot.
// - Fail closed: anything unreadable becomes "couldn't verify", never "ok".
// - Official addresses come from js/safe-official.js, generated from @safe-global/safe-deployments.
import { keccak_256 } from "./vendor/noble-hashes/sha3.js";

const C = window.GORGET_CONFIG;
const OFFICIAL = window.SAFE_OFFICIAL;

// Safe storage layout (v1.x, SafeStorage.sol; verified against v1.4.1).
const SLOT = { singleton: 0n, modules: 1n, owners: 2n, ownerCount: 3n, threshold: 4n, nonce: 5n };
const GUARD_SLOT = "0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8";
const FALLBACK_SLOT = "0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5";
const SENTINEL = "0x0000000000000000000000000000000000000001";
const MAX_LIST = 100;
const LATEST = "1.5.0";
const PROXY_SELECTOR = "a619486e"; // masterCopy(), answered by every official SafeProxy since v1.1.1

// ---------- tiny hex / keccak helpers ----------
const hexToBytes = (h) => { h = h.replace(/^0x/, ""); if (h.length % 2) h = "0" + h; const b = new Uint8Array(h.length / 2); for (let i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16); return b; };
const bytesToHex = (b) => "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const keccakHex = (bytes) => bytesToHex(keccak_256(bytes));
const pad32 = (h) => h.replace(/^0x/, "").toLowerCase().padStart(64, "0");
function checksum(addr) {
  const lower = addr.replace(/^0x/, "").toLowerCase();
  const hash = keccakHex(new TextEncoder().encode(lower)).slice(2);
  let out = "0x";
  for (let i = 0; i < 40; i++) out += parseInt(hash[i], 16) >= 8 ? lower[i].toUpperCase() : lower[i];
  return out;
}
const hex = (n) => "0x" + n.toString(16);
const word = (v) => { if (typeof v !== "string" || !/^0x[0-9a-fA-F]*$/.test(v)) throw new Error("bad RPC value"); return BigInt(v === "0x" ? "0x0" : v); };
const addrOf = (v) => checksum("0x" + word(v).toString(16).padStart(64, "0").slice(24));
const isZero = (a) => /^0x0{40}$/i.test(a);
const mapSlot = (key, slot) => keccakHex(hexToBytes(pad32(key) + pad32(hex(slot))));
const short = (a) => (a && a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
function formatEth(wei) {
  const whole = wei / 10n ** 18n, frac = (wei % 10n ** 18n).toString().padStart(18, "0").slice(0, 4).replace(/0+$/, "");
  return `${whole.toLocaleString("en-US")}${frac ? "." + frac : ""}`;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- JSON-RPC (batched, timeout, fallback endpoints, one retry) ----------
async function rpcOnce(url, calls) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const body = calls.map((c, i) => ({ jsonrpc: "2.0", id: i, method: c.method, params: c.params }));
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`RPC HTTP ${r.status}`);
    const j = await r.json();
    if (!Array.isArray(j)) throw new Error("RPC did not answer the batch");
    const out = new Array(calls.length);
    for (const e of j) { if (e.error) throw new Error(`RPC error: ${e.error.message}`); out[e.id] = e.result; }
    if (out.some((v) => v === undefined)) throw new Error("RPC answer incomplete");
    return out;
  } finally { clearTimeout(timer); }
}
function makeRpc(chain) {
  let preferred = 0;
  return async function rpc(calls) {
    let last;
    for (let attempt = 0; attempt < chain.rpcs.length + 1; attempt++) {
      const i = (preferred + attempt) % chain.rpcs.length;
      try { const r = await rpcOnce(chain.rpcs[i], calls); preferred = i; return r; }
      catch (e) { last = e; await new Promise((res) => setTimeout(res, 350)); }
    }
    throw last;
  };
}

// ---------- the check ----------
async function checkSafe(chain, address) {
  const rpc = makeRpc(chain);
  const safe = checksum(address);
  const findings = [];
  const add = (level, title, detail) => findings.push({ level, title, detail });
  const singletons = OFFICIAL[chain.id].singletons;
  const handlers = OFFICIAL[chain.id].handlers;

  const [cid, bn] = await rpc([{ method: "eth_chainId", params: [] }, { method: "eth_blockNumber", params: [] }]);
  if (Number(word(cid)) !== chain.id) throw new Error("the RPC answered for a different chain");
  const block = hex(word(bn));
  const at = (slot) => ({ method: "eth_getStorageAt", params: [safe, typeof slot === "string" ? slot : hex(slot), block] });

  const [code, s0, sOwnerCount, sThreshold, sNonce, sGuard, sFallback, bal] = await rpc([
    { method: "eth_getCode", params: [safe, block] },
    at(SLOT.singleton), at(SLOT.ownerCount), at(SLOT.threshold), at(SLOT.nonce), at(GUARD_SLOT), at(FALLBACK_SLOT),
    { method: "eth_getBalance", params: [safe, block] },
  ]);
  const facts = { version: null, singleton: null, singletonType: null, owners: null, threshold: null, modules: null, guard: null, fallbackHandler: null, fallbackHandlerName: null, nonce: null, balance: null };
  const base = { chain, address: safe, block: word(bn).toString() };
  facts.balance = `${formatEth(word(bal))} ${chain.native}`;

  if (typeof code !== "string" || code === "0x") {
    add("info", "Not a Safe", `There is no contract at this address on ${chain.name}. It may be a personal wallet, or the Safe may live on another chain.`);
    return { ...base, isSafe: false, findings, facts };
  }
  const singleton = addrOf(s0);
  facts.singleton = singleton;
  const official = singletons[singleton.toLowerCase()];
  const proxyLike = code.length <= 2 + 2 * 400 && code.toLowerCase().includes(PROXY_SELECTOR);

  if (!official) {
    if (proxyLike) add("critical", "Safe code has been replaced", `This looks like a Safe proxy, but its implementation (storage slot 0) points to ${singleton}, which is not an official Safe release on ${chain.name}. This is the pattern of the Bybit hack: whoever wrote that contract controls the funds. Do not sign anything until this is understood.`);
    else add("info", "Not a Safe", "This contract is not a Safe proxy using an official Safe release, so the Safe checks don't apply.");
    return { ...base, isSafe: proxyLike, findings, facts };
  }
  facts.version = official.version;
  facts.singletonType = official.name;

  const [sCode] = await rpc([{ method: "eth_getCode", params: [singleton, block] }]);
  if (typeof sCode !== "string" || sCode === "0x") add("critical", "Implementation has no code", `The official address ${singleton} holds no code on ${chain.name}. The Safe cannot work as expected.`);
  else if (official.codeHash && keccakHex(hexToBytes(sCode)).toLowerCase() !== official.codeHash.toLowerCase())
    add("unverified", "Implementation code differs from the official build", `The code at ${singleton} doesn't match the code hash in Safe's deployment list for ${official.name}. This can happen on chains with special deployments; verify manually.`);
  else add("ok", `Official Safe implementation (${official.name})`, "Storage slot 0 points to an official Safe release, and its on-chain code matches the official code hash.");

  const vNum = official.version.split(".").map(Number);
  if (vNum[0] === 1 && vNum[1] < 3) add("warning", `Old Safe version (v${official.version})`, "Versions before v1.3.0 can't use transaction guards and miss later safety fixes. Consider migrating to a current version.");
  else if (official.version !== LATEST) add("info", `Safe v${official.version}`, `A newer version (v${LATEST}) exists. v${official.version} is still a supported release.`);

  async function walk(slot) {
    const out = [];
    let cur = SENTINEL;
    for (let i = 0; i <= MAX_LIST; i++) {
      const [v] = await rpc([at(mapSlot(cur, slot))]);
      const next = addrOf(v);
      if (next.toLowerCase() === SENTINEL) return out;
      if (isZero(next)) return null; // broken list → couldn't verify (fail closed)
      out.push(next);
      cur = next;
    }
    return null;
  }
  const [owners, modules] = await Promise.all([walk(SLOT.owners), walk(SLOT.modules)]);
  const threshold = Number(word(sThreshold));
  const ownerCount = Number(word(sOwnerCount));
  facts.threshold = threshold;
  facts.nonce = word(sNonce).toString();

  if (!owners || owners.length !== ownerCount) {
    add("unverified", "Owner list couldn't be read completely", "The owner list in storage didn't match the stored owner count (or is longer than this tool walks). Check the owners manually.");
  } else {
    const codes = owners.length ? await rpc(owners.map((o) => ({ method: "eth_getCode", params: [o, block] }))) : [];
    const contractOwners = owners.filter((_, i) => typeof codes[i] === "string" && codes[i] !== "0x" && !codes[i].toLowerCase().startsWith("0xef0100"));
    const nestedSlots = contractOwners.length ? await rpc(contractOwners.map((o) => ({ method: "eth_getStorageAt", params: [o, "0x0", block] }))) : [];
    facts.owners = owners.map((o, i) => {
      const c = codes[i];
      if (!c || c === "0x") return { address: o, kind: "key (EOA)" };
      if (c.toLowerCase().startsWith("0xef0100")) return { address: o, kind: `key with EIP-7702 delegation to ${checksum("0x" + c.slice(8, 48))}` };
      const k = contractOwners.indexOf(o);
      const nested = !!singletons[addrOf(nestedSlots[k]).toLowerCase()];
      return { address: o, kind: nested ? "another Safe (nested)" : "contract" };
    });
    const delegated = facts.owners.filter((o) => o.kind.startsWith("key with EIP-7702"));
    const contracts = facts.owners.filter((o) => o.kind === "contract");
    if (threshold === 0 || ownerCount === 0) add("critical", "Safe is not set up", "The threshold or owner count is zero. This Safe has not been initialised correctly.");
    else if (threshold === 1 && ownerCount === 1) add("high", "A single key controls this Safe (1 of 1)", "One stolen or phished key can move everything. Add owners and raise the threshold.");
    else if (threshold === 1) add("high", `Any one owner can act alone (1 of ${ownerCount})`, "A single stolen or fooled signer is enough to move funds. A threshold of at least 2 is the usual minimum.");
    else if (threshold === ownerCount) add("warning", `Every owner must sign (${threshold} of ${ownerCount})`, "If one owner loses their key, the funds are locked for good. Consider one spare signer (for example, 2 of 3).");
    else add("ok", `${threshold} of ${ownerCount} owners must sign`, "The threshold requires more than one signer and leaves room for a lost key.");
    if (delegated.length) add("info", `${delegated.length} owner(s) use an EIP-7702 delegation`, "These owner keys have delegated their account to contract code. Both the key and that code matter for the Safe's security.");
    if (contracts.length) add("info", `${contracts.length} owner(s) are contracts`, "Contract owners sign through their own logic. Their security depends on that contract; review each one.");
  }

  if (!modules) add("unverified", "Module list couldn't be read completely", "The module list is longer than this tool walks, or is malformed. Check the enabled modules manually.");
  else {
    facts.modules = modules;
    if (modules.length === 0) add("ok", "No modules enabled", "Nothing can move funds without the owners' signatures.");
    else add("high", `${modules.length} module(s) enabled`, "Each module can move funds WITHOUT owner signatures, and in Safe v1.4.1 and earlier, modules bypass transaction guards. Make sure each one is known, audited and still needed.");
  }

  const guard = addrOf(sGuard);
  if (vNum[1] >= 3) {
    if (isZero(guard)) add("info", "No transaction guard", "Nothing checks transactions at execution time: whatever enough owners sign will run. A guard (such as Gorget) can block disguised or out-of-policy transactions on-chain.");
    else {
      facts.guard = guard;
      const [gCode] = await rpc([{ method: "eth_getCode", params: [guard, block] }]);
      if (typeof gCode !== "string" || gCode === "0x") add("high", "Guard address has no code", `The guard is set to ${guard}, which holds no contract. Transactions may fail to execute.`);
      else add("warning", "A transaction guard is set", `Guard ${guard} checks every owner-signed transaction. Make sure it's a contract you know and trust: a faulty guard can block the Safe.`);
    }
  }

  const handler = addrOf(sFallback);
  if (vNum[1] !== 0) {
    if (isZero(handler)) add("info", "No fallback handler", "Fine for basic use, but some features (signing messages, receiving NFTs safely) need the official handler.");
    else {
      facts.fallbackHandler = handler;
      const known = handlers[handler.toLowerCase()];
      facts.fallbackHandlerName = known ? known.name : null;
      if (known) add("ok", `Official fallback handler (${known.name})`, "The fallback handler is an official Safe release.");
      else add("warning", "Unknown fallback handler", `The fallback handler ${handler} is not an official Safe release. It answers calls the Safe doesn't handle itself, including signature checks; review it.`);
    }
  }

  const order = ["critical", "high", "warning", "unverified", "info", "ok"];
  findings.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  return { ...base, isSafe: true, findings, facts };
}

// ---------- input parsing ----------
// Accepts "0x…", "eth:0x…", "base:0x…", or a pasted Safe{Wallet} URL containing "?safe=base:0x…".
function parseInput(raw) {
  const s = raw.trim();
  const m = s.match(/(?:\b(eth|mainnet|ethereum|base)\s*:\s*)?(0x[0-9a-fA-F]{40})(?![0-9a-fA-F])/i);
  if (!m) return null;
  const p = (m[1] || "").toLowerCase();
  const chain = p === "base" ? "base" : p ? "eth" : null;
  return { address: m[2], chain };
}

// ---------- rendering ----------
const LEVEL_LABEL = { critical: "Critical", high: "High", warning: "Warning", unverified: "Unverified", info: "Info", ok: "Passed" };
function verdictOf(r) {
  if (!r.isSafe) return { cls: "info", text: "Not a Safe" };
  const ls = r.findings.map((f) => f.level);
  if (ls.includes("critical")) return { cls: "critical", text: "Critical risk" };
  if (ls.includes("high")) return { cls: "high", text: "High risk" };
  if (ls.includes("warning") || ls.includes("unverified")) return { cls: "warning", text: "Review needed" };
  return { cls: "ok", text: "No issues found" };
}
function renderReport(r) {
  const v = verdictOf(r);
  const ex = r.chain.explorer;
  const f = r.facts;
  const factRows = [
    ["Safe version", f.singletonType || (f.singleton ? `Unknown implementation ${short(f.singleton)}` : "—")],
    ["Threshold", f.threshold != null && f.owners ? `${f.threshold} of ${f.owners.length}` : f.threshold != null ? String(f.threshold) : "—"],
    ["Modules", f.modules ? (f.modules.length ? f.modules.map(short).join(", ") : "None") : "—"],
    ["Guard", f.guard ? short(f.guard) : f.version ? "None" : "—"],
    ["Fallback handler", f.fallbackHandlerName || (f.fallbackHandler ? short(f.fallbackHandler) : "—")],
    ["Nonce", f.nonce || "—"],
    ["Balance", f.balance || "—"],
    ["Owners", f.owners ? f.owners.map((o) => `${short(o.address)} (${o.kind.split(" ")[0] === "key" ? "key" : o.kind})`).join(", ") : "—"],
  ];
  return `
  <article class="report glass">
    <div class="report-head">
      <div>
        <h3>${esc(r.chain.name)} · <span class="mono" style="font-size:16px">${esc(short(r.address))}</span></h3>
        <div class="report-meta">${esc(r.address)} · block <a href="${ex}/block/${esc(r.block)}" target="_blank" rel="noopener">${Number(r.block).toLocaleString("en-US")}</a> · <a href="${ex}/address/${esc(r.address)}" target="_blank" rel="noopener">explorer ↗</a></div>
      </div>
      <span class="verdict ${v.cls}">${v.text}</span>
    </div>
    <ul class="findings">
      ${r.findings.map((x) => `<li class="finding l-${x.level}"><span class="lvl lvl-${x.level}">${LEVEL_LABEL[x.level]}</span><div><h4>${esc(x.title)}</h4><p>${esc(x.detail)}</p></div></li>`).join("")}
    </ul>
    ${r.isSafe ? `<dl class="facts">${factRows.map(([k, val]) => `<div><dt>${k}</dt><dd>${esc(val)}</dd></div>`).join("")}</dl>` : ""}
    <div class="report-foot">
      <span>Read-only snapshot. Nothing was signed, connected or changed.</span>
      ${r.isSafe ? `<a class="btn btn-gold btn-sm" data-link="telegram" href="${C.telegramUrl || "#scanner"}"${C.telegramUrl ? ' target="_blank" rel="noopener"' : ""}>Get Telegram alerts for this Safe</a>` : ""}
    </div>
  </article>`;
}
const BYBIT_BRIEF = `
  <article class="demo-brief glass">
    <span class="tag">Replay · Bybit · 21 Feb 2025 · ~$1.5B drained</span>
    <h3>The signers saw a routine transfer. The Safe executed a takeover.</h3>
    <p>Bybit's cold-wallet signers approved what their compromised Safe{Wallet} screen showed as a normal transfer. The transaction they actually signed was a <code class="inline">delegatecall</code> that overwrote the Safe's storage slot 0 with attacker code — then the attacker swept the wallet. Below is a <strong style="color:var(--ivory)">live, read-only scan of that same Safe on Ethereum today</strong>.</p>
    <ol class="demo-steps">
      <li class="mid"><b>What signers saw</b>A plain transfer from a trusted interface.</li>
      <li class="bad"><b>What really ran</b>Delegatecall → unknown contract → slot 0 rewritten.</li>
      <li class="good"><b>With Gorget</b>R2 (unapproved delegatecall) + R3 (slot 0 changed) → blocked before execution.</li>
    </ol>
  </article>`;

// ---------- wiring ----------
const form = document.getElementById("scan-form");
const input = document.getElementById("scan-input");
const out = document.getElementById("scan-results");
const err = document.getElementById("scan-error");
const btn = document.getElementById("scan-btn");
let running = false;

async function run(raw, { demo = false } = {}) {
  if (running) return;
  err.textContent = "";
  const parsed = parseInput(raw);
  if (!parsed) { err.textContent = "Paste a Safe address: 0x followed by 40 hex characters (optionally prefixed eth: or base:)."; input.focus(); return; }
  running = true; btn.disabled = true;
  const chains = parsed.chain ? [parsed.chain] : ["eth", "base"];
  out.innerHTML = (demo ? BYBIT_BRIEF : "") + `<div class="scanning glass" style="--r:16px"><span class="spinner"></span>Reading storage on ${chains.map((c) => C.chains[c].name).join(" + ")} — read-only…</div>`;
  if (demo || window.innerWidth < 900) out.scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    const settled = await Promise.allSettled(chains.map((c) => checkSafe(C.chains[c], parsed.address)));
    const ok = settled.filter((s) => s.status === "fulfilled").map((s) => s.value);
    const failed = settled.map((s, i) => (s.status === "rejected" ? C.chains[chains[i]].name : null)).filter(Boolean);
    let show = ok.filter((r) => r.isSafe);
    if (!show.length) show = ok.slice(0, 1);
    let html = (demo ? BYBIT_BRIEF : "") + show.map(renderReport).join("");
    if (!parsed.chain && ok.length && !ok.some((r) => r.isSafe) && !failed.length)
      html += `<p class="muted" style="text-align:center;font-size:13px">Checked Ethereum and Base — no Safe found at this address on either chain.</p>`;
    if (failed.length) html += `<article class="report glass"><h3 style="font-size:17px">Couldn't verify on ${failed.join(" and ")}</h3><p class="muted" style="margin-top:8px;font-size:14px">The public RPC didn't answer cleanly, so we report nothing rather than a false "all clear". Try again in a moment.</p></article>`;
    out.innerHTML = html;
  } catch (e) {
    out.innerHTML = `<article class="report glass"><h3 style="font-size:17px">Scan couldn't complete</h3><p class="muted" style="margin-top:8px;font-size:14px">${esc(e.message || e)}. Nothing is reported as safe when it can't be verified.</p></article>`;
  } finally { running = false; btn.disabled = false; }
}

form.addEventListener("submit", (e) => { e.preventDefault(); run(input.value); });
document.addEventListener("click", (e) => {
  const d = e.target.closest("[data-demo=bybit]");
  if (!d) return;
  e.preventDefault();
  input.value = C.bybitSafe;
  document.getElementById("scanner").scrollIntoView({ behavior: "smooth" });
  run(C.bybitSafe, { demo: true });
});
// Deep link: /?safe=base:0x…  or  /#demo
const qs = new URLSearchParams(location.search).get("safe");
if (qs) { input.value = qs; run(qs); }
else if (location.hash === "#demo") { input.value = C.bybitSafe; run(C.bybitSafe, { demo: true }); }

// Gorget site configuration — the only file you should need to edit before deploying.
window.GORGET_CONFIG = {
  // Live tracker data comes only from this site's own server endpoint (api/tracker.js), which calls the Gorget PC's
  // feed with the secret token. The browser never calls the feed. See tracker_to_site.md.
  trackerApi: "/api/tracker",

  // Links
  githubUrl: "https://github.com/Abishek129/gorget-website",
  telegramUrl: "", // e.g. "https://t.me/YourGorgetBot" — leave empty to send people to the scanner instead
  securityEmail: "security@gorget.xyz",

  // Read-only public RPCs for the in-browser Safe scanner (must allow CORS). Checked 12 Dec 2026.
  chains: {
    eth: { id: 1, name: "Ethereum", native: "ETH", explorer: "https://etherscan.io", rpcs: ["https://ethereum-rpc.publicnode.com"] },
    base: { id: 8453, name: "Base", native: "ETH", explorer: "https://basescan.org", rpcs: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"] },
  },

  // The real Bybit cold-wallet Safe (hacked 21 Feb 2025). Its slot 0 still points to the attacker's implementation.
  bybitSafe: "eth:0x1Db92e2EeBC8E0c075a02BeA49a2935BcD2dFCF4",
};

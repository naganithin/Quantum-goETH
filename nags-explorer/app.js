const DEFAULT_NODES = [
  { id: "node-1", name: "Main Node 1", url: "http://127.0.0.1:8545" },
  { id: "node-2", name: "Node 2", url: "http://127.0.0.1:8546" },
  { id: "node-3", name: "Node 3", url: "http://127.0.0.1:8547" },
  { id: "node-4", name: "Node 4", url: "http://127.0.0.1:8548" }
];

function toNagsHex(h) {
  if (!h) return "—";
  if (h.startsWith("0x") || h.startsWith("0X")) return "nagsx" + h.slice(2);
  return h;
}

function fromNagsHex(s) {
  if (!s) return "";
  if (s.startsWith("nagsx") || s.startsWith("NAGSX")) return "0x" + s.slice(5);
  return s;
}

let nodes = loadNodes();
let activeNodeId = localStorage.getItem("nags_active_node") || nodes[0].id;
let nodeStates = {};
let lastView = "overview";

function loadNodes() {
  try {
    const raw = localStorage.getItem("nags_nodes");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return DEFAULT_NODES.slice();
}

function saveNodes() {
  localStorage.setItem("nags_nodes", JSON.stringify(nodes));
  localStorage.setItem("nags_active_node", activeNodeId);
}

async function rpc(url, method, params = [], timeoutMs = 2500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
      signal: ctrl.signal
    });
    const json = await res.json();
    if (json.error) throw new Error(json.error.message || "RPC error");
    return json.result;
  } finally {
    clearTimeout(timer);
  }
}

function shortHex(h, head = 8, tail = 6) {
  const disp = toNagsHex(h);
  if (!disp || disp === "—" || disp.length <= head + tail + 5) return disp || "—";
  return `${disp.slice(0, head + 5)}...${disp.slice(-tail)}`;
}

function formatNags(hexWei) {
  const wei = BigInt(hexWei || "0x0");
  const whole = wei / 1000000000000000000n;
  const frac = (wei % 1000000000000000000n).toString().padStart(18, "0").slice(0, 4);
  return `${whole}.${frac} NAGS`;
}

function formatAge(tsHex) {
  const ts = parseInt(tsHex || "0x0", 16);
  if (!ts) return "—";
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

function activeNode() {
  return nodes.find((n) => n.id === activeNodeId) || nodes[0];
}

async function pollCluster() {
  const checks = nodes.map(async (node) => {
    const t0 = performance.now();
    try {
      const [blockHex, chainHex, peersHex] = await Promise.all([
        rpc(node.url, "eth_blockNumber"),
        rpc(node.url, "eth_chainId"),
        rpc(node.url, "net_peerCount").catch(() => "0x0")
      ]);
      const latency = Math.round(performance.now() - t0);
      nodeStates[node.id] = {
        online: true,
        height: parseInt(blockHex, 16),
        chainId: parseInt(chainHex, 16),
        peers: parseInt(peersHex, 16),
        latency
      };
    } catch {
      nodeStates[node.id] = { online: false, height: 0, chainId: 0, peers: 0, latency: 0 };
    }
  });
  await Promise.all(checks);

  // Auto-failover if active node is offline and another node is online
  const cur = nodeStates[activeNodeId];
  if (!cur || !cur.online) {
    const fallback = nodes.find((n) => nodeStates[n.id]?.online);
    if (fallback) {
      activeNodeId = fallback.id;
      saveNodes();
    }
  }
  renderClusterUI();
}

function highestHeight() {
  let max = 0;
  for (const n of nodes) {
    const s = nodeStates[n.id];
    if (s?.online && s.height > max) max = s.height;
  }
  return max;
}

function renderClusterUI() {
  const maxH = highestHeight();
  const onlineList = nodes.filter((n) => nodeStates[n.id]?.online);

  // Sidebar nodes
  const sb = document.getElementById("sidebar-nodes");
  sb.innerHTML = "";
  for (const n of nodes) {
    const st = nodeStates[n.id] || { online: false };
    const lag = st.online ? maxH - st.height : 0;
    const dotClass = !st.online ? "offline" : lag > 1 ? "lag" : "online";
    const btn = document.createElement("button");
    btn.className = `node-pill ${n.id === activeNodeId ? "active" : ""}`;
    btn.innerHTML = `
      <span class="node-pill-left">
        <span class="dot ${dotClass}"></span>
        <span class="node-pill-name">${escapeHtml(n.name)}</span>
      </span>
      <span class="mono muted-tag">${st.online ? `#${st.height}` : "off"}</span>
    `;
    btn.onclick = () => selectNode(n.id);
    sb.appendChild(btn);
  }

  // Topbar sync pill
  const dot = document.getElementById("cluster-dot");
  const summary = document.getElementById("cluster-summary");
  if (onlineList.length === 0) {
    dot.className = "dot offline";
    summary.textContent = "0 nodes online";
  } else {
    dot.className = "dot online";
    summary.textContent = `${onlineList.length}/${nodes.length} online · #${maxH}`;
  }

  // Overview node rows
  const ov = document.getElementById("overview-node-rows");
  ov.innerHTML = "";
  for (const n of nodes) {
    const st = nodeStates[n.id] || { online: false };
    const lag = st.online ? maxH - st.height : 0;
    const dotClass = !st.online ? "offline" : lag > 1 ? "lag" : "online";
    const row = document.createElement("div");
    row.className = `compact-row ${n.id === activeNodeId ? "active" : ""}`;
    row.innerHTML = `
      <div class="node-pill-left">
        <span class="dot ${dotClass}"></span>
        <div>
          <div style="font-size:13px;color:var(--text-primary)">${escapeHtml(n.name)}</div>
          <div class="mono muted-tag">${escapeHtml(n.url)}</div>
        </div>
      </div>
      <div style="text-align:right">
        <div class="mono" style="font-size:13px">${st.online ? `#${st.height}` : "Offline"}</div>
        <div class="mono muted-tag">${st.online ? `${st.latency} ms · ${st.peers} peers` : "Unreachable"}</div>
      </div>
    `;
    row.onclick = () => selectNode(n.id);
    ov.appendChild(row);
  }

  // Cluster table in Nodes view
  const ct = document.getElementById("cluster-table-body");
  ct.innerHTML = "";
  for (const n of nodes) {
    const st = nodeStates[n.id] || { online: false };
    const lag = st.online ? maxH - st.height : 0;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(n.name)}</td>
      <td class="mono">${escapeHtml(n.url)}</td>
      <td><span class="${st.online ? "status-ok" : "status-err"}">${st.online ? "Online" : "Offline"}</span></td>
      <td class="num">${st.online ? st.height : "—"}</td>
      <td class="num">${st.online ? (lag === 0 ? "0" : `-${lag}`) : "—"}</td>
      <td class="num">${st.online ? `${st.latency} ms` : "—"}</td>
      <td class="num">${st.online ? st.peers : "—"}</td>
      <td class="num">
        <button class="link-btn" data-use="${n.id}">${n.id === activeNodeId ? "Active" : "Use"}</button>
        ${nodes.length > 1 ? ` · <button class="link-btn" style="color:var(--negative)" data-del="${n.id}">Remove</button>` : ""}
      </td>
    `;
    ct.appendChild(tr);
  }
  ct.querySelectorAll("[data-use]").forEach((b) => {
    b.onclick = () => selectNode(b.getAttribute("data-use"));
  });
  ct.querySelectorAll("[data-del]").forEach((b) => {
    b.onclick = () => {
      const id = b.getAttribute("data-del");
      nodes = nodes.filter((x) => x.id !== id);
      if (activeNodeId === id) activeNodeId = nodes[0].id;
      saveNodes();
      refreshAll();
    };
  });
}

async function selectNode(id) {
  activeNodeId = id;
  saveNodes();
  await refreshActiveData();
  renderClusterUI();
}

async function refreshActiveData() {
  const node = activeNode();
  const st = nodeStates[node.id];
  document.getElementById("active-node-label").textContent = `Active: ${node.name}`;

  const onlineCount = nodes.filter((n) => nodeStates[n.id]?.online).length;
  document.getElementById("stat-height").textContent = `#${highestHeight()}`;
  document.getElementById("stat-nodes").textContent = `${onlineCount} / ${nodes.length}`;

  if (!st || !st.online) {
    document.getElementById("stat-gasprice").textContent = "—";
    document.getElementById("stat-peers").textContent = "—";
    return;
  }

  document.getElementById("meta-chainid").textContent = st.chainId || 141719;
  document.getElementById("stat-peers").textContent = st.peers;

  try {
    const gpHex = await rpc(node.url, "eth_gasPrice");
    const gwei = (Number(BigInt(gpHex)) / 1e9).toFixed(2);
    document.getElementById("stat-gasprice").textContent = `${gwei} Gwei`;
  } catch {
    document.getElementById("stat-gasprice").textContent = "—";
  }

  // Fetch latest 16 blocks
  const count = Math.min(16, st.height + 1);
  const blockNums = [];
  for (let i = 0; i < count; i++) {
    blockNums.push("0x" + (st.height - i).toString(16));
  }
  const blocks = (
    await Promise.all(blockNums.map((num) => rpc(node.url, "eth_getBlockByNumber", [num, true]).catch(() => null)))
  ).filter(Boolean);

  renderBlocksTables(blocks);
  renderGasChart(blocks.slice().reverse());
  await renderPeers(node.url);
}

function renderBlocksTables(blocks) {
  const recentBody = document.getElementById("recent-blocks-body");
  const allBody = document.getElementById("all-blocks-body");
  const txBody = document.getElementById("recent-txs-body");
  recentBody.innerHTML = "";
  allBody.innerHTML = "";
  txBody.innerHTML = "";

  const txs = [];
  for (const b of blocks) {
    const height = parseInt(b.number, 16);
    const gasUsed = parseInt(b.gasUsed, 16).toLocaleString();
    const gasLimit = parseInt(b.gasLimit, 16).toLocaleString();
    const txCount = (b.transactions || []).length;

    const r1 = document.createElement("tr");
    r1.innerHTML = `
      <td><button class="link-btn mono" data-block="${height}">#${height}</button></td>
      <td>${formatAge(b.timestamp)}</td>
      <td class="mono">${txCount}</td>
      <td class="num">${gasUsed}</td>
    `;
    if (recentBody.children.length < 8) recentBody.appendChild(r1);

    const r2 = document.createElement("tr");
    r2.innerHTML = `
      <td><button class="link-btn mono" data-block="${height}">#${height}</button></td>
      <td class="mono">${shortHex(b.hash)}</td>
      <td>${formatAge(b.timestamp)}</td>
      <td class="mono">${txCount}</td>
      <td class="num">${gasUsed}</td>
      <td class="num">${gasLimit}</td>
    `;
    allBody.appendChild(r2);

    for (const tx of b.transactions || []) {
      if (txs.length < 8) txs.push(tx);
    }
  }

  if (txs.length === 0) {
    txBody.innerHTML = `<tr><td colspan="4" class="muted">No transactions in recent blocks</td></tr>`;
  } else {
    for (const tx of txs) {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><button class="link-btn mono" data-tx="${tx.hash}">${shortHex(tx.hash, 6, 4)}</button></td>
        <td><button class="link-btn mono" data-addr="${tx.from}">${shortHex(tx.from, 4, 4)}</button></td>
        <td>${tx.to ? `<button class="link-btn mono" data-addr="${tx.to}">${shortHex(tx.to, 4, 4)}</button>` : "Contract"}</td>
        <td class="num">${formatNags(tx.value)}</td>
      `;
      txBody.appendChild(tr);
    }
  }

  document.querySelectorAll("[data-block]").forEach((el) => {
    el.onclick = () => inspectBlock(Number(el.getAttribute("data-block")));
  });
  document.querySelectorAll("[data-tx]").forEach((el) => {
    el.onclick = () => inspectTx(el.getAttribute("data-tx"));
  });
  document.querySelectorAll("[data-addr]").forEach((el) => {
    el.onclick = () => inspectAddress(el.getAttribute("data-addr"));
  });
}

function renderGasChart(blocks) {
  const canvas = document.getElementById("gas-chart");
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 600;
  const h = 240;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const pad = { top: 16, right: 16, bottom: 28, left: 48 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const vals = blocks.map((b) => parseInt(b.gasUsed, 16));
  const maxVal = Math.max(100000, ...vals);

  // Muted grid
  ctx.strokeStyle = "rgba(237, 237, 237, 0.08)";
  ctx.lineWidth = 1;
  ctx.fillStyle = "#85858b";
  ctx.font = "11px ui-monospace, monospace";
  for (let i = 0; i <= 4; i++) {
    const y = pad.top + (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(w - pad.right, y);
    ctx.stroke();
    const label = Math.round((maxVal * (4 - i)) / 4 / 1000) + "k";
    ctx.fillText(label, 4, y + 4);
  }

  if (vals.length === 0) return;

  const step = vals.length > 1 ? plotW / (vals.length - 1) : plotW;
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  vals.forEach((v, idx) => {
    const x = pad.left + idx * step;
    const y = pad.top + plotH - (v / maxVal) * plotH;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // X labels
  ctx.fillStyle = "#85858b";
  blocks.forEach((b, idx) => {
    if (idx === 0 || idx === blocks.length - 1 || idx % 4 === 0) {
      const x = pad.left + idx * step;
      ctx.fillText(`#${parseInt(b.number, 16)}`, x - 12, h - 8);
    }
  });
}

async function renderPeers(url) {
  const body = document.getElementById("peers-table-body");
  const enodeEl = document.getElementById("self-enode");
  body.innerHTML = "";
  try {
    const [info, peers] = await Promise.all([
      rpc(url, "admin_nodeInfo"),
      rpc(url, "admin_peers")
    ]);
    enodeEl.textContent = info?.id ? `Self ID: ${shortHex("0x" + info.id)}` : "";
    if (!peers || peers.length === 0) {
      body.innerHTML = `<tr><td colspan="4" class="muted">No connected peers</td></tr>`;
      return;
    }
    for (const p of peers) {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="mono">${shortHex("0x" + p.id)}</td>
        <td class="mono">${escapeHtml(p.network?.remoteAddress || "—")}</td>
        <td>${escapeHtml(p.name || "—")}</td>
        <td class="mono">${escapeHtml((p.caps || []).join(", "))}</td>
      `;
      body.appendChild(tr);
    }
  } catch {
    enodeEl.textContent = "admin API not enabled on this node";
    body.innerHTML = `<tr><td colspan="4" class="muted">Enable --http.api admin,eth,net to inspect peers</td></tr>`;
  }
}

async function inspectBlock(numOrHash) {
  const url = activeNode().url;
  const param = typeof numOrHash === "number" ? "0x" + numOrHash.toString(16) : numOrHash;
  const method = typeof numOrHash === "number" ? "eth_getBlockByNumber" : "eth_getBlockByHash";
  const b = await rpc(url, method, [param, true]);
  if (!b) return showInspector("Block not found", "", `<div class="card">No block returned.</div>`);

  const height = parseInt(b.number, 16);
  const txLinks = (b.transactions || [])
    .map((tx) => `<div><button class="link-btn mono" data-itx="${tx.hash}">${toNagsHex(tx.hash)}</button></div>`)
    .join("") || `<span class="muted">None</span>`;

  showInspector(
    `Block #${height}`,
    toNagsHex(b.hash),
    `<div class="card kv-grid">
      <div class="kv-key">Hash</div><div class="kv-val mono">${toNagsHex(b.hash)}</div>
      <div class="kv-key">Parent hash</div><div class="kv-val mono">${toNagsHex(b.parentHash)}</div>
      <div class="kv-key">Timestamp</div><div class="kv-val mono">${new Date(parseInt(b.timestamp, 16) * 1000).toISOString()}</div>
      <div class="kv-key">Gas used / limit</div><div class="kv-val mono">${parseInt(b.gasUsed, 16).toLocaleString()} / ${parseInt(b.gasLimit, 16).toLocaleString()}</div>
      <div class="kv-key">Transactions (${(b.transactions || []).length})</div><div class="kv-val">${txLinks}</div>
    </div>`
  );
  document.querySelectorAll("[data-itx]").forEach((el) => {
    el.onclick = () => inspectTx(el.getAttribute("data-itx"));
  });
}

async function inspectTx(hash) {
  const url = activeNode().url;
  const [tx, rcpt] = await Promise.all([
    rpc(url, "eth_getTransactionByHash", [hash]),
    rpc(url, "eth_getTransactionReceipt", [hash]).catch(() => null)
  ]);
  if (!tx) return showInspector("Transaction not found", hash, `<div class="card">No transaction returned.</div>`);

  const pubBytes = tx.pqcPubKey ? (tx.pqcPubKey.length - 2) / 2 : 0;
  const sigBytes = tx.pqcSignature ? (tx.pqcSignature.length - 2) / 2 : 0;
  const statusHtml = rcpt
    ? `<span class="${rcpt.status === "0x1" ? "status-ok" : "status-err"}">${rcpt.status === "0x1" ? "Success" : "Failed"}</span>`
    : `<span class="muted">Pending</span>`;

  showInspector(
    `Tx (${tx.type})`,
    toNagsHex(tx.hash),
    `<div class="card kv-grid">
      <div class="kv-key">Status</div><div class="kv-val">${statusHtml}</div>
      <div class="kv-key">Block</div><div class="kv-val mono">${tx.blockNumber ? `#${parseInt(tx.blockNumber, 16)}` : "Pending"}</div>
      <div class="kv-key">From</div><div class="kv-val mono">${toNagsHex(tx.from)}</div>
      <div class="kv-key">To</div><div class="kv-val mono">${tx.to ? toNagsHex(tx.to) : "Contract creation"}</div>
      <div class="kv-key">Value</div><div class="kv-val mono">${formatNags(tx.value)}</div>
      <div class="kv-key">Nonce</div><div class="kv-val mono">${parseInt(tx.nonce, 16)}</div>
      <div class="kv-key">Gas used</div><div class="kv-val mono">${rcpt ? parseInt(rcpt.gasUsed, 16).toLocaleString() : "—"}</div>
      <div class="kv-key">Public key (${pubBytes} B)</div><div class="kv-val"><div class="proof-box">${toNagsHex(tx.pqcPubKey)}</div></div>
      <div class="kv-key">Signature (${sigBytes} B)</div><div class="kv-val"><div class="proof-box">${toNagsHex(tx.pqcSignature)}</div></div>
    </div>`
  );
}

async function inspectAddress(addr) {
  const rpcAddr = fromNagsHex(addr);
  const url = activeNode().url;
  const [bal, nonce, code] = await Promise.all([
    rpc(url, "eth_getBalance", [rpcAddr, "latest"]),
    rpc(url, "eth_getTransactionCount", [rpcAddr, "latest"]),
    rpc(url, "eth_getCode", [rpcAddr, "latest"])
  ]);
  const isContract = code && code !== "0x";
  showInspector(
    isContract ? "Contract" : "Account",
    toNagsHex(rpcAddr),
    `<div class="card kv-grid">
      <div class="kv-key">Address</div><div class="kv-val mono">${toNagsHex(rpcAddr)}</div>
      <div class="kv-key">Balance</div><div class="kv-val mono">${formatNags(bal)}</div>
      <div class="kv-key">Nonce</div><div class="kv-val mono">${parseInt(nonce, 16)}</div>
      <div class="kv-key">Type</div><div class="kv-val">${isContract ? "Smart contract" : "EOA"}</div>
    </div>`
  );
}

function showInspector(title, subtitle, html) {
  document.getElementById("inspector-title").textContent = title;
  document.getElementById("inspector-subtitle").textContent = subtitle;
  document.getElementById("inspector-body").innerHTML = html;
  switchView("inspector", false);
}

function switchView(name, remember = true) {
  if (remember && name !== "inspector") lastView = name;
  document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
  document.getElementById(`view-${name}`).classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.classList.toggle("active", b.getAttribute("data-view") === name);
  });
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function refreshAll() {
  await pollCluster();
  await refreshActiveData();
}

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.onclick = () => switchView(b.getAttribute("data-view"));
  });
  document.querySelectorAll("[data-nav]").forEach((b) => {
    b.onclick = () => switchView(b.getAttribute("data-nav"));
  });
  document.getElementById("inspector-back").onclick = () => switchView(lastView);
  document.getElementById("refresh-btn").onclick = refreshAll;

  document.getElementById("add-node-btn").onclick = () => {
    const name = document.getElementById("new-node-name").value.trim() || `Node ${nodes.length + 1}`;
    const url = document.getElementById("new-node-url").value.trim();
    if (!url) return;
    nodes.push({ id: `node-${Date.now()}`, name, url });
    saveNodes();
    document.getElementById("new-node-name").value = "";
    document.getElementById("new-node-url").value = "";
    refreshAll();
  };

  const handleSearch = async () => {
    const raw = document.getElementById("search-input").value.trim();
    if (!raw) return;
    if (/^\d+$/.test(raw)) return inspectBlock(Number(raw));
    const q = fromNagsHex(raw);
    if (/^0x[0-9a-fA-F]{40}$/.test(q)) return inspectAddress(q);
    if (/^0x[0-9a-fA-F]{64}$/.test(q)) return inspectTx(q);
  };
  document.getElementById("search-btn").onclick = handleSearch;
  document.getElementById("search-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleSearch();
  });

  refreshAll();
  setInterval(refreshAll, 5000);
});

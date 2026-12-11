let currentWallet = null;

function toNagsHex(h) {
  if (!h) return "";
  if (h.startsWith("0x") || h.startsWith("0X")) return "nagsx" + h.slice(2);
  return h;
}

function fromNagsHex(s) {
  if (!s) return "";
  if (s.startsWith("nagsx") || s.startsWith("NAGSX")) return "0x" + s.slice(5);
  return s;
}

function log(msg) {
  const el = document.getElementById("log-output");
  el.textContent = msg;
}

async function rpcCall(method, params) {
  const url = document.getElementById("rpc-url").value.trim();
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params })
  });
  const json = await res.json();
  if (json.error) {
    throw new Error(json.error.message || JSON.stringify(json.error));
  }
  return json.result;
}

function weiHexToNags(hexWei) {
  const wei = BigInt(hexWei || "0x0");
  const whole = wei / 1000000000000000000n;
  const frac = (wei % 1000000000000000000n).toString().padStart(18, "0").slice(0, 4);
  return `${whole}.${frac} NAGS`;
}

function nagsToWeiString(amountStr) {
  const parts = amountStr.trim().split(".");
  const whole = BigInt(parts[0] || "0") * 1000000000000000000n;
  const fracStr = (parts[1] || "").padEnd(18, "0").slice(0, 18);
  return (whole + BigInt(fracStr || "0")).toString();
}

async function initWasm() {
  const go = new Go();
  const resp = await fetch(chrome.runtime.getURL("nags-pqc.wasm"));
  const bytes = await resp.arrayBuffer();
  const result = await WebAssembly.instantiate(bytes, go.importObject);
  go.run(result.instance);
  document.getElementById("wasm-status").textContent = "ML-DSA-44 Ready";
}

function renderWallet() {
  const noWallet = document.getElementById("no-wallet");
  const hasWallet = document.getElementById("has-wallet");
  const sendCard = document.getElementById("send-card");

  if (!currentWallet) {
    noWallet.classList.remove("hidden");
    hasWallet.classList.add("hidden");
    sendCard.classList.add("hidden");
    return;
  }
  noWallet.classList.add("hidden");
  hasWallet.classList.remove("hidden");
  sendCard.classList.remove("hidden");
  document.getElementById("wallet-address").textContent = toNagsHex(currentWallet.address);
  refreshBalance();
}

async function refreshBalance() {
  if (!currentWallet) return;
  try {
    const balHex = await rpcCall("eth_getBalance", [currentWallet.address, "latest"]);
    document.getElementById("wallet-balance").textContent = weiHexToNags(balHex);
  } catch (err) {
    log("RPC offline or unreachable: " + err.message);
  }
}

async function saveSettings() {
  await chrome.storage.local.set({
    nagsRpcUrl: document.getElementById("rpc-url").value.trim(),
    nagsChainId: Number(document.getElementById("chain-id").value) || 141719
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  try {
    await initWasm();
  } catch (err) {
    document.getElementById("wasm-status").textContent = "WASM Error";
    log("Failed to load nags-pqc.wasm: " + err.message);
    return;
  }

  const stored = await chrome.storage.local.get(["nagsWallet", "nagsRpcUrl", "nagsChainId"]);
  if (stored.nagsRpcUrl) document.getElementById("rpc-url").value = stored.nagsRpcUrl;
  if (stored.nagsChainId) document.getElementById("chain-id").value = stored.nagsChainId;
  if (stored.nagsWallet) currentWallet = stored.nagsWallet;
  renderWallet();

  document.getElementById("rpc-url").addEventListener("change", saveSettings);
  document.getElementById("chain-id").addEventListener("change", saveSettings);

  document.getElementById("btn-create").addEventListener("click", async () => {
    const res = JSON.parse(globalThis.nagsWasm.generateKey());
    if (res.error) return log(res.error);
    currentWallet = res;
    await chrome.storage.local.set({ nagsWallet: currentWallet });
    log("Created ML-DSA-44 wallet: " + currentWallet.address);
    renderWallet();
  });

  document.getElementById("btn-import").addEventListener("click", async () => {
    const sk = document.getElementById("import-sk").value.trim();
    const res = JSON.parse(globalThis.nagsWasm.deriveFromPrivateKey(sk));
    if (res.error) return log("Import error: " + res.error);
    currentWallet = {
      address: res.address,
      publicKeyHex: res.publicKeyHex,
      privateKeyHex: sk.replace(/^0x/, "")
    };
    await chrome.storage.local.set({ nagsWallet: currentWallet });
    log("Imported ML-DSA-44 wallet: " + currentWallet.address);
    renderWallet();
  });

  document.getElementById("btn-copy").addEventListener("click", () => {
    if (currentWallet) {
      navigator.clipboard.writeText(currentWallet.address);
      log("Copied address to clipboard");
    }
  });

  document.getElementById("btn-refresh").addEventListener("click", refreshBalance);

  document.getElementById("btn-export").addEventListener("click", () => {
    if (!currentWallet) return;
    const blob = new Blob([JSON.stringify(currentWallet, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nags-wallet-${currentWallet.address.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("btn-reset").addEventListener("click", async () => {
    currentWallet = null;
    await chrome.storage.local.remove("nagsWallet");
    log("Cleared wallet from extension storage.");
    renderWallet();
  });

  document.getElementById("btn-send").addEventListener("click", async () => {
    if (!currentWallet) return;
    try {
      await saveSettings();
      const to = fromNagsHex(document.getElementById("tx-to").value.trim());
      const amount = document.getElementById("tx-value").value.trim() || "0";
      const gas = Number(document.getElementById("tx-gas").value) || 250000;
      const chainId = Number(document.getElementById("chain-id").value) || 141719;

      log("Fetching pending nonce...");
      const nonceHex = await rpcCall("eth_getTransactionCount", [currentWallet.address, "pending"]);
      const nonce = parseInt(nonceHex, 16);

      log("Signing PQCTx (0x05) with ML-DSA-44...");
      const signed = JSON.parse(globalThis.nagsWasm.signPQCTx(JSON.stringify({
        privateKeyHex: currentWallet.privateKeyHex,
        publicKeyHex: currentWallet.publicKeyHex,
        chainId,
        nonce,
        gasTipCap: "1000000000",
        gasFeeCap: "2000000000",
        gas,
        to,
        value: nagsToWeiString(amount)
      })));
      if (signed.error) throw new Error(signed.error);

      const txHash = await rpcCall("eth_sendRawTransaction", [signed.rawTxHex]);
      log(`Sent Tx (0x05)!\nTxHash: ${toNagsHex(txHash)}`);
      setTimeout(refreshBalance, 2000);
    } catch (err) {
      log("Send failed: " + err.message);
    }
  });
});

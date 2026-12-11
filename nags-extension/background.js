chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== "NAGS_RPC") return;
  (async () => {
    const stored = await chrome.storage.local.get(["nagsWallet", "nagsRpcUrl", "nagsChainId"]);
    const rpcUrl = stored.nagsRpcUrl || "http://127.0.0.1:8545";
    const chainId = stored.nagsChainId || 141719;

    if (msg.method === "eth_accounts" || msg.method === "eth_requestAccounts") {
      sendResponse({ result: stored.nagsWallet ? [stored.nagsWallet.address] : [] });
      return;
    }
    if (msg.method === "eth_chainId") {
      sendResponse({ result: "0x" + chainId.toString(16) });
      return;
    }
    try {
      const res = await fetch(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method: msg.method, params: msg.params || [] })
      });
      const data = await res.json();
      sendResponse(data);
    } catch (err) {
      sendResponse({ error: { message: err.message } });
    }
  })();
  return true;
});

(() => {
  let reqId = 1;
  const pending = new Map();

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.target !== "nags-inpage") return;
    const cb = pending.get(event.data.id);
    if (!cb) return;
    pending.delete(event.data.id);
    const res = event.data.response;
    if (res?.error) cb.reject(new Error(res.error.message || "NAGS RPC error"));
    else cb.resolve(res?.result);
  });

  window.nags = {
    isNags: true,
    isPostQuantum: true,
    algorithm: "ML-DSA-44",
    request: ({ method, params }) =>
      new Promise((resolve, reject) => {
        const id = reqId++;
        pending.set(id, { resolve, reject });
        window.postMessage({ target: "nags-content", id, method, params }, "*");
      })
  };
})();

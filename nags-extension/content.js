const script = document.createElement("script");
script.src = chrome.runtime.getURL("inpage.js");
script.onload = () => script.remove();
(document.head || document.documentElement).appendChild(script);

window.addEventListener("message", (event) => {
  if (event.source !== window || event.data?.target !== "nags-content") return;
  chrome.runtime.sendMessage(
    { type: "NAGS_RPC", method: event.data.method, params: event.data.params },
    (response) => {
      window.postMessage({ target: "nags-inpage", id: event.data.id, response }, "*");
    }
  );
});

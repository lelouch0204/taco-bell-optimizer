const EVENT = "__tb_menu_capture__";
const CRAWL_EVENT = "__tb_menu_crawl__";
const PROGRESS_EVENT = "__tb_menu_crawl_progress__";

function relay(message) {
  // Page-originated telemetry has no caller waiting for a response. A reload can
  // close its channel while the service worker is persisting data.
  chrome.runtime.sendMessage(message).catch(() => {});
}

window.addEventListener(EVENT, (event) => {
  const capture = event.detail;
  if (!capture || (typeof capture.body !== "string" && !capture.skippedReason)) return;
  relay({ type: "menu-response", capture });
});

window.addEventListener(PROGRESS_EVENT, (event) => {
  relay({ type: "crawl-progress", progress: event.detail });
});

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "request-page-context") {
    relay({ type: "page-context", url: location.href, title: document.title });
  }
  if (message.type === "crawl-configurations") {
    window.dispatchEvent(new CustomEvent(CRAWL_EVENT, { detail: { productCodes: message.productCodes } }));
  }
});

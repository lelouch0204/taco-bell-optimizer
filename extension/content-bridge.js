const EVENT = "__tb_menu_capture__";
const CRAWL_EVENT = "__tb_menu_crawl__";
const PROGRESS_EVENT = "__tb_menu_crawl_progress__";

window.addEventListener(EVENT, (event) => {
  const capture = event.detail;
  if (!capture || typeof capture.body !== "string") return;
  chrome.runtime.sendMessage({ type: "menu-response", capture });
});

window.addEventListener(PROGRESS_EVENT, (event) => {
  chrome.runtime.sendMessage({ type: "crawl-progress", progress: event.detail });
});

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "request-page-context") {
    chrome.runtime.sendMessage({ type: "page-context", url: location.href, title: document.title });
  }
  if (message.type === "crawl-configurations") {
    window.dispatchEvent(new CustomEvent(CRAWL_EVENT, { detail: { productCodes: message.productCodes } }));
  }
});

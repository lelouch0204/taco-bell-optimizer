const EVENT = "__tb_menu_capture__";
const CRAWL_EVENT = "__tb_menu_crawl__";
const PROGRESS_EVENT = "__tb_menu_crawl_progress__";
const CART_DISCOVERY_CONTROL_EVENT = "__tb_cart_discovery_control__";
const CART_DISCOVERY_EVENT = "__tb_cart_discovery_capture__";
const CART_READ_EVENT = "__tb_cart_read__";
const CART_SNAPSHOT_EVENT = "__tb_cart_snapshot__";
const CART_WRITE_EVENT = "__tb_cart_write__";
const CART_WRITE_RESULT_EVENT = "__tb_cart_write_result__";

function relay(message) {
  // Page-originated telemetry has no caller waiting for a response. A reload can
  // close its channel while the service worker is persisting data.
  chrome.runtime.sendMessage(message).catch(() => {});
}

window.addEventListener(EVENT, (event) => {
  const capture = event.detail;
  if (!capture || (typeof capture.body !== "string" && !capture.skippedReason))
    return;
  relay({ type: "menu-response", capture });
});

window.addEventListener(PROGRESS_EVENT, (event) => {
  relay({ type: "crawl-progress", progress: event.detail });
});

window.addEventListener(CART_DISCOVERY_EVENT, (event) => {
  relay({ type: "cart-discovery-capture", entry: event.detail });
});

window.addEventListener(CART_SNAPSHOT_EVENT, (event) => {
  relay({ type: "cart-snapshot", capture: event.detail });
});

window.addEventListener(CART_WRITE_RESULT_EVENT, (event) => {
  relay({ type: "cart-write-result", result: event.detail });
});

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "request-page-context") {
    relay({ type: "page-context", url: location.href, title: document.title });
  }
  if (message.type === "crawl-configurations") {
    window.dispatchEvent(
      new CustomEvent(CRAWL_EVENT, {
        detail: {
          crawlId: message.crawlId || null,
          productCodes: message.productCodes,
          storeId: message.storeId || null,
          abortPrevious: message.abortPrevious === true,
        },
      })
    );
  }
  if (message.type === "set-cart-discovery") {
    window.dispatchEvent(
      new CustomEvent(CART_DISCOVERY_CONTROL_EVENT, {
        detail: { enabled: message.enabled === true },
      })
    );
  }
  if (message.type === "read-cart") {
    window.dispatchEvent(
      new CustomEvent(CART_READ_EVENT, {
        detail: { requestId: message.requestId || null },
      })
    );
  }
  if (message.type === "write-cart") {
    window.dispatchEvent(
      new CustomEvent(CART_WRITE_EVENT, {
        detail: {
          requestId: message.requestId || null,
          records: message.records,
        },
      })
    );
  }
});

(() => {
  const EVENT = "__tb_menu_capture__";
  const CRAWL_EVENT = "__tb_menu_crawl__";
  const PROGRESS_EVENT = "__tb_menu_crawl_progress__";
  const MAX_BODY_BYTES = 1_500_000;
  const isMenuRequest = (url) => /menu|catalog|product|item|offer|category|custom|config|store|location/i.test(url);

  function publish(url, method, body) {
    if (!isMenuRequest(url) || !body || body.length > MAX_BODY_BYTES) return;
    window.dispatchEvent(new CustomEvent(EVENT, { detail: { url, method, body, capturedAt: new Date().toISOString() } }));
  }

  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    const request = args[0];
    const url = typeof request === "string" ? request : request?.url || response.url;
    if (response.headers.get("content-type")?.includes("application/json")) {
      response.clone().text().then((body) => publish(url, args[1]?.method || "GET", body)).catch(() => {});
    }
    return response;
  };

  const open = XMLHttpRequest.prototype.open;
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__tbCapture = { method, url: String(url) };
    return open.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    this.addEventListener("load", () => {
      const info = this.__tbCapture;
      if (info && this.getResponseHeader("content-type")?.includes("application/json")) publish(info.url, info.method, this.responseText);
    });
    return send.apply(this, args);
  };

  window.addEventListener(CRAWL_EVENT, async (event) => {
    const codes = [...new Set(event.detail?.productCodes || [])];
    const concurrency = 2;
    const requestTimeoutMs = 8_000;
    let completed = 0;
    const report = () => window.dispatchEvent(new CustomEvent(PROGRESS_EVENT, { detail: { completed, total: codes.length } }));
    report();
    async function worker() {
      while (codes.length) {
        const code = codes.shift();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
        try {
          await window.fetch(`/tacobellwebservices/v4/tacobell/products/${encodeURIComponent(code)}/0000`, { signal: controller.signal });
        } catch { /* A timed-out detail is skipped so the remaining catalog can continue. */ }
        finally { clearTimeout(timer); }
        completed += 1;
        report();
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, codes.length) }, worker));
  });
})();

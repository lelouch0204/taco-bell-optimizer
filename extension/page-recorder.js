(() => {
  const EVENT = "__tb_menu_capture__";
  const CRAWL_EVENT = "__tb_menu_crawl__";
  const PROGRESS_EVENT = "__tb_menu_crawl_progress__";
  const MAX_CATALOG_BODY_BYTES = 1_500_000;
  const MAX_PRODUCT_DETAIL_BODY_BYTES = 5_000_000;

  function captureKind(url) {
    let path;
    try { path = new URL(url, location.href).pathname; } catch { return null; }
    if (/\/tacobellwebservices\/v4\/tacobell\/products\/menu\/[^/]+\/?$/.test(path)) return "catalog";
    if (/\/tacobellwebservices\/v4\/tacobell\/products\/[^/]+\/[^/]+\/?$/.test(path)) return "product-detail";
    return null;
  }

  function publish(url, method, body) {
    const kind = captureKind(url);
    if (!kind || !body) return;
    const maxBytes = kind === "product-detail" ? MAX_PRODUCT_DETAIL_BODY_BYTES : MAX_CATALOG_BODY_BYTES;
    if (body.length > maxBytes) {
      window.dispatchEvent(new CustomEvent(EVENT, { detail: {
        url, method, kind, bytes: body.length,
        skippedReason: `Response exceeds the ${maxBytes}-byte ${kind} capture limit.`,
        capturedAt: new Date().toISOString()
      } }));
      return;
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: { url, method, kind, body, capturedAt: new Date().toISOString() } }));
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
    const total = codes.length;
    let completed = 0;
    const report = (detail = {}) => window.dispatchEvent(new CustomEvent(PROGRESS_EVENT, { detail: { completed, total, ...detail } }));
    report({ phase: "started" });
    async function worker() {
      while (codes.length) {
        const code = codes.shift();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
        report({ productCode: code, phase: "requesting" });
        let finalPhase;
        try {
          const response = await window.fetch(`/tacobellwebservices/v4/tacobell/products/${encodeURIComponent(code)}/0000`, { signal: controller.signal });
          const contentType = response.headers.get("content-type") || "";
          if (contentType.includes("application/json")) {
            // Do not mark this request as received until its body has been
            // handed to the capture bridge.  The fetch observer above also
            // sees this response, but it intentionally reads a clone in the
            // background; that made crawl progress race ahead of persistence.
            const body = await response.clone().text();
            publish(response.url || `/tacobellwebservices/v4/tacobell/products/${encodeURIComponent(code)}/0000`, "GET", body);
            finalPhase = "json-response-received";
          } else {
            finalPhase = "non-json-response";
          }
          report({ productCode: code, phase: finalPhase, responseStatus: response.status, contentType });
          finalPhase = null;
        } catch (error) {
          finalPhase = error?.name === "AbortError" ? "timed-out" : "request-failed";
        }
        finally { clearTimeout(timer); }
        completed += 1;
        if (finalPhase) report({ productCode: code, phase: finalPhase });
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, codes.length) }, worker));
    report({ phase: "requests-finished" });
  });
})();

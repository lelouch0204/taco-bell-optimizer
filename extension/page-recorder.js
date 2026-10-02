(() => {
  const EVENT = "__tb_menu_capture__";
  const CRAWL_EVENT = "__tb_menu_crawl__";
  const PROGRESS_EVENT = "__tb_menu_crawl_progress__";
  const CART_DISCOVERY_CONTROL_EVENT = "__tb_cart_discovery_control__";
  const CART_DISCOVERY_EVENT = "__tb_cart_discovery_capture__";
  const CART_READ_EVENT = "__tb_cart_read__";
  const CART_SNAPSHOT_EVENT = "__tb_cart_snapshot__";
  const MAX_CATALOG_BODY_BYTES = 1_500_000;
  const MAX_PRODUCT_DETAIL_BODY_BYTES = 5_000_000;
  const MAX_CART_DISCOVERY_BODY_BYTES = 250_000;
  let cartDiscoveryEnabled = false;

  const SENSITIVE_KEY =
    /(?:auth|token|cookie|session|email|phone|address|payment|card|account|loyalty|password|firstName|lastName|fullName|deviceId|device_id|userAgent|user_agent|insert_id|ip|userId|customer)/i;
  const EXCLUDED_CART_PATH =
    /(?:checkout|payment|account|profile|login|auth|loyalty)/i;
  const ANALYTICS_STORAGE_KEY = /^(?:AMP_|_pin|_epik|_derived_epik|fs_|_scid)/i;

  function selectedStoreId() {
    try {
      const fromUrl = new URL(location.href).searchParams.get("store");
      if (fromUrl && /^\d+$/.test(fromUrl)) return fromUrl;
      const cookie = document.cookie
        .split(";")
        .map((entry) => entry.trim())
        .find((entry) => entry.startsWith("store_id="));
      const fromCookie =
        cookie && decodeURIComponent(cookie.slice("store_id=".length));
      return fromCookie && /^\d+$/.test(fromCookie) ? fromCookie : null;
    } catch {
      return null;
    }
  }

  function safeDiscoveryValue(value) {
    if (Array.isArray(value)) return value.map(safeDiscoveryValue);
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [
          key,
          SENSITIVE_KEY.test(key) ? "[redacted]" : safeDiscoveryValue(entry),
        ])
      );
    return value;
  }

  function parseAndRedact(body) {
    if (typeof body !== "string" || !body) return null;
    if (body.length > MAX_CART_DISCOVERY_BODY_BYTES)
      return { skippedReason: "Body exceeds the cart-discovery size limit." };
    try {
      return safeDiscoveryValue(JSON.parse(body));
    } catch {
      return { nonJsonBodyBytes: body.length };
    }
  }

  function publishCartDiscovery(
    url,
    method,
    requestBody,
    responseBody,
    status
  ) {
    if (!cartDiscoveryEnabled) return;
    let parsed;
    try {
      parsed = new URL(url, location.href);
    } catch {
      return;
    }
    if (
      parsed.origin !== location.origin ||
      EXCLUDED_CART_PATH.test(parsed.pathname)
    )
      return;
    const request = parseAndRedact(
      typeof requestBody === "string" ? requestBody : ""
    );
    // Akamai sensor posts are neither cart state nor useful diagnostics.
    if (request && typeof request === "object" && "sensor_data" in request)
      return;
    window.dispatchEvent(
      new CustomEvent(CART_DISCOVERY_EVENT, {
        detail: {
          kind: "network",
          url: parsed.pathname,
          method: method || "GET",
          status,
          request,
          response: parseAndRedact(responseBody),
          capturedAt: new Date().toISOString(),
        },
      })
    );
  }

  function publishStorageDiscovery(storageArea, operation, key, value) {
    if (
      !cartDiscoveryEnabled ||
      typeof key !== "string" ||
      SENSITIVE_KEY.test(key) ||
      ANALYTICS_STORAGE_KEY.test(key)
    )
      return;
    window.dispatchEvent(
      new CustomEvent(CART_DISCOVERY_EVENT, {
        detail: {
          kind: "storage",
          storageArea,
          operation,
          key,
          value: parseAndRedact(typeof value === "string" ? value : ""),
          capturedAt: new Date().toISOString(),
        },
      })
    );
  }

  function captureKind(url) {
    let path;
    try {
      path = new URL(url, location.href).pathname;
    } catch {
      return null;
    }
    if (
      /\/tacobellwebservices\/v4\/tacobell\/products\/menu\/[^/]+\/?$/.test(
        path
      )
    )
      return "catalog";
    if (
      /\/tacobellwebservices\/v4\/tacobell\/products\/[^/]+\/[^/]+\/?$/.test(
        path
      )
    )
      return "product-detail";
    return null;
  }

  function publish(url, method, body) {
    const kind = captureKind(url);
    if (!kind || !body) return;
    const maxBytes =
      kind === "product-detail"
        ? MAX_PRODUCT_DETAIL_BODY_BYTES
        : MAX_CATALOG_BODY_BYTES;
    if (body.length > maxBytes) {
      window.dispatchEvent(
        new CustomEvent(EVENT, {
          detail: {
            url,
            method,
            kind,
            bytes: body.length,
            skippedReason: `Response exceeds the ${maxBytes}-byte ${kind} capture limit.`,
            capturedAt: new Date().toISOString(),
          },
        })
      );
      return;
    }
    window.dispatchEvent(
      new CustomEvent(EVENT, {
        detail: {
          url,
          method,
          kind,
          body,
          storeId: selectedStoreId(),
          capturedAt: new Date().toISOString(),
        },
      })
    );
  }

  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    const request = args[0];
    const url =
      typeof request === "string" ? request : request?.url || response.url;
    if (response.headers.get("content-type")?.includes("application/json")) {
      response
        .clone()
        .text()
        .then((body) => {
          const method = args[1]?.method || request?.method || "GET";
          publish(url, method, body);
          publishCartDiscovery(
            url,
            method,
            args[1]?.body,
            body,
            response.status
          );
        })
        .catch(() => {});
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
      if (
        info &&
        this.getResponseHeader("content-type")?.includes("application/json")
      ) {
        publish(info.url, info.method, this.responseText);
        publishCartDiscovery(
          info.url,
          info.method,
          args[0],
          this.responseText,
          this.status
        );
      }
    });
    return send.apply(this, args);
  };

  const storageSetItem = Storage.prototype.setItem;
  const storageRemoveItem = Storage.prototype.removeItem;
  Storage.prototype.setItem = function (key, value) {
    const storageArea =
      this === window.localStorage
        ? "local"
        : this === window.sessionStorage
          ? "session"
          : "other";
    const result = storageSetItem.call(this, key, value);
    publishStorageDiscovery(storageArea, "set", key, value);
    return result;
  };
  Storage.prototype.removeItem = function (key) {
    const storageArea =
      this === window.localStorage
        ? "local"
        : this === window.sessionStorage
          ? "session"
          : "other";
    const result = storageRemoveItem.call(this, key);
    publishStorageDiscovery(storageArea, "remove", key, null);
    return result;
  };

  async function indexedDatabaseInventory() {
    if (typeof indexedDB.databases !== "function")
      return { supported: false, databases: [] };
    const databases = await indexedDB.databases();
    const results = [];
    for (const entry of databases.slice(0, 20)) {
      if (!entry.name) continue;
      const stores = await new Promise((resolve) => {
        const request = indexedDB.open(entry.name);
        request.onsuccess = () => {
          const database = request.result;
          const result = [...database.objectStoreNames];
          database.close();
          resolve(result);
        };
        request.onerror = () => resolve(["[unavailable]"]);
      });
      results.push({
        name: entry.name,
        version: entry.version ?? null,
        stores,
      });
    }
    return { supported: true, databases: results };
  }

  async function cartStoreSnapshot() {
    if (typeof indexedDB.databases === "function") {
      const databases = await indexedDB.databases();
      if (!databases.some((database) => database.name === "cart")) {
        return { available: false, reason: "Cart database is absent." };
      }
    }
    return new Promise((resolve) => {
      const request = indexedDB.open("cart");
      request.onerror = () =>
        resolve({
          available: false,
          reason: "Could not open the cart database.",
        });
      request.onsuccess = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("cart")) {
          database.close();
          resolve({ available: false, reason: "Cart object store is absent." });
          return;
        }
        const read = database
          .transaction("cart", "readonly")
          .objectStore("cart")
          .getAll();
        read.onerror = () => {
          database.close();
          resolve({
            available: false,
            reason: "Could not read the cart object store.",
          });
        };
        read.onsuccess = () => {
          database.close();
          const records = safeDiscoveryValue(read.result);
          const bytes = JSON.stringify(records).length;
          resolve(
            bytes > MAX_CART_DISCOVERY_BODY_BYTES
              ? {
                  available: true,
                  recordCount: records.length,
                  skippedReason:
                    "Cart data exceeds the cart-discovery size limit.",
                }
              : { available: true, recordCount: records.length, records }
          );
        };
      };
    });
  }

  async function publishCartSnapshot() {
    const cartStore = await cartStoreSnapshot();
    window.dispatchEvent(
      new CustomEvent(CART_SNAPSHOT_EVENT, {
        detail: {
          source: "indexeddb:cart/cart",
          capturedAt: new Date().toISOString(),
          storeId: selectedStoreId(),
          records: cartStore.records || [],
          error: cartStore.available
            ? null
            : cartStore.reason || "Cart data is unavailable.",
        },
      })
    );
  }

  async function persistenceInventory(label) {
    if (!cartDiscoveryEnabled) return;
    const cookieNames = document.cookie
      .split(";")
      .map((cookie) => cookie.trim().split("=", 1)[0])
      .filter(Boolean);
    const cacheNames = typeof caches === "undefined" ? [] : await caches.keys();
    const cacheEntries = [];
    for (const name of cacheNames.slice(0, 20)) {
      const cache = await caches.open(name);
      const requests = await cache.keys();
      cacheEntries.push({
        name,
        requestPaths: requests.slice(0, 20).map((request) => {
          try {
            return new URL(request.url).pathname;
          } catch {
            return "[unavailable]";
          }
        }),
      });
    }
    let serviceWorker = {
      controlled: Boolean(navigator.serviceWorker?.controller),
      registrations: [],
    };
    if (navigator.serviceWorker?.getRegistrations) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      serviceWorker = {
        controlled: Boolean(navigator.serviceWorker.controller),
        registrations: registrations.map((registration) => ({
          scope: new URL(registration.scope).pathname,
        })),
      };
    }
    window.dispatchEvent(
      new CustomEvent(CART_DISCOVERY_EVENT, {
        detail: {
          kind: "persistence-inventory",
          label,
          cookieNames,
          indexedDb: await indexedDatabaseInventory(),
          cartStore: await cartStoreSnapshot(),
          caches: cacheEntries,
          serviceWorker,
          capturedAt: new Date().toISOString(),
        },
      })
    );
  }

  window.addEventListener(CART_DISCOVERY_CONTROL_EVENT, async (event) => {
    if (event.detail?.enabled === true) {
      cartDiscoveryEnabled = true;
      await persistenceInventory("started");
    } else {
      await persistenceInventory("stopped");
      cartDiscoveryEnabled = false;
    }
  });

  window.addEventListener(CART_READ_EVENT, () => {
    publishCartSnapshot().catch((error) => {
      window.dispatchEvent(
        new CustomEvent(CART_SNAPSHOT_EVENT, {
          detail: {
            source: "indexeddb:cart/cart",
            capturedAt: new Date().toISOString(),
            storeId: selectedStoreId(),
            records: [],
            error:
              error instanceof Error
                ? error.message
                : "Could not read the cart.",
          },
        })
      );
    });
  });

  window.addEventListener(CRAWL_EVENT, async (event) => {
    const codes = [...new Set(event.detail?.productCodes || [])];
    const concurrency = 2;
    const requestTimeoutMs = 8_000;
    const total = codes.length;
    let completed = 0;
    const report = (detail = {}) =>
      window.dispatchEvent(
        new CustomEvent(PROGRESS_EVENT, {
          detail: { completed, total, ...detail },
        })
      );
    report({ phase: "started" });
    async function worker() {
      while (codes.length) {
        const code = codes.shift();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
        report({ productCode: code, phase: "requesting" });
        let finalPhase;
        try {
          const response = await window.fetch(
            `/tacobellwebservices/v4/tacobell/products/${encodeURIComponent(code)}/0000`,
            { signal: controller.signal }
          );
          const contentType = response.headers.get("content-type") || "";
          if (contentType.includes("application/json")) {
            // Do not mark this request as received until its body has been
            // handed to the capture bridge.  The fetch observer above also
            // sees this response, but it intentionally reads a clone in the
            // background; that made crawl progress race ahead of persistence.
            const body = await response.clone().text();
            publish(
              response.url ||
                `/tacobellwebservices/v4/tacobell/products/${encodeURIComponent(code)}/0000`,
              "GET",
              body
            );
            finalPhase = "json-response-received";
          } else {
            finalPhase = "non-json-response";
          }
          report({
            productCode: code,
            phase: finalPhase,
            responseStatus: response.status,
            contentType,
          });
          finalPhase = null;
        } catch (error) {
          finalPhase =
            error?.name === "AbortError" ? "timed-out" : "request-failed";
        } finally {
          clearTimeout(timer);
        }
        completed += 1;
        if (finalPhase) report({ productCode: code, phase: finalPhase });
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(concurrency, codes.length) }, worker)
    );
    report({ phase: "requests-finished" });
  });
})();

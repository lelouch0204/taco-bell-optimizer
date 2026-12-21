(() => {
  const EVENT = "__tb_menu_capture__";
  const CRAWL_EVENT = "__tb_menu_crawl__";
  const PROGRESS_EVENT = "__tb_menu_crawl_progress__";
  const CART_DISCOVERY_CONTROL_EVENT = "__tb_cart_discovery_control__";
  const CART_DISCOVERY_EVENT = "__tb_cart_discovery_capture__";
  const CART_READ_EVENT = "__tb_cart_read__";
  const CART_SNAPSHOT_EVENT = "__tb_cart_snapshot__";
  const CART_WRITE_EVENT = "__tb_cart_write__";
  const CART_WRITE_RESULT_EVENT = "__tb_cart_write_result__";
  const MAX_CATALOG_BODY_BYTES = 1_500_000;
  const MAX_PRODUCT_DETAIL_BODY_BYTES = 5_000_000;
  const MAX_PRODUCT_DETAIL_PARSE_BYTES = 15_000_000;
  const MAX_CART_DISCOVERY_BODY_BYTES = 250_000;
  let cartDiscoveryEnabled = false;
  let activeCrawl = null;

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

  function compactProductDetailPayload(product) {
    if (!product || typeof product !== "object") return product;
    const compact = { code: product.code, name: product.name };
    if (
      product.customizationOptions &&
      typeof product.customizationOptions === "object" &&
      !Array.isArray(product.customizationOptions)
    ) {
      compact.customizationOptions = Object.fromEntries(
        Object.entries(product.customizationOptions).map(
          ([groupName, options]) => [
            groupName,
            Array.isArray(options)
              ? options
                  .filter((o) => o && typeof o === "object")
                  .map((o) => ({
                    code: o.code,
                    name: o.name,
                    ...(Array.isArray(o.variantOptions)
                      ? {
                          variantOptions: o.variantOptions
                            .filter((v) => v && typeof v === "object")
                            .map((v) => ({
                              code: v.code,
                              name: v.name,
                              modifierType: v.modifierType,
                              ...(v.priceData && typeof v.priceData === "object"
                                ? { priceData: { value: v.priceData.value } }
                                : {}),
                              availableInStore: v.availableInStore,
                            })),
                        }
                      : {}),
                  }))
              : options,
          ]
        )
      );
    }
    if (Array.isArray(product.productGroups)) {
      compact.productGroups = product.productGroups.map((g) =>
        g && typeof g === "object"
          ? {
              groupID: g.groupID,
              title: g.title,
              minimumQuantity: g.minimumQuantity,
              maximumQuantity: g.maximumQuantity,
              ...(g.defaultBaseProduct &&
              typeof g.defaultBaseProduct === "object"
                ? {
                    defaultBaseProduct: {
                      code: g.defaultBaseProduct.code,
                      name: g.defaultBaseProduct.name,
                    },
                  }
                : {}),
              ...(g.defaultVariantProduct &&
              typeof g.defaultVariantProduct === "object"
                ? {
                    defaultVariantProduct: {
                      code: g.defaultVariantProduct.code,
                      name: g.defaultVariantProduct.name,
                    },
                  }
                : {}),
              swapList: Array.isArray(g.swapList)
                ? g.swapList
                    .filter((i) => i && typeof i === "object")
                    .map((i) => ({
                      code: i.code,
                      name: i.name,
                      isFountain: i.isFountain,
                      ...(i.price && typeof i.price === "object"
                        ? { price: { value: i.price.value } }
                        : {}),
                      isAvailableInStore: i.isAvailableInStore,
                      purchasable: i.purchasable,
                      isDisplayedOnStore: i.isDisplayedOnStore,
                      ...(Array.isArray(i.variantOptions)
                        ? {
                            variantOptions: i.variantOptions
                              .filter((v) => v && typeof v === "object")
                              .map((v) => ({
                                code: v.code,
                                name: v.name,
                                drinkSize: v.drinkSize,
                                groupDefaultItem: v.groupDefaultItem,
                                ...(v.priceData &&
                                typeof v.priceData === "object"
                                  ? { priceData: { value: v.priceData.value } }
                                  : {}),
                                availableInStore: v.availableInStore,
                                purchasable: v.purchasable,
                              })),
                          }
                        : {}),
                    }))
                : g.swapList,
            }
          : g
      );
    }
    return compact;
  }

  function publish(url, method, body) {
    let canonicalUrl;
    try {
      canonicalUrl = new URL(url, location.href).href;
    } catch {
      return;
    }
    const kind = captureKind(canonicalUrl);
    if (!kind || !body) return;
    if (kind === "catalog") {
      if (body.length > MAX_CATALOG_BODY_BYTES) {
        window.dispatchEvent(
          new CustomEvent(EVENT, {
            detail: {
              url: canonicalUrl,
              method,
              kind,
              bytes: body.length,
              skippedReason: `Response exceeds the ${MAX_CATALOG_BODY_BYTES}-byte ${kind} capture limit.`,
              capturedAt: new Date().toISOString(),
            },
          })
        );
        return;
      }
      window.dispatchEvent(
        new CustomEvent(EVENT, {
          detail: {
            url: canonicalUrl,
            method,
            kind,
            body,
            rawBytes: body.length,
            storeId: selectedStoreId(),
            capturedAt: new Date().toISOString(),
          },
        })
      );
      return;
    }
    if (body.length > MAX_PRODUCT_DETAIL_PARSE_BYTES) {
      window.dispatchEvent(
        new CustomEvent(EVENT, {
          detail: {
            url: canonicalUrl,
            method,
            kind,
            bytes: body.length,
            skippedReason: `Response exceeds the ${MAX_PRODUCT_DETAIL_PARSE_BYTES}-byte product-detail parse limit.`,
            capturedAt: new Date().toISOString(),
          },
        })
      );
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      return;
    }
    const bridgedBody = JSON.stringify(compactProductDetailPayload(parsed));
    if (bridgedBody.length > MAX_PRODUCT_DETAIL_BODY_BYTES) {
      window.dispatchEvent(
        new CustomEvent(EVENT, {
          detail: {
            url: canonicalUrl,
            method,
            kind,
            bytes: body.length,
            skippedReason: `Response exceeds the ${MAX_PRODUCT_DETAIL_BODY_BYTES}-byte ${kind} capture limit.`,
            capturedAt: new Date().toISOString(),
          },
        })
      );
      return;
    }
    window.dispatchEvent(
      new CustomEvent(EVENT, {
        detail: {
          url: canonicalUrl,
          method,
          kind,
          body: bridgedBody,
          rawBytes: body.length,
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

  async function publishCartSnapshot(requestId = null) {
    const cartStore = await cartStoreSnapshot();
    window.dispatchEvent(
      new CustomEvent(CART_SNAPSHOT_EVENT, {
        detail: {
          requestId,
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

  window.addEventListener(CART_READ_EVENT, (event) => {
    const requestId = event.detail?.requestId || null;
    publishCartSnapshot(requestId).catch((error) => {
      window.dispatchEvent(
        new CustomEvent(CART_SNAPSHOT_EVENT, {
          detail: {
            requestId,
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

  async function replaceCartRecords(records) {
    if (EXCLUDED_CART_PATH.test(location.pathname)) {
      return {
        ok: false,
        error: "Leave checkout/account pages before updating the cart.",
      };
    }
    if (!Array.isArray(records)) {
      return { ok: false, error: "Cart replacement records must be an array." };
    }
    if (typeof indexedDB.databases === "function") {
      const databases = await indexedDB.databases();
      if (!databases.some((database) => database.name === "cart")) {
        return {
          ok: false,
          error:
            "Add at least one item on Taco Bell first so the cart database exists.",
        };
      }
    }
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("cart");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(req.error || new Error("Could not open the cart database."));
    });
    try {
      if (!db.objectStoreNames.contains("cart")) {
        return { ok: false, error: "Cart object store is absent." };
      }
      const previousRecords = await new Promise((resolve, reject) => {
        const read = db
          .transaction("cart", "readonly")
          .objectStore("cart")
          .getAll();
        read.onsuccess = () => resolve(safeDiscoveryValue(read.result));
        read.onerror = () =>
          reject(read.error || new Error("Could not read the existing cart."));
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction("cart", "readwrite");
        const store = tx.objectStore("cart");
        store.clear();
        for (const record of records) store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error || new Error("Could not update the cart database."));
        tx.onabort = () =>
          reject(tx.error || new Error("Cart update transaction aborted."));
      });
      return {
        ok: true,
        previousRecords,
        storeId: selectedStoreId(),
        writtenCount: records.length,
      };
    } finally {
      db.close();
    }
  }

  window.addEventListener(CART_WRITE_EVENT, (event) => {
    const requestId = event.detail?.requestId || null;
    replaceCartRecords(event.detail?.records)
      .then((result) => {
        window.dispatchEvent(
          new CustomEvent(CART_WRITE_RESULT_EVENT, {
            detail: { requestId, ...result },
          })
        );
      })
      .catch((error) => {
        window.dispatchEvent(
          new CustomEvent(CART_WRITE_RESULT_EVENT, {
            detail: {
              requestId,
              ok: false,
              error:
                error instanceof Error
                  ? error.message
                  : "Could not update the cart.",
            },
          })
        );
      });
  });

  window.addEventListener(CRAWL_EVENT, async (event) => {
    const crawlId = event.detail?.crawlId || null;
    const abortPrevious = event.detail?.abortPrevious === true;
    const codes = [...new Set(event.detail?.productCodes || [])];
    const storeId = event.detail?.storeId || selectedStoreId() || "0000";
    if (abortPrevious && activeCrawl) {
      activeCrawl.aborted = true;
      for (const controller of activeCrawl.controllers) controller.abort();
    }
    const crawlState = { aborted: false, controllers: new Set() };
    activeCrawl = crawlState;
    const concurrency = 2;
    const requestTimeoutMs = 8_000;
    const total = codes.length;
    let completed = 0;
    const report = (detail = {}) =>
      window.dispatchEvent(
        new CustomEvent(PROGRESS_EVENT, {
          detail: { crawlId, storeId, completed, total, ...detail },
        })
      );
    report({ phase: "started" });
    async function worker() {
      while (codes.length && !crawlState.aborted) {
        const code = codes.shift();
        const controller = new AbortController();
        crawlState.controllers.add(controller);
        const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
        report({ productCode: code, phase: "requesting" });
        let finalPhase;
        const requestUrl = `/tacobellwebservices/v4/tacobell/products/${encodeURIComponent(code)}/${encodeURIComponent(storeId)}`;
        try {
          const response = await originalFetch(requestUrl, {
            signal: controller.signal,
          });
          const contentType = response.headers.get("content-type") || "";
          if (contentType.includes("application/json")) {
            const body = await response.text();
            publish(response.url || requestUrl, "GET", body);
            finalPhase = "json-response-received";
          } else {
            finalPhase = "non-json-response";
          }
          if (!crawlState.aborted) {
            report({
              productCode: code,
              phase: finalPhase,
              responseStatus: response.status,
              contentType,
            });
          }
          finalPhase = null;
        } catch (error) {
          if (crawlState.aborted) {
            finalPhase = null;
          } else {
            finalPhase =
              error?.name === "AbortError" ? "timed-out" : "request-failed";
          }
        } finally {
          clearTimeout(timer);
          crawlState.controllers.delete(controller);
        }
        if (crawlState.aborted) return;
        completed += 1;
        if (finalPhase) report({ productCode: code, phase: finalPhase });
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(concurrency, codes.length) }, worker)
    );
    if (!crawlState.aborted) {
      report({ phase: "requests-finished" });
    }
    if (activeCrawl === crawlState) activeCrawl = null;
  });
})();

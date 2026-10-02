const $ = (id) => document.getElementById(id);

async function getCapture() {
  return chrome.runtime.sendMessage({ type: "get-capture" });
}
function readableBytes(bytes) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}
async function refresh() {
  const {
    capture,
    menuSnapshot,
    configurationCoverage,
    cartDiscovery,
    cartSnapshot,
  } = await getCapture();
  const bytes = capture.responses.reduce(
    (total, response) => total + response.bytes,
    0
  );
  $("count").textContent = menuSnapshot
    ? `${menuSnapshot.completeness.uniqueProductCount} products in ${menuSnapshot.completeness.categoryCount} categories`
    : capture.responses.length;
  $("bytes").textContent = readableBytes(bytes);
  const config = menuSnapshot?.completeness.configuration;
  const comboRules = menuSnapshot?.comboRuleCoverage;
  const crawl = configurationCoverage?.crawlStatus;
  $("crawl-summary").textContent = configurationCoverage
    ? `Configurations: ${configurationCoverage.captured}/${configurationCoverage.total}; ${configurationCoverage.missing.length} missing${crawl ? `; crawl ${crawl.state}` : ""}`
    : "Configuration capture status";
  $("crawl-items").replaceChildren(
    ...(configurationCoverage?.missing || []).map((product) => {
      const item = document.createElement("li");
      const result = crawl?.items?.[product.code];
      const state = result?.state || "not-requested";
      const response =
        result?.responseStatus == null
          ? ""
          : ` (HTTP ${result.responseStatus}${result.contentType ? `, ${result.contentType}` : ""})`;
      item.textContent = `${product.code} — ${product.name}: ${state}${response}`;
      return item;
    })
  );
  $("cart-discovery-summary").textContent = cartDiscovery?.enabled
    ? `Cart discovery is recording (${cartDiscovery.entries.length} requests)`
    : `Cart discovery is off (${cartDiscovery?.entries?.length || 0} requests saved)`;
  $("cart-summary").textContent = !cartSnapshot
    ? "No cart inspected"
    : cartSnapshot.status === "unavailable" ||
        cartSnapshot.status === "menu-unavailable"
      ? `Cart unavailable: ${cartSnapshot.error}`
      : cartSnapshot.status === "store-unselected" ||
          cartSnapshot.status === "store-mismatch"
        ? `Cart inspected; optimization blocked: ${cartSnapshot.optimizationBlockedReason}`
        : `Cart ${cartSnapshot.status}: ${cartSnapshot.lineCount} lines${cartSnapshot.unknownProductCodes.length ? `; ${cartSnapshot.unknownProductCodes.length} unknown products` : ""}${cartSnapshot.unresolvedSelectionCount ? `; ${cartSnapshot.unresolvedSelectionCount} unresolved selections` : ""}`;
  $("cart-items").replaceChildren(
    ...(cartSnapshot?.lines || []).map((line) => {
      const item = document.createElement("li");
      const childCount =
        (line.items?.length || 0) + (line.modifiers?.length || 0);
      item.textContent = `${line.productCode || "unknown"} — ${line.name} × ${line.quantity || "?"}: ${line.status}${childCount ? `; ${childCount} selections/modifiers` : ""}`;
      return item;
    })
  );
  $("status").textContent = menuSnapshot
    ? `Catalog complete. ${menuSnapshot.combos.length} combos/party packs found. Rules: ${comboRules.baseline} baseline, ${comboRules.session} live (${comboRules.selectable} selectable, ${comboRules.fixed} fixed defaults), ${comboRules.missing} unknown (${comboRules.incomplete} rejected as incomplete, ${comboRules.tooLarge} too large to capture). Configuration details: ${config.capturedProductCount}/${config.requiredProductCount}.`
    : "No complete menu-catalog response captured yet.";
}
$("refresh").addEventListener("click", refresh);
$("capture-config").addEventListener("click", async () => {
  const { menuSnapshot } = await getCapture();
  if (!menuSnapshot) return;
  const knownDetails = new Set(Object.keys(menuSnapshot.productDetails || {}));
  const productCodes = menuSnapshot.products
    .filter((product) => product.modifiable && !knownDetails.has(product.code))
    .map((product) => product.code);
  const result = await chrome.runtime.sendMessage({
    type: "crawl-configurations",
    productCodes,
  });
  $("status").textContent = result.ok
    ? `Capturing details for ${result.total} configurable products…`
    : result.error;
});
$("capture-unknown-combos").addEventListener("click", async () => {
  const result = await chrome.runtime.sendMessage({
    type: "capture-unknown-combo-rules",
  });
  $("status").textContent = result.ok
    ? result.total
      ? `Capturing rules for ${result.total} unknown combos…`
      : "Every available combo has a baseline or session rule."
    : result.error;
});
$("retry-missing").addEventListener("click", async () => {
  const result = await chrome.runtime.sendMessage({
    type: "retry-missing-configurations",
  });
  $("status").textContent = result.ok
    ? `Retrying ${result.total} missing configurations…`
    : result.error;
});
$("inspect-cart").addEventListener("click", async () => {
  const result = await chrome.runtime.sendMessage({ type: "read-cart" });
  $("status").textContent = result.ok
    ? "Reading the current cart…"
    : result.error;
});
$("start-cart-discovery").addEventListener("click", async () => {
  const result = await chrome.runtime.sendMessage({
    type: "start-cart-discovery",
  });
  $("status").textContent = result.ok
    ? "Cart discovery is recording. Add, change quantity, then remove one item; do not enter checkout."
    : result.error;
  refresh();
});
$("stop-cart-discovery").addEventListener("click", async () => {
  const result = await chrome.runtime.sendMessage({
    type: "stop-cart-discovery",
  });
  $("status").textContent = result.ok
    ? `Cart discovery stopped with ${result.entryCount} requests.`
    : result.error;
  refresh();
});
$("clear-cart-discovery").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "clear-cart-discovery" });
  refresh();
});
$("clear").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "clear-capture" });
  refresh();
});
function downloadJson(data, prefix) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${prefix}-${Date.now()}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}
$("export").addEventListener("click", async () => {
  const { capture, menuSnapshot } = await getCapture();
  downloadJson(menuSnapshot || capture, "taco-bell-menu-catalog");
});
$("export-combo-rules").addEventListener("click", async () => {
  const rules = await chrome.runtime.sendMessage({
    type: "get-session-combo-rules",
  });
  downloadJson(rules, "taco-bell-combo-rules-candidate");
});
$("export-raw").addEventListener("click", async () => {
  const { capture } = await getCapture();
  downloadJson(capture, "taco-bell-menu-diagnostics");
});
$("export-cart-discovery").addEventListener("click", async () => {
  const { cartDiscovery } = await getCapture();
  downloadJson(cartDiscovery, "taco-bell-cart-discovery");
});
$("export-cart-inspection").addEventListener("click", async () => {
  const { cartCapture, cartSnapshot } = await getCapture();
  downloadJson(
    { rawCapture: cartCapture, normalizedSnapshot: cartSnapshot },
    "taco-bell-cart-inspection"
  );
});
refresh();
setInterval(refresh, 1500);

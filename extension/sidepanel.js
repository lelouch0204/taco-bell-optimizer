const $ = (id) => document.getElementById(id);

async function getCapture() {
  return chrome.runtime.sendMessage({ type: "get-capture" });
}
function readableBytes(bytes) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}
async function refresh() {
  const {
    captureSummary,
    menuSnapshot,
    configurationCoverage,
    cartDiscovery,
    cartSnapshot,
    hasCartBackup,
  } = await getCapture();
  $("restore-cart").hidden = !hasCartBackup;
  const bytes = captureSummary?.totalBytes ?? 0;
  $("count").textContent = menuSnapshot
    ? `${menuSnapshot.completeness.uniqueProductCount} products in ${menuSnapshot.completeness.categoryCount} categories`
    : (captureSummary?.responseCount ?? 0);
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

function money(cents) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

function showOptimization(result) {
  const summary = $("optimizer-summary");
  const items = $("optimizer-results");
  items.replaceChildren();
  if (!result?.ok || result.solution?.status !== "optimal") {
    $("apply-cart").hidden = true;
    summary.textContent = result?.error
      ? `Optimization blocked: ${result.error}`
      : "Optimization not ready";
    for (const blocker of result?.solution?.blockers || []) {
      const item = document.createElement("li");
      item.textContent = blocker;
      items.append(item);
    }
    return;
  }
  const solution = result.solution;
  $("apply-cart").hidden = false;
  summary.textContent = Number.isInteger(solution.estimatedTotalCents)
    ? `Optimal plan: ${money(solution.estimatedTotalCents)}${solution.modifierCents > 0 ? ` (includes ${money(solution.modifierCents)} in customizations)` : ""}`
    : `Optimal plan: ${money(solution.optimizationCents)} + customizations`;
  for (const selection of solution.selections) {
    const item = document.createElement("li");
    const candidate = selection.candidate;
    const matchedSlotIds = new Set(
      (candidate.demandMatches || [])
        .map((match) => (match.fulfillmentKey || "").split("\n")[3])
        .filter(Boolean)
    );
    const choices = (candidate.selections || [])
      .filter((choice) => choice.quantity > 0)
      .map((choice) => {
        const label =
          choice.choiceName || choice.name || choice.itemName || choice.itemId;
        const surcharge =
          Number.isInteger(choice.surchargeCents) && choice.surchargeCents > 0
            ? ` (+${money(choice.surchargeCents)})`
            : "";
        const included =
          choice.slotId && !matchedSlotIds.has(choice.slotId)
            ? " [included]"
            : "";
        return `${label}${surcharge}${included}`;
      })
      .join(", ");
    item.textContent = `${selection.quantity} × ${candidate.offerName} — ${money(candidate.price.optimizationCents)}${choices ? ` (${choices})` : ""}`;
    items.append(item);
  }
}
$("refresh").addEventListener("click", refresh);
$("optimize-cart").addEventListener("click", async () => {
  const button = $("optimize-cart");
  button.disabled = true;
  $("apply-cart").hidden = true;
  $("optimizer-summary").textContent =
    "Reading cart and verifying live store prices…";
  $("optimizer-results").replaceChildren();
  try {
    const result = await chrome.runtime.sendMessage({
      type: "get-optimizer-solution",
    });
    showOptimization(result);
  } finally {
    button.disabled = false;
  }
});
$("apply-cart").addEventListener("click", async () => {
  const optimizeButton = $("optimize-cart");
  const applyButton = $("apply-cart");
  const restoreButton = $("restore-cart");
  optimizeButton.disabled = true;
  applyButton.disabled = true;
  restoreButton.disabled = true;
  $("status").textContent = "Applying optimal plan to Taco Bell cart…";
  try {
    const result = await chrome.runtime.sendMessage({
      type: "apply-optimizer-solution",
    });
    $("status").textContent = result?.ok
      ? "Applied optimal plan and reloaded Taco Bell."
      : result?.error || "Could not apply optimal plan.";
    if (result?.ok) restoreButton.hidden = false;
  } finally {
    optimizeButton.disabled = false;
    applyButton.disabled = false;
    restoreButton.disabled = false;
  }
});
$("restore-cart").addEventListener("click", async () => {
  const optimizeButton = $("optimize-cart");
  const applyButton = $("apply-cart");
  const restoreButton = $("restore-cart");
  optimizeButton.disabled = true;
  applyButton.disabled = true;
  restoreButton.disabled = true;
  $("status").textContent = "Restoring previous Taco Bell cart…";
  try {
    const result = await chrome.runtime.sendMessage({
      type: "restore-cart-backup",
    });
    $("status").textContent = result?.ok
      ? "Restored previous cart and reloaded Taco Bell."
      : result?.error || "Could not restore previous cart.";
    if (result?.ok) restoreButton.hidden = true;
  } finally {
    optimizeButton.disabled = false;
    applyButton.disabled = false;
    restoreButton.disabled = false;
  }
});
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
  const { menuSnapshot } = await getCapture();
  const payload =
    menuSnapshot ||
    (await chrome.runtime.sendMessage({ type: "get-diagnostics" }));
  downloadJson(payload, "taco-bell-menu-catalog");
});
$("export-combo-rules").addEventListener("click", async () => {
  const rules = await chrome.runtime.sendMessage({
    type: "get-session-combo-rules",
  });
  downloadJson(rules, "taco-bell-combo-rules-candidate");
});
$("export-raw").addEventListener("click", async () => {
  const diagnostics = await chrome.runtime.sendMessage({
    type: "get-diagnostics",
  });
  downloadJson(diagnostics, "taco-bell-menu-diagnostics");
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
let refreshTimer = null;
function scheduleRefresh() {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    refresh();
  }, 150);
}
chrome.storage.onChanged.addListener(() => scheduleRefresh());
refresh();

import { tacoBellAdapter } from "./optimizer/taco-bell-adapter.js";
import { generateCartCandidates } from "./optimizer/candidate-generator.js";

const KEY = "menuCapture";
const MENU_SNAPSHOT_KEY = "fullMenuSnapshot";
const SESSION_COMBO_RULES_KEY = "sessionComboRules";
const SESSION_COMBO_RULE_ATTEMPTS_KEY = "sessionComboRuleAttempts";
const CRAWL_STATUS_KEY = "crawlStatus";
const CART_DISCOVERY_KEY = "cartDiscovery";
const CART_CAPTURE_KEY = "cartCapture";
const CART_SNAPSHOT_KEY = "cartSnapshot";
const COMBO_RULES_URL = "data/combo-rules.json";
const MENU_TEMPLATE_URL = "data/menu-template.json";

/**
 * ComboRule.selectionMode is either:
 * - "selectable": every slot was observed in a detail response with swapList.
 * - "fixed": the catalog declares defaults and the detail response confirms no
 *   configurable groups. Each slot therefore permits only its default product.
 */

let comboRulesPromise;
let menuTemplatePromise;
let captureWrite = Promise.resolve();
let crawlStatusWrite = Promise.resolve();
let cartDiscoveryWrite = Promise.resolve();

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

function respondAsync(task, sendResponse) {
  task
    .then((value) => sendResponse(value ?? { ok: true }))
    .catch((error) => {
      console.warn("Extension message failed.", error);
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  return true;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "menu-response") {
    return respondAsync(
      queueCaptureSave(message.capture, sender.tab?.url).then(
        async (result) => {
          if (result?.automaticConfigurationCodes?.length && sender.tab?.id) {
            await startConfigurationCrawl(
              result.automaticConfigurationCodes,
              sender.tab.id,
              "automatic-template-gap"
            );
          }
          return { ok: true };
        }
      ),
      sendResponse
    );
  }
  if (message.type === "get-capture") {
    return respondAsync(getCaptureForPanel(), sendResponse);
  }
  if (message.type === "get-optimizer-input") {
    return respondAsync(getOptimizerInput(), sendResponse);
  }
  if (message.type === "get-optimizer-candidates") {
    return respondAsync(getOptimizerCandidates(), sendResponse);
  }
  if (message.type === "clear-capture") {
    return respondAsync(
      Promise.all([
        chrome.storage.local.set({
          [KEY]: emptyCapture(),
          [MENU_SNAPSHOT_KEY]: null,
        }),
        chrome.storage.session.remove([
          SESSION_COMBO_RULES_KEY,
          SESSION_COMBO_RULE_ATTEMPTS_KEY,
          CART_CAPTURE_KEY,
          CART_SNAPSHOT_KEY,
        ]),
      ]).then(() => ({ ok: true })),
      sendResponse
    );
  }
  if (message.type === "page-context") {
    chrome.storage.local.set({ lastPage: message });
  }
  if (message.type === "crawl-configurations") {
    return respondAsync(
      startConfigurationCrawl(message.productCodes),
      sendResponse
    );
  }
  if (message.type === "retry-missing-configurations") {
    return respondAsync(retryMissingConfigurations(), sendResponse);
  }
  if (message.type === "capture-unknown-combo-rules") {
    return respondAsync(captureUnknownComboRules(), sendResponse);
  }
  if (message.type === "get-session-combo-rules") {
    return respondAsync(getSessionComboRulesForExport(), sendResponse);
  }
  if (message.type === "crawl-progress") {
    queueCrawlStatusWrite(() => recordCrawlProgress(message.progress));
  }
  if (message.type === "cart-discovery-capture") {
    queueCartDiscoveryWrite(() => saveCartDiscoveryEntry(message.entry));
  }
  if (message.type === "cart-snapshot") {
    queueCartSnapshotSave(message.capture, sender.tab?.url);
  }
  if (message.type === "read-cart") {
    return respondAsync(readCartFromActiveTab(), sendResponse);
  }
  if (message.type === "start-cart-discovery") {
    return respondAsync(setCartDiscovery(true), sendResponse);
  }
  if (message.type === "stop-cart-discovery") {
    return respondAsync(setCartDiscovery(false), sendResponse);
  }
  if (message.type === "clear-cart-discovery") {
    return respondAsync(
      chrome.storage.local
        .set({ [CART_DISCOVERY_KEY]: emptyCartDiscovery() })
        .then(() => ({ ok: true })),
      sendResponse
    );
  }
});

function queueCaptureSave(capture, tabUrl) {
  const save = captureWrite.then(() => saveCapture(capture, tabUrl));
  // Keep subsequent writes alive if one malformed or unavailable response fails.
  captureWrite = save.catch((error) =>
    console.warn("Could not save menu capture.", error)
  );
  return save;
}

function queueCrawlStatusWrite(write) {
  const queued = crawlStatusWrite.then(write);
  crawlStatusWrite = queued.catch((error) =>
    console.warn("Could not update crawl status.", error)
  );
  return queued;
}

function queueCartDiscoveryWrite(write) {
  const queued = cartDiscoveryWrite.then(write);
  cartDiscoveryWrite = queued.catch((error) =>
    console.warn("Could not save cart discovery data.", error)
  );
  return queued;
}

function queueCartSnapshotSave(capture, tabUrl) {
  const save = captureWrite.then(() => saveCartSnapshot(capture, tabUrl));
  captureWrite = save.catch((error) =>
    console.warn("Could not save cart snapshot.", error)
  );
  return save;
}

async function readCartFromActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https:\/\/.*\.tacobell\.com\//.test(tab.url || "")) {
    return {
      ok: false,
      error: "Open Taco Bell's ordering site, then try again.",
    };
  }
  await chrome.tabs.sendMessage(tab.id, { type: "read-cart" });
  return { ok: true };
}

async function saveCartSnapshot(capture, tabUrl) {
  const rawCapture = {
    version: 1,
    source: capture?.source || "indexeddb:cart/cart",
    capturedAt: capture?.capturedAt || new Date().toISOString(),
    storeId: validStoreId(capture?.storeId),
    records: Array.isArray(capture?.records) ? capture.records : [],
    error: capture?.error || null,
  };
  const [localData, rules] = await Promise.all([
    chrome.storage.local.get(MENU_SNAPSHOT_KEY),
    getComboRules(),
  ]);
  const normalized = normalizeCartSnapshot(
    rawCapture,
    localData[MENU_SNAPSHOT_KEY] || null,
    rawCapture.storeId || storeIdFromTabUrl(tabUrl),
    rules
  );
  await chrome.storage.session.set({
    [CART_CAPTURE_KEY]: rawCapture,
    [CART_SNAPSHOT_KEY]: normalized,
  });
}

function emptyCartDiscovery() {
  return {
    version: 1,
    enabled: false,
    startedAt: null,
    stoppedAt: null,
    entries: [],
  };
}

async function setCartDiscovery(enabled) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https:\/\/.*\.tacobell\.com\//.test(tab.url || "")) {
    return {
      ok: false,
      error: "Open Taco Bell's ordering site, then try again.",
    };
  }
  const current =
    (await chrome.storage.local.get(CART_DISCOVERY_KEY))[CART_DISCOVERY_KEY] ||
    emptyCartDiscovery();
  const discovery = enabled
    ? {
        ...emptyCartDiscovery(),
        enabled: true,
        startedAt: new Date().toISOString(),
      }
    : current;
  await chrome.storage.local.set({ [CART_DISCOVERY_KEY]: discovery });
  await chrome.tabs.sendMessage(tab.id, {
    type: "set-cart-discovery",
    enabled,
  });
  // The page captures the final asynchronous IndexedDB/cache inventory before
  // it disables itself. Keep the receiving side enabled for that short window.
  if (!enabled) {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    const latest =
      (await chrome.storage.local.get(CART_DISCOVERY_KEY))[
        CART_DISCOVERY_KEY
      ] || current;
    await chrome.storage.local.set({
      [CART_DISCOVERY_KEY]: {
        ...latest,
        enabled: false,
        stoppedAt: new Date().toISOString(),
      },
    });
  }
  const saved =
    (await chrome.storage.local.get(CART_DISCOVERY_KEY))[CART_DISCOVERY_KEY] ||
    discovery;
  return { ok: true, enabled, entryCount: saved.entries.length };
}

async function saveCartDiscoveryEntry(entry) {
  const data = await chrome.storage.local.get(CART_DISCOVERY_KEY);
  const discovery = data[CART_DISCOVERY_KEY];
  if (!discovery?.enabled || !entry) return;
  let safeEntry;
  if (entry.kind === "storage" && typeof entry.key === "string") {
    if (
      /(?:auth|token|cookie|session|email|phone|address|payment|card|account|loyalty|password|deviceId|device_id|userAgent|user_agent|insert_id|ip)/i.test(
        entry.key
      ) ||
      /^(?:AMP_|_pin|_epik|_derived_epik|fs_|_scid)/i.test(entry.key)
    )
      return;
    safeEntry = {
      kind: "storage",
      storageArea: ["local", "session"].includes(entry.storageArea)
        ? entry.storageArea
        : "other",
      operation: entry.operation === "remove" ? "remove" : "set",
      key: entry.key,
      value: redactCartDiscoveryValue(entry.value),
      capturedAt:
        typeof entry.capturedAt === "string"
          ? entry.capturedAt
          : new Date().toISOString(),
    };
  } else if (entry.kind === "persistence-inventory") {
    safeEntry = {
      kind: "persistence-inventory",
      label: entry.label === "stopped" ? "stopped" : "started",
      cookieNames: Array.isArray(entry.cookieNames)
        ? entry.cookieNames
            .filter((name) => typeof name === "string")
            .slice(0, 100)
        : [],
      indexedDb: redactCartDiscoveryValue(entry.indexedDb),
      cartStore: redactCartDiscoveryValue(entry.cartStore),
      caches: redactCartDiscoveryValue(entry.caches),
      serviceWorker: redactCartDiscoveryValue(entry.serviceWorker),
      capturedAt:
        typeof entry.capturedAt === "string"
          ? entry.capturedAt
          : new Date().toISOString(),
    };
  } else if (
    entry.kind === "network" &&
    typeof entry.url === "string" &&
    entry.url.startsWith("/")
  ) {
    safeEntry = {
      kind: "network",
      url: entry.url.split("?")[0],
      method: typeof entry.method === "string" ? entry.method : "GET",
      status: Number.isInteger(entry.status) ? entry.status : null,
      request: redactCartDiscoveryValue(entry.request),
      response: redactCartDiscoveryValue(entry.response),
      capturedAt:
        typeof entry.capturedAt === "string"
          ? entry.capturedAt
          : new Date().toISOString(),
    };
  } else return;
  discovery.entries = [...(discovery.entries || []), safeEntry].slice(-50);
  await chrome.storage.local.set({ [CART_DISCOVERY_KEY]: discovery });
}

function redactCartDiscoveryValue(value) {
  const sensitiveKey =
    /(?:auth|token|cookie|session|email|phone|address|payment|card|account|loyalty|password|firstName|lastName|fullName|deviceId|device_id|userAgent|user_agent|insert_id|ip|userId|customer)/i;
  if (Array.isArray(value)) return value.map(redactCartDiscoveryValue);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        sensitiveKey.test(key) ? "[redacted]" : redactCartDiscoveryValue(entry),
      ])
    );
  return value == null || ["string", "number", "boolean"].includes(typeof value)
    ? value
    : null;
}

async function saveCapture(capture, tabUrl) {
  if (capture.skippedReason) {
    await saveSkippedCapture(capture, tabUrl);
    return;
  }
  let json;
  try {
    json = JSON.parse(capture.body);
  } catch {
    return;
  }
  const data = await chrome.storage.local.get([KEY, MENU_SNAPSHOT_KEY]);
  const snapshot = data[KEY] || emptyCapture();
  const storeId = validStoreId(capture.storeId) || storeIdFromTabUrl(tabUrl);
  const catalogContext = /\/products\/menu\//.test(capture.url)
    ? `\nstore=${storeId || "unknown"}`
    : "";
  const baseFingerprint = `${capture.url}\n${capture.body.length}\n${capture.body.slice(0, 120)}`;
  const fingerprint = `${baseFingerprint}${catalogContext}`;
  const isCatalog = /\/products\/menu\//.test(capture.url);
  // Existing captures predate store provenance. Attach the ID to that same
  // snapshot once, rather than clearing its completed detail crawl.
  const attachStoreToExistingSnapshot =
    isCatalog &&
    data[MENU_SNAPSHOT_KEY]?.store == null &&
    snapshot.fingerprints.includes(baseFingerprint);
  const isDuplicate =
    snapshot.fingerprints.includes(fingerprint) ||
    attachStoreToExistingSnapshot;
  if (attachStoreToExistingSnapshot) snapshot.fingerprints.push(fingerprint);
  if (!isDuplicate) {
    snapshot.fingerprints.push(fingerprint);
    snapshot.responses.push({
      url: capture.url,
      method: capture.method,
      capturedAt: capture.capturedAt,
      bytes: capture.body.length,
      json,
    });
    snapshot.updatedAt = new Date().toISOString();
  }
  const update = { [KEY]: snapshot };
  if (isCatalog && Array.isArray(json.menuProductCategories)) {
    // A duplicate menu response is not a new store/menu revision, so it must not
    // erase session rules. It also has no derived data to backfill.
    if (!isDuplicate || !data[MENU_SNAPSHOT_KEY]) {
      update[MENU_SNAPSHOT_KEY] = await normalizeMenu(json, capture, storeId);
      // A new catalog can belong to a different store or menu revision. Live
      // rules are deliberately scoped to that catalog, never a global baseline.
      await chrome.storage.session.set({
        [SESSION_COMBO_RULES_KEY]: {},
        [SESSION_COMBO_RULE_ATTEMPTS_KEY]: {},
      });
    } else if (attachStoreToExistingSnapshot) {
      update[MENU_SNAPSHOT_KEY] = {
        ...data[MENU_SNAPSHOT_KEY],
        store: storeId
          ? {
              id: storeId,
              source: "page-url-query",
              capturedAt: capture.capturedAt,
            }
          : null,
      };
    }
  } else if (
    /\/products\/[^/]+\//.test(capture.url) &&
    data[MENU_SNAPSHOT_KEY]?.products
  ) {
    // Re-read immediately before merging a detail.  A catalog response and a
    // detail response can arrive near each other after a page refresh; never
    // let a stale object overwrite details that another response just saved.
    const latest = await chrome.storage.local.get(MENU_SNAPSHOT_KEY);
    const menuSnapshot = latest[MENU_SNAPSHOT_KEY] || data[MENU_SNAPSHOT_KEY];
    const catalogCombo = menuSnapshot.combos.find(
      (combo) => combo.code === json.code
    );
    const detail = normalizeProductDetail(json, catalogCombo);
    menuSnapshot.productDetails ||= {};
    const existingDetail = menuSnapshot.productDetails[json.code];
    if (!existingDetail || shouldReplaceProductDetail(existingDetail, detail)) {
      menuSnapshot.productDetails[json.code] = detail;
    }
    const comboOutcome =
      catalogCombo &&
      (await saveSessionComboRule(detail, catalogCombo, capture));
    await recordCrawlResult(json.code, comboOutcome?.status || "captured");
    const requiredProductCount = menuSnapshot.products.filter(
      (product) => product.modifiable
    ).length;
    const capturedProductCount = Object.keys(
      menuSnapshot.productDetails
    ).length;
    menuSnapshot.completeness.configuration = {
      status:
        capturedProductCount >= requiredProductCount ? "complete" : "capturing",
      requiredProductCount,
      capturedProductCount,
    };
    update[MENU_SNAPSHOT_KEY] = menuSnapshot;
  }
  await chrome.storage.local.set(update);
  // The bundled template supplies known configuration structure immediately.
  // Only products absent from that template need live detail requests, so menu
  // capture stays fast and no operator action is required in the normal flow.
  if (!isCatalog) return null;
  const menuSnapshot = update[MENU_SNAPSHOT_KEY] || data[MENU_SNAPSHOT_KEY];
  return menuSnapshot
    ? {
        automaticConfigurationCodes:
          await configurationCodesRequiringCapture(menuSnapshot),
      }
    : null;
}

async function configurationCodesRequiringCapture(menuSnapshot) {
  const rules = await getComboRules();
  const templateGaps =
    menuSnapshot.completeness.configuration.unknownProductCodes || [];
  // A new combo can have a generic configuration record but still lack a
  // verified slot rule. Re-request only those exceptional combos automatically.
  const unresolvedCombos = menuSnapshot.combos
    .filter(
      (combo) =>
        !rules.combos[combo.code] &&
        menuSnapshot.productDetails?.[combo.code]?.comboRuleValidation
          ?.complete !== true
    )
    .map((combo) => combo.code);
  return [...new Set([...templateGaps, ...unresolvedCombos])];
}

function storeIdFromTabUrl(tabUrl) {
  if (!tabUrl) return null;
  try {
    const storeId = new URL(tabUrl).searchParams.get("store");
    return storeId && /^\d+$/.test(storeId) ? storeId : null;
  } catch {
    return null;
  }
}

function validStoreId(storeId) {
  return typeof storeId === "string" && /^\d+$/.test(storeId) ? storeId : null;
}

async function saveSkippedCapture(capture) {
  const data = await chrome.storage.local.get([KEY, MENU_SNAPSHOT_KEY]);
  const snapshot = data[KEY] || emptyCapture();
  const fingerprint = `${capture.url}\n${capture.bytes}\n${capture.skippedReason}`;
  if (!snapshot.fingerprints.includes(fingerprint)) {
    snapshot.fingerprints.push(fingerprint);
    snapshot.responses.push({
      url: capture.url,
      method: capture.method,
      kind: capture.kind,
      capturedAt: capture.capturedAt,
      bytes: capture.bytes,
      skippedReason: capture.skippedReason,
    });
    snapshot.updatedAt = new Date().toISOString();
  }
  const menuSnapshot = data[MENU_SNAPSHOT_KEY];
  const productCode = productCodeFromUrl(capture.url);
  if (
    menuSnapshot &&
    productCode &&
    menuSnapshot.combos.some((combo) => combo.code === productCode)
  ) {
    const sessionData = await chrome.storage.session.get(
      SESSION_COMBO_RULE_ATTEMPTS_KEY
    );
    const attempts = sessionData[SESSION_COMBO_RULE_ATTEMPTS_KEY] || {};
    attempts[productCode] = {
      kind: "response-too-large",
      capturedAt: capture.capturedAt,
      sourceUrl: capture.url,
      issues: [capture.skippedReason],
    };
    await chrome.storage.session.set({
      [SESSION_COMBO_RULE_ATTEMPTS_KEY]: attempts,
    });
  }
  await chrome.storage.local.set({ [KEY]: snapshot });
}

function productCodeFromUrl(url) {
  let path;
  try {
    path = new URL(url, "https://www.tacobell.com").pathname;
  } catch {
    return null;
  }
  return path.match(/\/products\/([^/]+)\/[^/]+\/?$/)?.[1] || null;
}

async function getCaptureForPanel() {
  const [data, sessionData, rules] = await Promise.all([
    chrome.storage.local.get([
      KEY,
      MENU_SNAPSHOT_KEY,
      CRAWL_STATUS_KEY,
      CART_DISCOVERY_KEY,
    ]),
    chrome.storage.session.get([
      SESSION_COMBO_RULES_KEY,
      SESSION_COMBO_RULE_ATTEMPTS_KEY,
      CART_CAPTURE_KEY,
      CART_SNAPSHOT_KEY,
    ]),
    getComboRules(),
  ]);
  const menuSnapshot = data[MENU_SNAPSHOT_KEY] || null;
  const persistedRules = menuSnapshot ? persistedComboRules(menuSnapshot) : {};
  const effectiveSessionRules = {
    ...persistedRules,
    ...(sessionData[SESSION_COMBO_RULES_KEY] || {}),
  };
  return {
    capture: data[KEY] || emptyCapture(),
    menuSnapshot:
      menuSnapshot &&
      addComboRuleCoverage(
        menuSnapshot,
        rules,
        effectiveSessionRules,
        sessionData[SESSION_COMBO_RULE_ATTEMPTS_KEY] || {}
      ),
    configurationCoverage:
      menuSnapshot &&
      configurationCoverage(menuSnapshot, data[CRAWL_STATUS_KEY]),
    cartDiscovery: data[CART_DISCOVERY_KEY] || emptyCartDiscovery(),
    cartCapture: sessionData[CART_CAPTURE_KEY] || null,
    cartSnapshot: sessionData[CART_SNAPSHOT_KEY] || null,
  };
}

// This is intentionally a read-only preparation step. It exposes the generic
// optimizer input to the future Optimize action without changing the cart or
// beginning any optimization yet.
async function getOptimizerInput() {
  const [localData, sessionData, bundledRules] = await Promise.all([
    chrome.storage.local.get(MENU_SNAPSHOT_KEY),
    chrome.storage.session.get([CART_SNAPSHOT_KEY, SESSION_COMBO_RULES_KEY]),
    getComboRules(),
  ]);
  const menuSnapshot = localData[MENU_SNAPSHOT_KEY] || null;
  if (!menuSnapshot)
    return {
      ok: false,
      error: "Capture a store menu before preparing optimization input.",
    };

  const persisted = persistedComboRules(menuSnapshot);
  const liveEntries = {
    ...persisted,
    ...(sessionData[SESSION_COMBO_RULES_KEY] || {}),
  };
  // Bundled rules are reviewed baseline data. Live fallback rules fill gaps but
  // never overwrite a bundled rule for the same combo code.
  const comboRules = {
    ...bundledRules,
    combos: { ...bundledRules.combos },
  };
  for (const [code, entry] of Object.entries(liveEntries)) {
    if (!comboRules.combos[code] && entry?.rule)
      comboRules.combos[code] = entry.rule;
  }

  const input = tacoBellAdapter.createInput(
    menuSnapshot,
    sessionData[CART_SNAPSHOT_KEY] || null,
    comboRules
  );
  return {
    ok: input.ok,
    error: input.ok
      ? null
      : input.errors[0] ||
        input.cart.blockers[0] ||
        "Optimizer input is not ready.",
    menu: input.menu,
    cart: input.cart,
  };
}

// Debug-only preparation for the forthcoming Optimize action. Candidate
// generation is read-only and deliberately does not select a recommendation.
async function getOptimizerCandidates() {
  const input = await getOptimizerInput();
  if (!input.ok) return { ...input, candidates: null };
  const candidates = generateCartCandidates(input.menu, input.cart);
  return {
    ok: candidates.status === "ready",
    error: candidates.status === "ready" ? null : candidates.blockers[0] || "Candidates are not ready.",
    menu: input.menu,
    cart: input.cart,
    candidates
  };
}

function normalizeCartSnapshot(rawCapture, menuSnapshot, cartStoreId, rules) {
  if (rawCapture.error) {
    return {
      version: 1,
      source: rawCapture.source,
      capturedAt: rawCapture.capturedAt,
      status: "unavailable",
      error: rawCapture.error,
      lines: [],
    };
  }
  if (!menuSnapshot) {
    return {
      version: 1,
      source: rawCapture.source,
      capturedAt: rawCapture.capturedAt,
      status: "menu-unavailable",
      error: "Capture the store menu before reading the cart.",
      lines: [],
    };
  }
  const productsByCode = new Map(
    menuSnapshot.products.map((product) => [String(product.code), product])
  );
  const lines = rawCapture.records.map((record, position) =>
    normalizeCartLine(record, position, productsByCode, menuSnapshot, rules)
  );
  const unknownProductCodes = [
    ...new Set(
      lines
        .filter((line) => line.status === "unknown-product-code")
        .map((line) => line.productCode)
    ),
  ];
  const invalidLines = lines.filter(
    (line) => line.status === "invalid-line"
  ).length;
  const unresolvedSelectionCount = lines.reduce(
    (count, line) => count + unresolvedSelections(line),
    0
  );
  const selectedStoreId = menuSnapshot.store?.id || cartStoreId || null;
  const storeMatchesMenu =
    menuSnapshot.store?.id && cartStoreId
      ? cartStoreId === menuSnapshot.store.id
      : null;
  const status = !selectedStoreId
    ? "store-unselected"
    : storeMatchesMenu === false
      ? "store-mismatch"
      : unknownProductCodes.length || invalidLines || unresolvedSelectionCount
        ? "needs-review"
        : "ready";
  return {
    version: 1,
    source: rawCapture.source,
    capturedAt: rawCapture.capturedAt,
    store:
      menuSnapshot.store ||
      (cartStoreId
        ? {
            id: cartStoreId,
            source: "page-store-cookie",
            capturedAt: rawCapture.capturedAt,
          }
        : null),
    storeMatchesMenu,
    status,
    optimizationBlockedReason: !selectedStoreId
      ? "Select a Taco Bell store and capture its menu before optimizing."
      : storeMatchesMenu === false
        ? "The cart and menu belong to different stores. Refresh the selected store menu before optimizing."
        : unresolvedSelectionCount
          ? `${unresolvedSelectionCount} cart selections could not be verified against menu configuration.`
          : null,
    lineCount: lines.length,
    unknownProductCodes,
    invalidLineCount: invalidLines,
    unresolvedSelectionCount,
    lines,
  };
}

function normalizeCartLine(
  record,
  position,
  productsByCode,
  menuSnapshot,
  rules
) {
  const productCode = cartProductCode(record);
  const quantity =
    Number.isInteger(record?.qty) && record.qty > 0 ? record.qty : null;
  const product = productCode ? productsByCode.get(productCode) : null;
  const status =
    !productCode || !quantity
      ? "invalid-line"
      : product
        ? "ready"
        : "unknown-product-code";
  return {
    lineKey: `${position}:${productCode || "unknown"}`,
    productCode,
    name: product?.name || stringValue(record?.itemName) || "Unknown item",
    quantity,
    itemType: product?.itemType || null,
    productType: product?.productType || null,
    priceCents: product?.priceCents ?? null,
    availableInStore: product?.availableInStore ?? null,
    purchasable: product?.purchasable ?? null,
    variant: stringValue(record?.variant),
    modifiers: normalizeCartModifiers(
      record?.modifiers,
      productCode,
      menuSnapshot
    ),
    items: normalizeCartItems(
      record?.items,
      productCode,
      productsByCode,
      menuSnapshot,
      rules
    ),
    status,
  };
}

function normalizeCartModifiers(modifiers, parentProductCode, menuSnapshot) {
  const detail = menuSnapshot.productDetails?.[parentProductCode];
  return (Array.isArray(modifiers) ? modifiers : []).map(
    (modifier, position) => {
      const modifierCode = cartProductCode(modifier);
      const optionGroup =
        detail?.optionGroups?.find((group) => group.name === modifier?.opt) ||
        null;
      const match = findConfigurationOption(
        optionGroup ? [optionGroup] : detail?.optionGroups,
        modifierCode
      );
      return {
        position,
        productCode: modifierCode,
        name: match?.name || "Unknown modifier",
        optionGroup: stringValue(modifier?.opt),
        modifierType: match?.modifierType || null,
        quantity:
          Number.isInteger(modifier?.qty) && modifier.qty > 0
            ? modifier.qty
            : 1,
        status: match ? "ready" : "needs-review",
      };
    }
  );
}

function findConfigurationOption(groups, modifierCode) {
  for (const group of groups || []) {
    for (const option of group.options || []) {
      if (String(option.code) === modifierCode) {
        const variant = (option.variants || []).find(
          (entry) => String(entry.code) === modifierCode
        );
        return {
          name: variant?.name || option.name,
          modifierType: variant?.modifierType || null,
        };
      }
      const variant = (option.variants || []).find(
        (entry) => String(entry.code) === modifierCode
      );
      if (variant)
        return {
          name: variant.name || option.name,
          modifierType: variant.modifierType || null,
        };
    }
  }
  return null;
}

function normalizeCartItems(
  components,
  parentProductCode,
  productsByCode,
  menuSnapshot,
  rules
) {
  return (Array.isArray(components) ? components : []).map(
    (component, position) => {
      const productCode = cartProductCode(component);
      const product = productCode ? productsByCode.get(productCode) : null;
      const slot = comboSlotForComponent(
        parentProductCode,
        component?.groupCode,
        productCode,
        menuSnapshot,
        rules
      );
      return {
        position,
        productCode,
        name:
          product?.name ||
          slot?.name ||
          stringValue(component?.itemName) ||
          "Unknown item",
        quantity:
          Number.isInteger(component?.qty) && component.qty > 0
            ? component.qty
            : 1,
        groupCode:
          component?.groupCode == null ? null : String(component.groupCode),
        modifierType: null,
        status: slot?.valid ? "ready" : "needs-review",
        modifiers: normalizeCartModifiers(
          component?.modifiers,
          productCode,
          menuSnapshot
        ),
        items: normalizeCartItems(
          component?.items,
          productCode,
          productsByCode,
          menuSnapshot,
          rules
        ),
      };
    }
  );
}

function comboSlotForComponent(
  comboCode,
  groupCode,
  productCode,
  menuSnapshot,
  rules
) {
  const liveRule = menuSnapshot.productDetails?.[comboCode]?.comboRule;
  const rule = liveRule || rules.combos?.[comboCode];
  const slot = rule?.slots?.find(
    (entry) => String(entry.groupId) === String(groupCode)
  );
  if (!slot || !productCode) return null;
  const allowed = (slot.allowedProductCodes || []).find((code) =>
    equivalentCartCode(code, productCode)
  );
  if (!allowed) return { valid: false, name: null };
  const allowedItem = (slot.allowedItems || []).find((item) =>
    equivalentCartCode(item.code, productCode)
  );
  const catalogGroup = menuSnapshot.combos
    .find((combo) => combo.code === comboCode)
    ?.comboGroups?.find((group) => String(group.id) === String(groupCode));
  return {
    valid: true,
    name:
      allowedItem?.name ||
      (equivalentCartCode(catalogGroup?.defaultProductCode, productCode)
        ? catalogGroup.defaultProductName
        : null),
  };
}

function equivalentCartCode(left, right) {
  return (
    left != null &&
    right != null &&
    String(left).replace(/Main$/, "") === String(right).replace(/Main$/, "")
  );
}

function unresolvedSelections(line) {
  const own =
    (line.modifiers || []).filter((entry) => entry.status !== "ready").length +
    (line.items || []).filter((entry) => entry.status !== "ready").length;
  return (
    own +
    (line.items || []).reduce(
      (count, entry) => count + unresolvedSelections(entry),
      0
    )
  );
}

function cartProductCode(record) {
  const candidate = record?.plu ?? record?.id ?? record?.code ?? null;
  return candidate == null ? null : String(candidate);
}

function stringValue(value) {
  return typeof value === "string" && value ? value : null;
}

function persistedComboRules(menuSnapshot) {
  const comboCodes = new Set(menuSnapshot.combos.map((combo) => combo.code));
  return Object.fromEntries(
    Object.values(menuSnapshot.productDetails || {})
      .filter(
        (detail) =>
          comboCodes.has(detail.code) &&
          detail.comboRuleValidation?.complete &&
          detail.comboRule
      )
      .map((detail) => [
        detail.code,
        {
          source: "persisted-capture",
          capturedAt: menuSnapshot.capturedAt,
          sourceUrl: menuSnapshot.sourceUrl,
          rule: detail.comboRule,
        },
      ])
  );
}

function configurationCoverage(menuSnapshot, crawlStatus) {
  const details = menuSnapshot.productDetails || {};
  const required = menuSnapshot.products.filter(
    (product) => product.modifiable
  );
  const missing = required
    .filter((product) => !details[product.code])
    .map((product) => ({ code: product.code, name: product.name }));
  return {
    total: required.length,
    captured: required.length - missing.length,
    missing,
    crawlStatus: crawlStatus || null,
  };
}

async function startConfigurationCrawl(
  productCodes,
  tabId = null,
  mode = "manual"
) {
  const codes = [...new Set(productCodes || [])];
  if (!codes.length) return { ok: true, total: 0 };
  const tab = tabId
    ? await chrome.tabs.get(tabId)
    : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (!tab?.id || !/^https:\/\/.*\.tacobell\.com\//.test(tab.url || "")) {
    return {
      ok: false,
      error: "Open Taco Bell's ordering site, then try again.",
    };
  }
  await chrome.storage.local.set({
    [CRAWL_STATUS_KEY]: {
      state: "running",
      mode,
      startedAt: new Date().toISOString(),
      total: codes.length,
      completed: 0,
      items: Object.fromEntries(
        codes.map((code) => [code, { state: "pending" }])
      ),
    },
  });
  await chrome.tabs.sendMessage(tab.id, {
    type: "crawl-configurations",
    productCodes: codes,
  });
  return { ok: true, total: codes.length };
}

async function retryMissingConfigurations() {
  const data = await chrome.storage.local.get(MENU_SNAPSHOT_KEY);
  if (!data[MENU_SNAPSHOT_KEY])
    return { ok: false, error: "Capture a menu catalog before retrying." };
  const coverage = configurationCoverage(data[MENU_SNAPSHOT_KEY]);
  return startConfigurationCrawl(
    coverage.missing.map((product) => product.code)
  );
}

async function recordCrawlProgress(progress) {
  const data = await chrome.storage.local.get(CRAWL_STATUS_KEY);
  const status = data[CRAWL_STATUS_KEY];
  if (!status) return;
  status.completed = progress.completed ?? status.completed;
  status.total = progress.total ?? status.total;
  if (progress.productCode && status.items[progress.productCode]) {
    status.items[progress.productCode] = {
      ...status.items[progress.productCode],
      state: progress.phase,
      ...(progress.responseStatus == null
        ? {}
        : { responseStatus: progress.responseStatus }),
      ...(progress.contentType == null
        ? {}
        : { contentType: progress.contentType }),
    };
  }
  if (progress.phase === "requests-finished")
    status.state = "requests-finished";
  await chrome.storage.local.set({ [CRAWL_STATUS_KEY]: status });
}

async function recordCrawlResult(code, state) {
  return queueCrawlStatusWrite(() => updateCrawlResult(code, state));
}

async function updateCrawlResult(code, state) {
  const data = await chrome.storage.local.get(CRAWL_STATUS_KEY);
  const status = data[CRAWL_STATUS_KEY];
  if (!status?.items?.[code]) return;
  status.items[code] = { state, capturedAt: new Date().toISOString() };
  await chrome.storage.local.set({ [CRAWL_STATUS_KEY]: status });
}

async function captureUnknownComboRules() {
  const [data, sessionData, rules] = await Promise.all([
    chrome.storage.local.get(MENU_SNAPSHOT_KEY),
    chrome.storage.session.get(SESSION_COMBO_RULES_KEY),
    getComboRules(),
  ]);
  const menuSnapshot = data[MENU_SNAPSHOT_KEY];
  if (!menuSnapshot)
    return {
      ok: false,
      error: "Capture a menu catalog before capturing combo rules.",
    };
  const sessionRules = {
    ...persistedComboRules(menuSnapshot),
    ...(sessionData[SESSION_COMBO_RULES_KEY] || {}),
  };
  const productCodes = menuSnapshot.combos
    .map((combo) => combo.code)
    .filter((code) => !rules.combos[code] && !sessionRules[code]);
  if (!productCodes.length) return { ok: true, total: 0 };
  return startConfigurationCrawl(productCodes);
}

async function getSessionComboRulesForExport() {
  const [localData, sessionData] = await Promise.all([
    chrome.storage.local.get(MENU_SNAPSHOT_KEY),
    chrome.storage.session.get(SESSION_COMBO_RULES_KEY),
  ]);
  const sessionRules = {
    ...persistedComboRules(
      localData[MENU_SNAPSHOT_KEY] || { combos: [], productDetails: {} }
    ),
    ...(sessionData[SESSION_COMBO_RULES_KEY] || {}),
  };
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    source: {
      description:
        "Live fallback rules. Review before merging into extension/data/combo-rules.json.",
      ruleSetVersion: "candidate",
    },
    combos: Object.fromEntries(
      Object.entries(sessionRules).map(([code, entry]) => [
        code,
        {
          ...entry.rule,
          slots: entry.rule.slots.map(({ allowedItems, ...slot }) => slot),
        },
      ])
    ),
  };
}

function getComboRules() {
  comboRulesPromise ||= fetch(chrome.runtime.getURL(COMBO_RULES_URL))
    .then((response) => {
      if (!response.ok)
        throw new Error(`Could not load combo rules (${response.status}).`);
      return response.json();
    })
    .then((rules) => {
      if (
        rules?.schemaVersion !== 1 ||
        !rules.combos ||
        typeof rules.combos !== "object"
      ) {
        throw new Error("Combo rules file has an unsupported schema.");
      }
      return rules;
    })
    .catch((error) => {
      console.warn(
        "Combo rules unavailable; all combos will use live fallback.",
        error
      );
      return {
        schemaVersion: 1,
        generatedAt: null,
        source: { ruleSetVersion: "unavailable" },
        combos: {},
      };
    });
  return comboRulesPromise;
}

function getMenuTemplate() {
  menuTemplatePromise ||= fetch(chrome.runtime.getURL(MENU_TEMPLATE_URL))
    .then((response) =>
      response.ok
        ? response.json()
        : Promise.reject(
            new Error(`Could not load menu template (${response.status}).`)
          )
    )
    .then((template) =>
      Array.isArray(template?.products)
        ? template
        : { schemaVersion: 1, products: [], productDetails: {} }
    )
    .catch((error) => {
      console.warn(
        "Menu template unavailable; treating all catalog products as new.",
        error
      );
      return { schemaVersion: 1, products: [], productDetails: {} };
    });
  return menuTemplatePromise;
}

async function saveSessionComboRule(detail, catalogCombo, capture) {
  const rules = await getComboRules();
  if (rules.combos[detail.code]) return { status: "baseline" };
  const data = await chrome.storage.session.get([
    SESSION_COMBO_RULES_KEY,
    SESSION_COMBO_RULE_ATTEMPTS_KEY,
  ]);
  const sessionRules = data[SESSION_COMBO_RULES_KEY] || {};
  const attempts = data[SESSION_COMBO_RULE_ATTEMPTS_KEY] || {};
  // Session rules are monotonic within one catalog: a later weak payload can
  // never replace an already validated rule.
  if (sessionRules[detail.code]) return { status: "already-captured" };
  if (!detail.comboRuleValidation?.complete) {
    attempts[detail.code] = {
      kind: "incomplete-detail",
      capturedAt: capture.capturedAt,
      sourceUrl: capture.url,
      issues: detail.comboRuleValidation?.issues || [
        "Product detail did not include a combo rule.",
      ],
    };
    await chrome.storage.session.set({
      [SESSION_COMBO_RULE_ATTEMPTS_KEY]: attempts,
    });
    return { status: "incomplete-detail" };
  }
  sessionRules[detail.code] = {
    source: "live-fallback",
    capturedAt: capture.capturedAt,
    sourceUrl: capture.url,
    rule: detail.comboRule,
  };
  delete attempts[detail.code];
  await chrome.storage.session.set({
    [SESSION_COMBO_RULES_KEY]: sessionRules,
    [SESSION_COMBO_RULE_ATTEMPTS_KEY]: attempts,
  });
  return {
    status: detail.comboRule.selectionMode === "fixed" ? "fixed" : "selectable",
  };
}

function addComboRuleCoverage(menuSnapshot, rules, sessionRules, attempts) {
  const combos = menuSnapshot.combos.map((combo) => {
    const sessionRule = sessionRules[combo.code]?.rule;
    const baselineRule = rules.combos[combo.code];
    // Bundled rules are the reviewed template. Session rules exist only as a
    // fallback for codes absent from that template.
    const rule = baselineRule || sessionRule || null;
    const source = baselineRule
      ? "baseline"
      : sessionRule
        ? "session"
        : "missing";
    return {
      ...combo,
      comboRuleSource: source,
      comboRuleSelectionMode: rule?.selectionMode || null,
    };
  });
  const counts = combos.reduce(
    (result, combo) => {
      result[combo.comboRuleSource] += 1;
      return result;
    },
    { baseline: 0, session: 0, missing: 0 }
  );
  const incomplete = combos.filter(
    (combo) =>
      combo.comboRuleSource === "missing" &&
      attempts[combo.code]?.kind === "incomplete-detail"
  ).length;
  const tooLarge = combos.filter(
    (combo) =>
      combo.comboRuleSource === "missing" &&
      attempts[combo.code]?.kind === "response-too-large"
  ).length;
  const fixed = combos.filter(
    (combo) => combo.comboRuleSelectionMode === "fixed"
  ).length;
  const selectable = combos.filter(
    (combo) => combo.comboRuleSelectionMode === "selectable"
  ).length;
  return {
    ...menuSnapshot,
    combos,
    comboRuleCoverage: {
      ...counts,
      selectable,
      fixed,
      incomplete,
      tooLarge,
      baselineVersion: rules.source?.ruleSetVersion || null,
    },
  };
}

async function normalizeMenu(menu, capture, storeId) {
  const template = await getMenuTemplate();
  const templateProducts = new Map(
    template.products.map((product) => [product.code, product])
  );
  const productsByCode = new Map();
  const categories = menu.menuProductCategories.map((category) => {
    const productCodes = (category.products || []).map((product) => {
      if (!productsByCode.has(product.code))
        productsByCode.set(
          product.code,
          normalizeProduct(product, templateProducts.get(product.code))
        );
      return product.code;
    });
    return { code: category.code, name: category.name, productCodes };
  });
  const products = [...productsByCode.values()];
  const combos = products.filter(
    (product) => product.itemType === "ComboProduct"
  );
  const productDetails = Object.fromEntries(
    products
      .filter(
        (product) =>
          product.modifiable && template.productDetails?.[product.code]
      )
      .map((product) => [product.code, template.productDetails[product.code]])
  );
  const unknownConfigurationCodes = products
    .filter((product) => product.modifiable && !productDetails[product.code])
    .map((product) => product.code);
  return {
    version: 1,
    sourceUrl: capture.url,
    capturedAt: capture.capturedAt,
    store: storeId
      ? {
          id: storeId,
          source: "page-url-query",
          capturedAt: capture.capturedAt,
        }
      : null,
    categories,
    products,
    combos,
    productDetails,
    completeness: {
      catalog: "complete",
      categoryCount: categories.length,
      uniqueProductCount: products.length,
      template: {
        version: template.source?.templateVersion || null,
        knownProductCount: products.filter((product) => product.templateMatched)
          .length,
        unknownProductCodes: products
          .filter((product) => !product.templateMatched)
          .map((product) => product.code),
      },
      missingPricedProducts: products
        .filter((product) => product.priceCents === null)
        .map((product) => product.code),
      configuration: {
        status: unknownConfigurationCodes.length
          ? "template-partial"
          : "complete",
        requiredProductCount: products.filter((product) => product.modifiable)
          .length,
        capturedProductCount: Object.keys(productDetails).length,
        unknownProductCodes: unknownConfigurationCodes,
      },
    },
  };
}

function normalizeProductDetail(product, catalogCombo) {
  const optionGroups = Object.entries(product.customizationOptions || {}).map(
    ([name, options]) => ({
      name,
      options: (Array.isArray(options) ? options : [])
        .filter((option) => typeof option === "object")
        .map((option) => ({
          code: option.code,
          name: option.name,
          variants: (option.variantOptions || []).map((variant) => ({
            code: variant.code,
            name: variant.name,
            modifierType: variant.modifierType,
            priceCents:
              variant.priceData?.value == null
                ? null
                : Math.round(variant.priceData.value * 100),
            availableInStore: variant.availableInStore === true,
          })),
        })),
    })
  );
  const comboRuleValidation = catalogCombo
    ? validateComboRule(product, catalogCombo)
    : null;
  return {
    code: product.code,
    name: product.name,
    optionGroups,
    comboRule: comboRuleValidation?.complete ? comboRuleValidation.rule : null,
    comboRuleValidation: comboRuleValidation && {
      complete: comboRuleValidation.complete,
      issues: comboRuleValidation.issues,
    },
  };
}

function shouldReplaceProductDetail(existing, candidate) {
  return (
    existing.comboRuleValidation?.complete !== true &&
    candidate.comboRuleValidation?.complete === true
  );
}

function validateComboRule(product, catalogCombo) {
  const issues = [];
  if (product.code !== catalogCombo.code)
    issues.push("Detail code does not match the catalog combo code.");
  if (!Array.isArray(product.productGroups)) {
    issues.push("Detail response has no productGroups array.");
    return { complete: false, issues, rule: null };
  }
  if (product.productGroups.length === 0 && isFixedCatalogCombo(catalogCombo)) {
    return {
      complete: true,
      issues,
      rule: normalizeFixedComboRule(catalogCombo),
      selectionMode: "fixed",
    };
  }
  for (
    let position = 0;
    position < product.productGroups.length;
    position += 1
  ) {
    const actual = product.productGroups[position];
    const actualDefault =
      actual?.defaultBaseProduct?.code ||
      actual?.defaultVariantProduct?.code ||
      null;
    if (
      !actual ||
      actual.minimumQuantity == null ||
      actual.maximumQuantity == null ||
      !actualDefault
    ) {
      issues.push(
        `Slot ${position + 1} is missing a default item or quantity limits.`
      );
    }
    if (!Array.isArray(actual?.swapList))
      issues.push(`Slot ${position + 1} has no swapList array.`);
  }
  // The menu endpoint sometimes omits slots that the detail endpoint exposes.
  // Compare only group IDs present in both sources; detail is authoritative.
  const detailByGroupId = new Map(
    product.productGroups.map((group) => [String(group.groupID), group])
  );
  for (const expected of catalogCombo.comboGroups || []) {
    const actual = detailByGroupId.get(String(expected.id));
    if (!actual) continue;
    const actualDefault =
      actual.defaultBaseProduct?.code ||
      actual.defaultVariantProduct?.code ||
      null;
    if (
      actual.minimumQuantity !== expected.minimumQuantity ||
      actual.maximumQuantity !== expected.maximumQuantity ||
      actualDefault !== expected.defaultProductCode
    ) {
      issues.push(`Catalog disagrees with detail for group ${expected.id}.`);
    }
  }
  return {
    complete: issues.length === 0,
    issues,
    rule: issues.length === 0 ? normalizeComboRule(product) : null,
    selectionMode: issues.length === 0 ? "selectable" : null,
  };
}

function isFixedCatalogCombo(combo) {
  return (
    combo.preconfigured === true &&
    combo.comboGroups.length > 0 &&
    combo.comboGroups.every(
      (group) => group.customizable === false && group.defaultProductCode
    )
  );
}

function normalizeComboRule(product) {
  return {
    comboCode: product.code,
    name: product.name,
    selectionMode: "selectable",
    slots: (product.productGroups || []).map((group, position) => {
      const allowedItems = (group.swapList || [])
        .filter((item) => item && typeof item === "object")
        .map((item) => ({
          code: item.code,
          name: item.name,
          priceCents:
            item.price?.value == null
              ? null
              : Math.round(item.price.value * 100),
          availableInStore: item.isAvailableInStore === true,
          purchasable: item.purchasable === true,
          displayedOnStore: item.isDisplayedOnStore === true,
        }));
      return {
        slotKey: group.title || `slot-${position + 1}`,
        groupId: group.groupID == null ? null : String(group.groupID),
        position,
        minimumQuantity: group.minimumQuantity ?? null,
        maximumQuantity: group.maximumQuantity ?? null,
        defaultProductCode:
          group.defaultBaseProduct?.code ||
          group.defaultVariantProduct?.code ||
          null,
        allowedProductCodes: allowedItems.map((item) => item.code),
        allowedItems,
      };
    }),
  };
}

function normalizeFixedComboRule(combo) {
  return {
    comboCode: combo.code,
    name: combo.name,
    selectionMode: "fixed",
    slots: combo.comboGroups.map((group, position) => ({
      slotKey: group.title || `slot-${position + 1}`,
      groupId: group.id == null ? null : String(group.id),
      position,
      minimumQuantity: group.minimumQuantity ?? null,
      maximumQuantity: group.maximumQuantity ?? null,
      defaultProductCode: group.defaultProductCode,
      allowedProductCodes: [group.defaultProductCode],
    })),
  };
}

function normalizeProduct(product, templateProduct) {
  return {
    code: product.code,
    name: templateProduct?.name || product.name,
    observedName:
      templateProduct && templateProduct.name !== product.name
        ? product.name
        : null,
    templateMatched: Boolean(templateProduct),
    itemType: product.itemType,
    productType: product.productType,
    preconfigured: product.preconfigured === true,
    priceCents:
      product.price?.value == null
        ? null
        : Math.round(product.price.value * 100),
    purchasable: product.purchasable === true,
    availableInStore: product.isAvailableInStore === true,
    displayedOnStore: product.isDisplayedOnStore === true,
    modifiable: product.modifiable === true,
    categories: (product.categories || []).map((category) => category.code),
    comboGroups: (product.productGroups || []).map((group) => ({
      id: group.groupID,
      title: group.title,
      minimumQuantity: group.minimumQuantity,
      maximumQuantity: group.maximumQuantity,
      defaultProductCode:
        group.defaultBaseProduct?.code ||
        group.defaultVariantProduct?.code ||
        null,
      defaultProductName:
        group.defaultBaseProduct?.name ||
        group.defaultVariantProduct?.name ||
        null,
      customizable: group.customizable === true,
      drinkSwap: group.drinkSwap === true,
      sauceSwap: group.sauceSwap === true,
    })),
  };
}

function emptyCapture() {
  return {
    version: 1,
    startedAt: new Date().toISOString(),
    updatedAt: null,
    fingerprints: [],
    responses: [],
  };
}

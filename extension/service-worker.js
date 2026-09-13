const KEY = "menuCapture";
const MENU_SNAPSHOT_KEY = "fullMenuSnapshot";
const SESSION_COMBO_RULES_KEY = "sessionComboRules";
const COMBO_RULES_URL = "data/combo-rules.json";

let comboRulesPromise;
let captureWrite = Promise.resolve();

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "menu-response") {
    queueCaptureSave(message.capture, sender.tab?.url).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === "get-capture") {
    getCaptureForPanel().then(sendResponse);
    return true;
  }
  if (message.type === "clear-capture") {
    Promise.all([
      chrome.storage.local.set({ [KEY]: emptyCapture(), [MENU_SNAPSHOT_KEY]: null }),
      chrome.storage.session.remove(SESSION_COMBO_RULES_KEY)
    ]).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === "page-context") {
    chrome.storage.local.set({ lastPage: message });
  }
  if (message.type === "crawl-configurations") {
    startConfigurationCrawl(message.productCodes).then(sendResponse);
    return true;
  }
  if (message.type === "capture-unknown-combo-rules") {
    captureUnknownComboRules().then(sendResponse);
    return true;
  }
  if (message.type === "get-session-combo-rules") {
    getSessionComboRulesForExport().then(sendResponse);
    return true;
  }
  if (message.type === "crawl-progress") {
    chrome.storage.local.set({ crawlProgress: message.progress });
  }
});

function queueCaptureSave(capture, tabUrl) {
  const save = captureWrite.then(() => saveCapture(capture, tabUrl));
  // Keep subsequent writes alive if one malformed or unavailable response fails.
  captureWrite = save.catch((error) => console.warn("Could not save menu capture.", error));
  return save;
}

async function saveCapture(capture, tabUrl) {
  let json;
  try { json = JSON.parse(capture.body); } catch { return; }
  const data = await chrome.storage.local.get([KEY, MENU_SNAPSHOT_KEY]);
  const snapshot = data[KEY] || emptyCapture();
  const fingerprint = `${capture.url}\n${capture.body.length}\n${capture.body.slice(0, 120)}`;
  if (snapshot.fingerprints.includes(fingerprint)) return;
  snapshot.fingerprints.push(fingerprint);
  snapshot.responses.push({
    url: capture.url,
    method: capture.method,
    capturedAt: capture.capturedAt,
    tabUrl,
    bytes: capture.body.length,
    json
  });
  snapshot.updatedAt = new Date().toISOString();
  const update = { [KEY]: snapshot };
  if (/\/products\/menu\//.test(capture.url) && Array.isArray(json.menuProductCategories)) {
    update[MENU_SNAPSHOT_KEY] = normalizeMenu(json, capture);
    // A new catalog can belong to a different store or menu revision. Live rules
    // are deliberately session-scoped to that catalog, never a global baseline.
    await chrome.storage.session.set({ [SESSION_COMBO_RULES_KEY]: {} });
  } else if (/\/products\/[^/]+\//.test(capture.url) && data[MENU_SNAPSHOT_KEY]?.products) {
    const menuSnapshot = data[MENU_SNAPSHOT_KEY];
    menuSnapshot.productDetails ||= {};
    menuSnapshot.productDetails[json.code] = normalizeProductDetail(json);
    if (menuSnapshot.combos.some((combo) => combo.code === json.code)) {
      await saveSessionComboRule(json, capture);
    }
    menuSnapshot.completeness.configuration = {
      status: "capturing",
      requiredProductCount: menuSnapshot.products.filter((product) => product.modifiable).length,
      capturedProductCount: Object.keys(menuSnapshot.productDetails).length
    };
    update[MENU_SNAPSHOT_KEY] = menuSnapshot;
  }
  await chrome.storage.local.set(update);
}

async function getCaptureForPanel() {
  const [data, sessionData, rules] = await Promise.all([
    chrome.storage.local.get([KEY, MENU_SNAPSHOT_KEY]),
    chrome.storage.session.get(SESSION_COMBO_RULES_KEY),
    getComboRules()
  ]);
  const menuSnapshot = data[MENU_SNAPSHOT_KEY] || null;
  return {
    capture: data[KEY] || emptyCapture(),
    menuSnapshot: menuSnapshot && addComboRuleCoverage(menuSnapshot, rules, sessionData[SESSION_COMBO_RULES_KEY] || {})
  };
}

async function startConfigurationCrawl(productCodes) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https:\/\/.*\.tacobell\.com\//.test(tab.url || "")) {
    return { ok: false, error: "Open Taco Bell's ordering site, then try again." };
  }
  await chrome.tabs.sendMessage(tab.id, { type: "crawl-configurations", productCodes });
  return { ok: true, total: productCodes.length };
}

async function captureUnknownComboRules() {
  const [data, sessionData, rules] = await Promise.all([
    chrome.storage.local.get(MENU_SNAPSHOT_KEY),
    chrome.storage.session.get(SESSION_COMBO_RULES_KEY),
    getComboRules()
  ]);
  const menuSnapshot = data[MENU_SNAPSHOT_KEY];
  if (!menuSnapshot) return { ok: false, error: "Capture a menu catalog before capturing combo rules." };
  const sessionRules = sessionData[SESSION_COMBO_RULES_KEY] || {};
  const productCodes = menuSnapshot.combos
    .map((combo) => combo.code)
    .filter((code) => !rules.combos[code] && !sessionRules[code]);
  if (!productCodes.length) return { ok: true, total: 0 };
  return startConfigurationCrawl(productCodes);
}

async function getSessionComboRulesForExport() {
  const data = await chrome.storage.session.get(SESSION_COMBO_RULES_KEY);
  const sessionRules = data[SESSION_COMBO_RULES_KEY] || {};
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    source: {
      description: "Live fallback rules. Review before merging into extension/data/combo-rules.json.",
      ruleSetVersion: "candidate"
    },
    combos: Object.fromEntries(Object.entries(sessionRules).map(([code, entry]) => [code, entry.rule]))
  };
}

function getComboRules() {
  comboRulesPromise ||= fetch(chrome.runtime.getURL(COMBO_RULES_URL))
    .then((response) => {
      if (!response.ok) throw new Error(`Could not load combo rules (${response.status}).`);
      return response.json();
    })
    .then((rules) => {
      if (rules?.schemaVersion !== 1 || !rules.combos || typeof rules.combos !== "object") {
        throw new Error("Combo rules file has an unsupported schema.");
      }
      return rules;
    })
    .catch((error) => {
      console.warn("Combo rules unavailable; all combos will use live fallback.", error);
      return { schemaVersion: 1, generatedAt: null, source: { ruleSetVersion: "unavailable" }, combos: {} };
    });
  return comboRulesPromise;
}

async function saveSessionComboRule(product, capture) {
  const rules = await getComboRules();
  if (rules.combos[product.code]) return;
  const data = await chrome.storage.session.get(SESSION_COMBO_RULES_KEY);
  const sessionRules = data[SESSION_COMBO_RULES_KEY] || {};
  sessionRules[product.code] = {
    source: "live-fallback",
    capturedAt: capture.capturedAt,
    sourceUrl: capture.url,
    rule: normalizeComboRule(product)
  };
  await chrome.storage.session.set({ [SESSION_COMBO_RULES_KEY]: sessionRules });
}

function addComboRuleCoverage(menuSnapshot, rules, sessionRules) {
  const combos = menuSnapshot.combos.map((combo) => {
    const source = sessionRules[combo.code] ? "session" : rules.combos[combo.code] ? "baseline" : "missing";
    return { ...combo, comboRuleSource: source };
  });
  const counts = combos.reduce((result, combo) => {
    result[combo.comboRuleSource] += 1;
    return result;
  }, { baseline: 0, session: 0, missing: 0 });
  return { ...menuSnapshot, combos, comboRuleCoverage: { ...counts, baselineVersion: rules.source?.ruleSetVersion || null } };
}

function normalizeMenu(menu, capture) {
  const productsByCode = new Map();
  const categories = menu.menuProductCategories.map((category) => {
    const productCodes = (category.products || []).map((product) => {
      if (!productsByCode.has(product.code)) productsByCode.set(product.code, normalizeProduct(product));
      return product.code;
    });
    return { code: category.code, name: category.name, productCodes };
  });
  const products = [...productsByCode.values()];
  const combos = products.filter((product) => product.itemType === "ComboProduct");
  return {
    version: 1,
    sourceUrl: capture.url,
    capturedAt: capture.capturedAt,
    categories,
    products,
    combos,
    completeness: {
      catalog: "complete",
      categoryCount: categories.length,
      uniqueProductCount: products.length,
      missingPricedProducts: products.filter((product) => product.priceCents === null).map((product) => product.code),
      configuration: {
        status: "not-started",
        requiredProductCount: products.filter((product) => product.modifiable).length,
        capturedProductCount: 0
      }
    }
  };
}

function normalizeProductDetail(product) {
  const optionGroups = Object.entries(product.customizationOptions || {}).map(([name, options]) => ({
    name,
    options: (Array.isArray(options) ? options : []).filter((option) => typeof option === "object").map((option) => ({
      code: option.code,
      name: option.name,
      variants: (option.variantOptions || []).map((variant) => ({
        code: variant.code,
        name: variant.name,
        modifierType: variant.modifierType,
        priceCents: variant.priceData?.value == null ? null : Math.round(variant.priceData.value * 100),
        availableInStore: variant.availableInStore === true
      }))
    }))
  }));
  return {
    code: product.code,
    name: product.name,
    optionGroups,
    comboRule: Array.isArray(product.productGroups) ? normalizeComboRule(product) : null
  };
}

function normalizeComboRule(product) {
  return {
    comboCode: product.code,
    name: product.name,
    slots: (product.productGroups || []).map((group, position) => {
      const allowedItems = (group.swapList || []).filter((item) => item && typeof item === "object").map((item) => ({
        code: item.code,
        name: item.name,
        priceCents: item.price?.value == null ? null : Math.round(item.price.value * 100),
        availableInStore: item.isAvailableInStore === true,
        purchasable: item.purchasable === true,
        displayedOnStore: item.isDisplayedOnStore === true
      }));
      return {
        slotKey: group.title || `slot-${position + 1}`,
        groupId: group.groupID == null ? null : String(group.groupID),
        position,
        minimumQuantity: group.minimumQuantity ?? null,
        maximumQuantity: group.maximumQuantity ?? null,
        defaultProductCode: group.defaultBaseProduct?.code || group.defaultVariantProduct?.code || null,
        allowedProductCodes: allowedItems.map((item) => item.code),
        allowedItems
      };
    })
  };
}

function normalizeProduct(product) {
  return {
    code: product.code,
    name: product.name,
    itemType: product.itemType,
    productType: product.productType,
    priceCents: product.price?.value == null ? null : Math.round(product.price.value * 100),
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
      defaultProductCode: group.defaultBaseProduct?.code || group.defaultVariantProduct?.code || null,
      defaultProductName: group.defaultBaseProduct?.name || group.defaultVariantProduct?.name || null,
      customizable: group.customizable === true,
      drinkSwap: group.drinkSwap === true,
      sauceSwap: group.sauceSwap === true
    }))
  };
}

function emptyCapture() {
  return { version: 1, startedAt: new Date().toISOString(), updatedAt: null, fingerprints: [], responses: [] };
}

const KEY = "menuCapture";
const MENU_SNAPSHOT_KEY = "fullMenuSnapshot";

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "menu-response") {
    saveCapture(message.capture, sender.tab?.url).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === "get-capture") {
    chrome.storage.local.get([KEY, MENU_SNAPSHOT_KEY]).then((data) => sendResponse({
      capture: data[KEY] || emptyCapture(),
      menuSnapshot: data[MENU_SNAPSHOT_KEY] || null
    }));
    return true;
  }
  if (message.type === "clear-capture") {
    chrome.storage.local.set({ [KEY]: emptyCapture(), [MENU_SNAPSHOT_KEY]: null }).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === "page-context") {
    chrome.storage.local.set({ lastPage: message });
  }
  if (message.type === "crawl-configurations") {
    startConfigurationCrawl(message.productCodes).then(sendResponse);
    return true;
  }
  if (message.type === "crawl-progress") {
    chrome.storage.local.set({ crawlProgress: message.progress });
  }
});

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
  } else if (/\/products\/[^/]+\//.test(capture.url) && data[MENU_SNAPSHOT_KEY]?.products) {
    const menuSnapshot = data[MENU_SNAPSHOT_KEY];
    menuSnapshot.productDetails ||= {};
    menuSnapshot.productDetails[json.code] = normalizeProductDetail(json);
    menuSnapshot.completeness.configuration = {
      status: "capturing",
      requiredProductCount: menuSnapshot.products.filter((product) => product.modifiable).length,
      capturedProductCount: Object.keys(menuSnapshot.productDetails).length
    };
    update[MENU_SNAPSHOT_KEY] = menuSnapshot;
  }
  await chrome.storage.local.set(update);
}

async function startConfigurationCrawl(productCodes) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https:\/\/.*\.tacobell\.com\//.test(tab.url || "")) {
    return { ok: false, error: "Open Taco Bell's ordering site, then try again." };
  }
  await chrome.tabs.sendMessage(tab.id, { type: "crawl-configurations", productCodes });
  return { ok: true, total: productCodes.length };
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
  return { code: product.code, name: product.name, optionGroups };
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

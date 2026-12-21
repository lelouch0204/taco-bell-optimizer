import {
  OPTIMIZER_SCHEMA_VERSION,
  createOptimizerInput,
  itemId,
  modifierId,
  offerId,
} from "./schema.js";

const RESTAURANT = "taco-bell";

// This adapter is the only place where Taco Bell product codes, product-detail
// option groups, and combo-rule payloads are interpreted for optimization.
export const tacoBellAdapter = Object.freeze({
  restaurant: RESTAURANT,
  normalizeMenu: normalizeTacoBellMenu,
  normalizeCart: normalizeTacoBellCart,
  createInput(menuSnapshot, cartSnapshot, comboRules, liveComboPricing = {}) {
    const menu = normalizeTacoBellMenu(
      menuSnapshot,
      comboRules,
      liveComboPricing
    );
    const cart = normalizeTacoBellCart(cartSnapshot, menu);
    return createOptimizerInput(menu, cart);
  },
});

export function normalizeTacoBellMenu(
  menuSnapshot,
  comboRules = { combos: {} },
  liveComboPricing = {}
) {
  if (!Array.isArray(menuSnapshot?.products))
    throw new TypeError("Taco Bell menu snapshot has no products array.");

  const items = {};
  const productsByCode = new Map(
    menuSnapshot.products.map((product) => [String(product.code), product])
  );
  // Bundled combo rules contain stable item identities, but deliberately omit
  // store-specific availability. Fill that part from this store's catalog.
  // Taco Bell occasionally uses a `Main` suffix in a rule but not the catalog
  // (or vice versa), hence the adapter-local equivalence check.
  const productForCode = (code) =>
    productsByCode.get(String(code)) ||
    menuSnapshot.products.find((product) =>
      tacoBellCodesMatch(product.code, code)
    ) ||
    null;
  const combosByCode = new Set(
    (menuSnapshot.combos || []).map((combo) => String(combo.code))
  );
  const itemFor = (code, fallback = {}) =>
    ensureItem(
      items,
      productsByCode.get(String(code)),
      code,
      fallback,
      menuSnapshot
    );

  for (const product of menuSnapshot.products) itemFor(product.code);

  const offers = {};
  for (const product of menuSnapshot.products) {
    const sourceId = String(product.code);
    const isCombo =
      combosByCode.has(sourceId) ||
      product.itemType === "ComboProduct" ||
      product.productType === "Combo";
    const id = offerId(RESTAURANT, sourceId);
    if (!isCombo) {
      offers[id] = {
        id,
        sourceId,
        name: product.name,
        kind: "standalone",
        priceCents: integerOrNull(product.priceCents),
        available: product.availableInStore === true,
        purchasable: product.purchasable === true,
        configurationStatus: "not-applicable",
        fulfillment: {
          fixedItems: [{ itemId: itemFor(sourceId), quantity: 1 }],
          slots: [],
        },
      };
      continue;
    }

    const pricing =
      liveComboPricing[sourceId] || liveDetailPricing(product, menuSnapshot);
    const rule = comboRuleFor(product, menuSnapshot, comboRules, pricing);
    const slots =
      rule?.slots?.map((slot, position) =>
        normalizeComboSlot(
          slot,
          position,
          itemFor,
          productForCode,
          pricing ? "live" : "static",
          rule?.selectionMode || null,
          product.availableInStore === true,
          product.purchasable === true
        )
      ) || [];
    offers[id] = {
      id,
      sourceId,
      name: product.name,
      kind: "combo",
      priceCents: integerOrNull(product.priceCents),
      available: product.availableInStore === true,
      purchasable: product.purchasable === true,
      configurationStatus: rule ? "verified" : "unverified",
      pricingStatus:
        pricing || rule?.selectionMode === "fixed" ? "live" : "incomplete",
      selectionMode: rule?.selectionMode || null,
      fulfillment: { fixedItems: [], slots },
    };
  }

  return {
    schemaVersion: OPTIMIZER_SCHEMA_VERSION,
    restaurant: RESTAURANT,
    store: menuSnapshot.store || null,
    collectedAt: menuSnapshot.capturedAt || null,
    source: {
      menuSnapshotVersion: menuSnapshot.version ?? null,
      sourceUrl: menuSnapshot.sourceUrl || null,
    },
    items,
    offers,
  };
}

export function normalizeTacoBellCart(cartSnapshot, menu) {
  const blockers = cartBlockers(cartSnapshot, menu);
  const demands = [];
  if (!blockers.length) {
    for (const line of cartSnapshot.lines || []) {
      const rootOffer =
        menu.offers[offerId(RESTAURANT, line.productCode || "")];
      if (!rootOffer) {
        blockers.push(
          `Cart line ${line.lineKey || "(unknown)"} has no matching menu offer.`
        );
        continue;
      }
      if (rootOffer.kind === "combo") {
        appendComboDemands(
          line.items,
          line.quantity,
          line,
          rootOffer,
          menu,
          demands,
          blockers,
          []
        );
        if ((line.modifiers || []).length)
          blockers.push(
            `Combo ${line.name} has top-level modifiers that are not yet modeled.`
          );
      } else {
        appendDemand(
          line,
          line.quantity,
          line,
          null,
          menu,
          demands,
          blockers,
          []
        );
      }
    }
  }
  return {
    schemaVersion: OPTIMIZER_SCHEMA_VERSION,
    restaurant: RESTAURANT,
    store: cartSnapshot?.store || menu.store || null,
    capturedAt: cartSnapshot?.capturedAt || null,
    status: blockers.length ? "blocked" : "ready",
    blockers,
    demands,
  };
}

function ensureItem(items, product, sourceCode, fallback, menuSnapshot) {
  const sourceId = String(sourceCode);
  const id = itemId(RESTAURANT, sourceId);
  const existing = items[id];
  const name = product?.name || fallback.name || `Taco Bell item ${sourceId}`;
  if (!existing) {
    items[id] = {
      id,
      sourceId,
      name,
      modifierCapabilities: modifierCapabilities(
        product,
        sourceId,
        menuSnapshot
      ),
    };
  } else if (existing.name.startsWith("Taco Bell item ") && fallback.name) {
    existing.name = fallback.name;
  }
  return id;
}

function modifierCapabilities(product, sourceId, menuSnapshot) {
  const detailKey = String(product?.code ?? sourceId);
  const parentCode =
    product?.parentCode == null ? null : String(product.parentCode);
  const detail =
    menuSnapshot.productDetails?.[detailKey] ||
    menuSnapshot.productDetails?.[String(sourceId).replace(/Main$/, "")] ||
    (parentCode
      ? menuSnapshot.productDetails?.[parentCode] ||
        menuSnapshot.productDetails?.[parentCode.replace(/Main$/, "")]
      : null);
  const capabilities = [];
  for (const group of detail?.optionGroups || []) {
    for (const option of group.options || []) {
      const variants = option.variants?.length ? option.variants : [option];
      for (const variant of variants) {
        if (variant?.code == null) continue;
        capabilities.push({
          id: modifierId(
            RESTAURANT,
            sourceId,
            group.name,
            String(variant.code)
          ),
          sourceId: String(variant.code),
          name:
            variant.name || option.name || `Taco Bell modifier ${variant.code}`,
          optionGroup: group.name,
          modifierType: variant.modifierType || null,
          priceCents: integerOrNull(variant.priceCents),
          available:
            variant.availableInStore === true
              ? true
              : variant.availableInStore === false
                ? false
                : null,
        });
      }
    }
  }
  return capabilities;
}

function liveDetailPricing(product, menuSnapshot) {
  const storeId = menuSnapshot?.store?.id || null;
  if (!storeId) return null;
  const detail = menuSnapshot.productDetails?.[String(product.code)];
  if (
    detail?.source === "live" &&
    detail.storeId === storeId &&
    detail.comboRule
  ) {
    return {
      storeId,
      rule: detail.comboRule,
    };
  }
  return null;
}

function comboRuleFor(product, menuSnapshot, comboRules, pricing) {
  if (pricing?.rule) return pricing.rule;
  const liveRule =
    menuSnapshot.productDetails?.[String(product.code)]?.comboRule;
  if (liveRule) return liveRule;
  const bundledRule = comboRules?.combos?.[String(product.code)];
  if (bundledRule) return bundledRule;
  if (
    product.preconfigured === true &&
    (product.comboGroups || []).length &&
    product.comboGroups.every(
      (group) => group.customizable === false && group.defaultProductCode
    )
  ) {
    return {
      selectionMode: "fixed",
      slots: product.comboGroups.map((group, position) => ({
        slotKey: group.title || `slot-${position + 1}`,
        groupId: group.id == null ? null : String(group.id),
        position,
        minimumQuantity: group.minimumQuantity,
        maximumQuantity: group.maximumQuantity,
        defaultProductCode: group.defaultProductCode,
        allowedProductCodes: [group.defaultProductCode],
      })),
    };
  }
  return null;
}

function normalizeComboSlot(
  slot,
  position,
  itemFor,
  productForCode,
  pricingSource,
  selectionMode,
  parentAvailable,
  parentPurchasable
) {
  const rawChoices =
    Array.isArray(slot.allowedItems) && slot.allowedItems.length
      ? slot.allowedItems
      : (slot.allowedProductCodes || []).map((code) => ({ code }));
  const defaultCode =
    slot.defaultProductCode == null ? null : String(slot.defaultProductCode);
  const choices = rawChoices
    .filter((choice) => choice?.code != null)
    .map((choice) =>
      normalizeSlotChoice(
        choice,
        itemFor,
        productForCode,
        pricingSource,
        tacoBellCodesMatch(choice.code, defaultCode),
        selectionMode,
        parentAvailable,
        parentPurchasable
      )
    );
  if (
    defaultCode &&
    !choices.some((choice) =>
      tacoBellCodesMatch(choice.sourceId, defaultCode)
    ) &&
    (!choices.length ||
      selectionMode === "fixed" ||
      Boolean(productForCode(defaultCode)))
  ) {
    choices.push(
      normalizeSlotChoice(
        { code: defaultCode },
        itemFor,
        productForCode,
        pricingSource,
        true,
        selectionMode,
        parentAvailable,
        parentPurchasable
      )
    );
  }
  return {
    id: `${slot.groupId ?? "slot"}:${slot.position ?? position}`,
    sourceGroupId: slot.groupId == null ? null : String(slot.groupId),
    name: slot.slotKey || `slot-${position + 1}`,
    position: Number.isInteger(slot.position) ? slot.position : position,
    minimumQuantity: integerOrNull(slot.minimumQuantity),
    maximumQuantity: integerOrNull(slot.maximumQuantity),
    defaultItemId: defaultCode ? itemFor(defaultCode) : null,
    choices,
  };
}

function normalizeSlotChoice(
  choice,
  itemFor,
  productForCode,
  pricingSource,
  isInsertedDefault,
  selectionMode,
  parentAvailable,
  parentPurchasable
) {
  const sourceId = String(choice.code);
  const catalogProduct = productForCode(sourceId);
  const fixedFallback =
    selectionMode === "fixed" &&
    choice.availableInStore == null &&
    !catalogProduct;
  return {
    itemId: itemFor(sourceId, { name: stringOrNull(choice.name) }),
    sourceId,
    name: stringOrNull(choice.name) || catalogProduct?.name || null,
    // Detail payload fields win when present. A reviewed static rule has no
    // such fields, in which case the current catalog is the authoritative
    // availability/purchasability overlay.
    available: fixedFallback
      ? parentAvailable
      : booleanOrNull(choice.availableInStore, catalogProduct?.availableInStore),
    purchasable: fixedFallback
      ? parentPurchasable
      : booleanOrNull(choice.purchasable, catalogProduct?.purchasable),
    // A combo detail response represents an included choice with an omitted
    // price. Static rules cannot make that claim for non-default swaps.
    surchargeCents: Number.isInteger(choice.priceCents)
      ? choice.priceCents
      : pricingSource === "live" || isInsertedDefault
        ? 0
        : null,
    isGroupDefault: choice.groupDefaultItem === true,
  };
}

function cartBlockers(cartSnapshot, menu) {
  if (!cartSnapshot) return ["Read the cart before optimizing."];
  if (cartSnapshot.status !== "ready") {
    return [
      cartSnapshot.optimizationBlockedReason ||
        `Cart is not ready for optimization (${cartSnapshot.status || "unknown"}).`,
    ];
  }
  if (!menu.store?.id || !cartSnapshot.store?.id)
    return ["Select a store and capture its menu before optimizing."];
  if (menu.store.id !== cartSnapshot.store.id)
    return ["The cart and normalized menu belong to different stores."];
  return [];
}

function appendComboDemands(
  components,
  parentQuantity,
  line,
  comboOffer,
  menu,
  demands,
  blockers,
  path
) {
  for (const [position, component] of (components || []).entries()) {
    const componentPath = [...path, position];
    const slot = comboSlot(
      comboOffer,
      component.groupCode,
      component.productCode,
      componentPath
    );
    if (!slot) {
      blockers.push(
        `Combo ${line.name} has a component that does not match a verified combo slot.`
      );
      continue;
    }
    appendDemand(
      component,
      multiplyQuantity(parentQuantity, component.quantity),
      line,
      slot,
      menu,
      demands,
      blockers,
      componentPath
    );
    if ((component.items || []).length) {
      appendComboDemands(
        component.items,
        multiplyQuantity(parentQuantity, component.quantity),
        line,
        comboOffer,
        menu,
        demands,
        blockers,
        componentPath
      );
    }
  }
}

function comboSlot(comboOffer, groupCode, productCode, path) {
  const candidates = comboOffer.fulfillment.slots.filter(
    (slot) => slot.sourceGroupId === String(groupCode)
  );
  const compatible = candidates.filter((slot) =>
    slot.choices.some((choice) =>
      tacoBellCodesMatch(choice.sourceId, productCode)
    )
  );
  // A group can occur multiple times (party packs). The cart's position is not
  // always enough to identify which duplicate slot it occupied, so retain a
  // deterministic compatible slot and the component path as provenance.
  const pathPosition = path[path.length - 1] || 0;
  const slot =
    compatible[Math.min(pathPosition, compatible.length - 1)] || compatible[0];
  return slot || null;
}

function appendDemand(
  component,
  quantity,
  line,
  slot,
  menu,
  demands,
  blockers,
  path
) {
  const sourceId =
    component?.productCode == null ? null : String(component.productCode);
  const item = sourceId ? itemForCartCode(menu, sourceId) : null;
  if (!item || !Number.isInteger(quantity) || quantity < 1) {
    blockers.push(
      `Cart selection in ${line.name} cannot be represented as a menu demand.`
    );
    return;
  }
  const modifiers = normalizeDemandModifiers(
    component.modifiers,
    item,
    quantity,
    blockers,
    line.name
  );
  demands.push({
    id: `cart-demand:${line.lineKey || "unknown"}:${path.join(".") || "root"}`,
    itemId: item.id,
    name: item.name,
    quantity,
    modifiers,
    provenance: {
      cartLineKey: line.lineKey || null,
      requestedFromOfferId: offerId(RESTAURANT, String(line.productCode)),
      comboSlotId: slot?.id || null,
      comboSourceGroupId: slot?.sourceGroupId || null,
    },
  });
}

function normalizeDemandModifiers(
  modifiers,
  item,
  parentQuantity,
  blockers,
  lineName
) {
  return (modifiers || [])
    .map((modifier) => {
      const sourceId =
        modifier?.productCode == null ? null : String(modifier.productCode);
      const capability = item.modifierCapabilities.find(
        (entry) =>
          entry.sourceId === sourceId &&
          entry.optionGroup === modifier.optionGroup
      );
      if (!capability) {
        blockers.push(
          `Modifier ${modifier?.name || sourceId || "(unknown)"} on ${lineName} cannot be verified.`
        );
        return null;
      }
      return {
        modifierId: capability.id,
        sourceId: capability.sourceId,
        name: capability.name,
        optionGroup: capability.optionGroup,
        modifierType: capability.modifierType,
        unitPriceCents: capability.priceCents,
        quantity: multiplyQuantity(parentQuantity, modifier.quantity),
      };
    })
    .filter(Boolean);
}

// Taco Bell uses both `1234` and `1234Main` for the same drink/configuration
// identity in observed catalog, detail, and cart payloads. This verified rule
// belongs in the Taco Bell adapter, never in the restaurant-neutral schema.
function tacoBellCodesMatch(left, right) {
  return (
    left != null &&
    right != null &&
    String(left).replace(/Main$/, "") === String(right).replace(/Main$/, "")
  );
}

function itemForCartCode(menu, sourceId) {
  const direct = menu.items[itemId(RESTAURANT, sourceId)];
  if (direct) return direct;
  return (
    Object.values(menu.items).find((item) =>
      tacoBellCodesMatch(item.sourceId, sourceId)
    ) || null
  );
}

function integerOrNull(value) {
  return Number.isInteger(value) ? value : null;
}

function multiplyQuantity(left, right) {
  return Number.isInteger(left) &&
    left > 0 &&
    Number.isInteger(right) &&
    right > 0
    ? left * right
    : null;
}

function stringOrNull(value) {
  return typeof value === "string" && value ? value : null;
}

function booleanOrNull(primary, fallback) {
  if (primary === true || primary === false) return primary;
  if (fallback === true || fallback === false) return fallback;
  return null;
}

// Restaurant-neutral optimizer model. This module intentionally has no Chrome
// APIs and no Taco Bell concepts, so the solver can consume it for any menu.

import {
  isNonEmptyString,
  isObjectMap,
  validateOptimizerMenuEnvelope,
} from "./validators.js";

export const OPTIMIZER_SCHEMA_VERSION = 1;

/**
 * Canonical identifiers are namespaced by restaurant so raw product codes from
 * two restaurants can never be compared accidentally.
 */
export function canonicalId(restaurant, kind, sourceId) {
  if (
    !isNonEmptyString(restaurant) ||
    !isNonEmptyString(kind) ||
    sourceId == null ||
    !isNonEmptyString(String(sourceId))
  ) {
    throw new TypeError(
      "Canonical identifiers require restaurant, kind, and source ID."
    );
  }
  return `${restaurant}:${kind}:${sourceId}`;
}

export function itemId(restaurant, sourceId) {
  return canonicalId(restaurant, "item", String(sourceId));
}

export function offerId(restaurant, sourceId) {
  return canonicalId(restaurant, "offer", String(sourceId));
}

export function modifierId(
  restaurant,
  itemSourceId,
  optionGroup,
  modifierSourceId
) {
  return canonicalId(
    restaurant,
    "modifier",
    `${itemSourceId}:${optionGroup}:${modifierSourceId}`
  );
}

/**
 * OptimizerMenu is JSON-serializable and contains only normalized menu data:
 *
 * {
 *   schemaVersion, restaurant, store, collectedAt,
 *   items: Record<ItemId, { id, sourceId, name, modifierCapabilities }>,
 *   offers: Record<OfferId, {
 *     id, sourceId, name, kind, priceCents, available, purchasable,
 *     fulfillment: {
 *       fixedItems: [{ itemId, quantity }],
 *       slots: [{ id, minimumQuantity, maximumQuantity, choices }]
 *     }
 *   }>
 * }
 *
 * A slot choice is `{ itemId, sourceId, name, available, purchasable,
 * priceCents }`. `priceCents` is retained as reported by a restaurant; it is
 * not assumed to be a surcharge until that restaurant's adapter confirms it.
 */

/**
 * OptimizerCart is JSON-serializable:
 *
 * {
 *   schemaVersion, restaurant, store, capturedAt, status, blockers,
 *   demands: [{ id, itemId, name, quantity, modifiers, provenance }]
 * }
 *
 * A demand describes requested food, rather than the restaurant's original
 * cart-line structure. `provenance` preserves the source line and combo slot
 * used to create it, so a result can later explain its substitutions.
 */

export function validateOptimizerMenu(menu) {
  const errors = validateOptimizerMenuEnvelope(menu, OPTIMIZER_SCHEMA_VERSION);
  if (
    !isObjectMap(menu) ||
    !isObjectMap(menu.items) ||
    !isObjectMap(menu.offers)
  )
    return errors;

  for (const [id, item] of Object.entries(menu.items || {})) {
    if (
      item?.id !== id ||
      !isNonEmptyString(item?.sourceId) ||
      !isNonEmptyString(item?.name)
    ) {
      errors.push(`Invalid item ${id}.`);
    }
  }
  for (const [id, offer] of Object.entries(menu.offers || {})) {
    if (
      offer?.id !== id ||
      !isNonEmptyString(offer?.sourceId) ||
      !isNonEmptyString(offer?.name)
    ) {
      errors.push(`Invalid offer ${id}.`);
      continue;
    }
    if (!["standalone", "combo"].includes(offer.kind))
      errors.push(`Offer ${id} has an unsupported kind.`);
    if (
      offer.priceCents !== null &&
      (!Number.isInteger(offer.priceCents) || offer.priceCents < 0)
    ) {
      errors.push(`Offer ${id} has an invalid price.`);
    }
    const fulfillment = offer.fulfillment;
    if (
      !fulfillment ||
      !Array.isArray(fulfillment.fixedItems) ||
      !Array.isArray(fulfillment.slots)
    ) {
      errors.push(`Offer ${id} has invalid fulfillment data.`);
    }
  }
  return errors;
}

export function validateOptimizerCart(cart, menu) {
  const errors = [];
  if (!cart || typeof cart !== "object") return ["Cart is not an object."];
  if (cart.schemaVersion !== OPTIMIZER_SCHEMA_VERSION)
    errors.push("Unsupported optimizer cart schema version.");
  if (cart.restaurant !== menu?.restaurant)
    errors.push("Cart and menu restaurants do not match.");
  if (!Array.isArray(cart.demands))
    errors.push("Cart demands must be an array.");
  for (const demand of cart.demands || []) {
    if (
      !isNonEmptyString(demand?.id) ||
      !menu?.items?.[demand.itemId] ||
      !Number.isInteger(demand.quantity) ||
      demand.quantity < 1
    ) {
      errors.push(`Invalid cart demand ${demand?.id || "(unknown)"}.`);
    }
  }
  return errors;
}

export function createOptimizerInput(menu, cart) {
  const errors = [
    ...validateOptimizerMenu(menu),
    ...validateOptimizerCart(cart, menu),
  ];
  return {
    ok: errors.length === 0 && cart.status === "ready",
    errors,
    menu,
    cart,
  };
}

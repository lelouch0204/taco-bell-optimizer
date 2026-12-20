import { validateOptimizerMenu } from "./schema.js";

/**
 * Builds the derived lookup structure used by candidate generation:
 *
 *   item ID     -> standalone offers and combo-slot choices that supply it
 *   modifier ID -> those same paths when the parent item supports the modifier
 *
 * The index is restaurant-neutral. Restaurant adapters supply the normalized
 * menu, including item identities, modifier capabilities, and combo slots.
 */
export function buildReverseIndex(menu) {
  const errors = validateOptimizerMenu(menu);
  if (errors.length)
    throw new TypeError(
      `Cannot index an invalid optimizer menu: ${errors.join(" ")}`
    );

  const byItem = {};
  for (const offer of Object.values(menu.offers)) {
    for (const fulfillment of offer.fulfillment.fixedItems) {
      addItemPath(
        byItem,
        fulfillment.itemId,
        fixedFulfillmentPath(offer, fulfillment)
      );
    }
    for (const slot of offer.fulfillment.slots) {
      for (const choice of slot.choices) {
        addItemPath(byItem, choice.itemId, comboSlotPath(offer, slot, choice));
      }
    }
  }

  const byModifier = {};
  for (const item of Object.values(menu.items)) {
    const parentPaths = byItem[item.id] || [];
    for (const modifier of item.modifierCapabilities || []) {
      byModifier[modifier.id] = parentPaths.map((path) =>
        pathWithModifier(path, modifier)
      );
    }
  }

  return {
    schemaVersion: menu.schemaVersion,
    restaurant: menu.restaurant,
    menuStoreId: menu.store?.id || null,
    menuCollectedAt: menu.collectedAt || null,
    byItem,
    byModifier,
  };
}

// Candidate generation will normally use this rather than inspecting the
// complete index. Keeping blocked paths in the index makes its decisions
// explainable: an unavailable product is visible but never a candidate.
export function eligiblePathsForItem(index, itemId) {
  return (index?.byItem?.[itemId] || []).filter(
    (path) => path.eligibility.eligible
  );
}

export function eligiblePathsForModifier(index, modifierId) {
  return (index?.byModifier?.[modifierId] || []).filter(
    (path) => path.eligibility.eligible
  );
}

function fixedFulfillmentPath(offer, fulfillment) {
  return {
    kind: "fixed-fulfillment",
    offerId: offer.id,
    offerName: offer.name,
    itemId: fulfillment.itemId,
    quantity: fulfillment.quantity,
    eligibility: eligibilityFor(offer),
  };
}

function comboSlotPath(offer, slot, choice) {
  return {
    kind: "combo-slot-choice",
    offerId: offer.id,
    offerName: offer.name,
    itemId: choice.itemId,
    slotId: slot.id,
    slotName: slot.name,
    sourceGroupId: slot.sourceGroupId,
    minimumQuantity: slot.minimumQuantity,
    maximumQuantity: slot.maximumQuantity,
    choiceSourceId: choice.sourceId,
    choiceName: choice.name,
    eligibility: eligibilityFor(offer, choice),
  };
}

function pathWithModifier(path, modifier) {
  const modifierEligibility = eligibilityForModifier(modifier);
  return {
    ...path,
    modifier: {
      id: modifier.id,
      sourceId: modifier.sourceId,
      name: modifier.name,
      optionGroup: modifier.optionGroup,
      modifierType: modifier.modifierType,
      priceCents: modifier.priceCents,
    },
    eligibility: {
      eligible: path.eligibility.eligible && modifierEligibility.eligible,
      reasons: [...path.eligibility.reasons, ...modifierEligibility.reasons],
    },
  };
}

function eligibilityFor(offer, choice = null) {
  const reasons = [];
  if (offer.available !== true) reasons.push("offer-unavailable");
  if (offer.purchasable !== true) reasons.push("offer-not-purchasable");
  if (!Number.isInteger(offer.priceCents)) reasons.push("offer-price-unknown");
  if (offer.kind === "combo" && offer.configurationStatus !== "verified")
    reasons.push("combo-configuration-unverified");
  if (choice?.available !== undefined && choice.available !== true)
    reasons.push(
      choice.available === false
        ? "slot-choice-unavailable"
        : "slot-choice-availability-unknown"
    );
  if (choice?.purchasable !== undefined && choice.purchasable !== true)
    reasons.push(
      choice.purchasable === false
        ? "slot-choice-not-purchasable"
        : "slot-choice-purchasability-unknown"
    );
  return { eligible: reasons.length === 0, reasons };
}

function eligibilityForModifier(modifier) {
  if (modifier.available === true) return { eligible: true, reasons: [] };
  return {
    eligible: false,
    reasons: [
      modifier.available === false
        ? "modifier-unavailable"
        : "modifier-availability-unknown",
    ],
  };
}

function addItemPath(byItem, itemId, path) {
  (byItem[itemId] ||= []).push(path);
}

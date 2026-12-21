import { validateOptimizerCart, validateOptimizerMenu } from "./schema.js";
import { buildReverseIndex, eligiblePathsForItem } from "./reverse-index.js";

const MAX_CONFIGURATIONS_PER_COMBO = 4096;

/**
 * Produces only offers/configurations that can fulfill at least one current
 * cart demand. It does not solve the cart: each `demandMatches` entry is a
 * possible fulfillment, which the later solver must allocate exactly once.
 */
export function generateCartCandidates(
  menu,
  cart,
  index = buildReverseIndex(menu)
) {
  const errors = [
    ...validateOptimizerMenu(menu),
    ...validateOptimizerCart(cart, menu),
  ];
  if (errors.length)
    throw new TypeError(`Cannot generate candidates: ${errors.join(" ")}`);

  const blockers = generationBlockers(menu, cart, index);
  if (blockers.length) return emptyResult(menu, cart, blockers);

  const matchesByDemandId = new Map(
    cart.demands.map((demand) => [
      demand.id,
      eligiblePathsForDemand(index, demand),
    ])
  );
  const candidates = [
    ...standaloneCandidates(menu, cart.demands, matchesByDemandId),
    ...comboCandidates(menu, cart.demands, matchesByDemandId),
  ].sort(
    (left, right) =>
      sortablePrice(left.price) - sortablePrice(right.price) ||
      left.id.localeCompare(right.id)
  );

  const coveredDemandIds = new Set(
    candidates.flatMap((candidate) =>
      candidate.demandMatches.map((match) => match.demandId)
    )
  );
  return {
    schemaVersion: menu.schemaVersion,
    restaurant: menu.restaurant,
    status: "ready",
    blockers: [],
    candidates,
    uncoveredDemandIds: cart.demands
      .filter((demand) => !coveredDemandIds.has(demand.id))
      .map((demand) => demand.id),
    generationLimits: {
      maxConfigurationsPerCombo: MAX_CONFIGURATIONS_PER_COMBO,
    },
  };
}

function standaloneCandidates(menu, demands, matchesByDemandId) {
  const candidates = new Map();
  for (const demand of demands) {
    for (const path of matchesByDemandId.get(demand.id) || []) {
      if (path.kind !== "fixed-fulfillment") continue;
      const offer = menu.offers[path.offerId];
      const candidate = candidates.get(path.offerId) || {
        id: `candidate:${path.offerId}`,
        kind: "standalone-offer",
        offerId: path.offerId,
        offerName: offer.name,
        price: candidatePrice(offer, [], []),
        selections: [],
        fulfillments: offer.fulfillment.fixedItems.map((item) => ({ ...item })),
        demandMatches: [],
      };
      addDemandMatch(
        candidate.demandMatches,
        demand,
        path.quantity,
        pathKey(path)
      );
      candidate.price = candidatePrice(offer, candidate.demandMatches, []);
      candidates.set(path.offerId, candidate);
    }
  }
  return [...candidates.values()];
}

function comboCandidates(menu, demands, matchesByDemandId) {
  const result = [];
  for (const offer of Object.values(menu.offers)) {
    if (offer.kind !== "combo" || offer.configurationStatus !== "verified")
      continue;
    const pathsBySelection = relevantComboPaths(
      offer,
      demands,
      matchesByDemandId
    );
    if (!pathsBySelection.size) continue;

    const generated = generateConfigurations(offer, pathsBySelection);
    for (const configuration of generated.configurations) {
      const matches = configuration.selections.flatMap(
        (selection) => selection.demandMatches
      );
      if (!matches.length) continue;
      result.push({
        id: `candidate:${offer.id}:${configuration.key}`,
        kind: "combo-configuration",
        offerId: offer.id,
        offerName: offer.name,
        price: candidatePrice(offer, matches, configuration.selections),
        selections: configuration.selections.map(
          ({ demandMatches, ...selection }) => selection
        ),
        fulfillments: configuration.selections
          .filter((selection) => selection.quantity > 0)
          .map((selection) => ({
            itemId: selection.itemId,
            quantity: selection.quantity,
            slotId: selection.slotId,
          })),
        demandMatches: matches,
        generationLimited: generated.limited,
      });
    }
  }
  return result;
}

function relevantComboPaths(offer, demands, matchesByDemandId) {
  const paths = new Map();
  for (const demand of demands) {
    for (const path of matchesByDemandId.get(demand.id) || []) {
      if (path.kind !== "combo-slot-choice" || path.offerId !== offer.id)
        continue;
      const key = `${path.slotId}\n${path.choiceSourceId}`;
      const entry = paths.get(key) || { path, demands: [] };
      entry.demands.push(demand);
      paths.set(key, entry);
    }
  }
  return paths;
}

function generateConfigurations(offer, pathsBySelection) {
  const optionSets = [];
  for (const slot of offer.fulfillment.slots) {
    const options = optionsForSlot(slot, pathsBySelection);
    if (!options.length) return { configurations: [], limited: false };
    optionSets.push(options);
  }

  const configurations = [];
  let limited = false;
  const visit = (slotPosition, selections) => {
    if (configurations.length >= MAX_CONFIGURATIONS_PER_COMBO) {
      limited = true;
      return;
    }
    if (slotPosition === optionSets.length) {
      // A combo with only defaults has no relation to the cart and is omitted.
      if (selections.some((selection) => selection.demandMatches.length)) {
        configurations.push({
          key: selections
            .map(
              (selection) =>
                `${selection.slotId}=${selection.choiceSourceId || "none"}`
            )
            .join(";"),
          selections,
        });
      }
      return;
    }
    for (const option of optionSets[slotPosition]) {
      visit(slotPosition + 1, [...selections, option]);
      if (limited) return;
    }
  };
  visit(0, []);
  return { configurations, limited };
}

function optionsForSlot(slot, pathsBySelection) {
  const options = new Map();
  const quantity = configuredSlotQuantity(slot);
  if (quantity === 0) {
    options.set("none", {
      slotId: slot.id,
      slotName: slot.name,
      sourceGroupId: slot.sourceGroupId,
      itemId: null,
      choiceSourceId: null,
      choiceName: null,
      surchargeCents: 0,
      quantity: 0,
      demandMatches: [],
    });
  }

  for (const choice of slot.choices || []) {
    const pathEntry = pathsBySelection.get(`${slot.id}\n${choice.sourceId}`);
    if (!pathEntry || !pathEntry.path?.eligibility?.eligible) continue;
    options.set(choice.sourceId, slotOption(slot, choice, quantity, pathEntry));
  }

  const filler = selectFillerChoice(slot);
  if (
    filler &&
    !options.has(filler.sourceId) &&
    shouldIncludeFiller(options, filler)
  ) {
    options.set(filler.sourceId, slotOption(slot, filler, quantity, null));
  }

  return [...options.values()];
}

function slotOption(slot, choice, quantity, pathEntry) {
  const path = pathEntry?.path;
  return {
    slotId: slot.id,
    slotName: slot.name,
    sourceGroupId: slot.sourceGroupId,
    itemId: choice.itemId,
    choiceSourceId: choice.sourceId,
    choiceName: choice.name,
    surchargeCents: choice.surchargeCents,
    quantity,
    demandMatches: (pathEntry?.demands || []).map((demand) =>
      demandMatch(demand, quantity, pathKey(path))
    ),
  };
}

function selectFillerChoice(slot) {
  const eligible = (slot.choices || []).filter(eligibleDefaultChoice);
  if (!eligible.length) return null;
  eligible.sort((left, right) =>
    compareFillerChoices(left, right, slot.defaultItemId)
  );
  return eligible[0];
}

function compareFillerChoices(left, right, defaultItemId) {
  const leftPrice = Number.isInteger(left.surchargeCents)
    ? left.surchargeCents
    : Number.POSITIVE_INFINITY;
  const rightPrice = Number.isInteger(right.surchargeCents)
    ? right.surchargeCents
    : Number.POSITIVE_INFINITY;
  if (leftPrice !== rightPrice) return leftPrice - rightPrice;
  const leftDefault = left.itemId === defaultItemId ? 0 : 1;
  const rightDefault = right.itemId === defaultItemId ? 0 : 1;
  if (leftDefault !== rightDefault) return leftDefault - rightDefault;
  const leftGroupDefault = left.isGroupDefault === true ? 0 : 1;
  const rightGroupDefault = right.isGroupDefault === true ? 0 : 1;
  return leftGroupDefault - rightGroupDefault;
}

function shouldIncludeFiller(options, filler) {
  if (!options.size) return true;
  if (!Number.isInteger(filler.surchargeCents)) return false;
  for (const option of options.values()) {
    if (
      Number.isInteger(option.surchargeCents) &&
      option.surchargeCents <= filler.surchargeCents
    ) {
      return false;
    }
  }
  return true;
}

function eligiblePathsForDemand(index, demand) {
  let paths = eligiblePathsForItem(index, demand.itemId);
  for (const modifier of demand.modifiers || []) {
    const modifierKeys = new Set(
      modifierPathsUsableForObservedDemand(index, modifier.modifierId).map(
        pathKey
      )
    );
    paths = paths.filter((path) => modifierKeys.has(pathKey(path)));
  }
  return paths;
}

function modifierPathsUsableForObservedDemand(index, modifierId) {
  return (index?.byModifier?.[modifierId] || []).filter((path) => {
    // A modifier in the active cart is direct evidence that it is accepted for
    // this parent item at this store. Bundled configuration data often omits
    // modifier availability, so allow only that unknown state. Explicitly
    // unavailable modifiers and every other unavailable path remain excluded.
    return path.eligibility.reasons.every(
      (reason) => reason === "modifier-availability-unknown"
    );
  });
}

function pathKey(path) {
  return [
    path.kind,
    path.offerId,
    path.itemId,
    path.slotId || "",
    path.choiceSourceId || "",
  ].join("\n");
}

function eligibleDefaultChoice(choice) {
  return choice.available === true && choice.purchasable === true;
}

function configuredSlotQuantity(slot) {
  // Taco Bell commonly reports a selectable combo group as min=0/max=1 while
  // still supplying one default item. Zero means the customer may omit the
  // group; once a candidate selects an item for it, that item contributes one.
  return Number.isInteger(slot.minimumQuantity) && slot.minimumQuantity > 0
    ? slot.minimumQuantity
    : 1;
}

function addDemandMatch(matches, demand, offeredQuantity, fulfillmentKey) {
  const match = demandMatch(demand, offeredQuantity, fulfillmentKey);
  if (
    !matches.some(
      (entry) =>
        entry.demandId === match.demandId &&
        entry.fulfillmentKey === match.fulfillmentKey
    )
  )
    matches.push(match);
}

function demandMatch(demand, offeredQuantity, fulfillmentKey) {
  return {
    demandId: demand.id,
    itemId: demand.itemId,
    quantity: Math.min(demand.quantity, offeredQuantity),
    offeredQuantity,
    modifierIds: (demand.modifiers || []).map(
      (modifier) => modifier.modifierId
    ),
    fulfillmentKey,
  };
}

function candidatePrice(offer, matches, selections) {
  const requiresModifierPricing = matches.some(
    (match) => match.modifierIds.length > 0
  );
  const selectionSurchargeCents = selections.reduce((total, selection) => {
    const unitCount = Number.isInteger(selection.quantity)
      ? selection.quantity
      : 1;
    if (unitCount === 0) return total;
    return Number.isInteger(total) && Number.isInteger(selection.surchargeCents)
      ? total + selection.surchargeCents * unitCount
      : null;
  }, 0);
  const optimizationCents =
    Number.isInteger(offer.priceCents) &&
    Number.isInteger(selectionSurchargeCents)
      ? offer.priceCents + selectionSurchargeCents
      : null;
  return {
    baseCents: offer.priceCents,
    selectionSurchargeCents,
    optimizationCents,
    status:
      optimizationCents == null
        ? "selection-price-missing"
        : requiresModifierPricing
          ? "modifier-price-invariant"
          : "price-ready",
  };
}

function sortablePrice(price) {
  return Number.isInteger(price?.optimizationCents)
    ? price.optimizationCents
    : Number.POSITIVE_INFINITY;
}

function generationBlockers(menu, cart, index) {
  if (cart.status !== "ready")
    return [
      ...(cart.blockers || ["Cart is not ready for candidate generation."]),
    ];
  if (index?.restaurant !== menu.restaurant)
    return ["Reverse index and menu restaurants do not match."];
  if (index?.menuStoreId !== (menu.store?.id || null))
    return ["Reverse index was built for a different store menu."];
  return [];
}

function emptyResult(menu, cart, blockers) {
  return {
    schemaVersion: menu.schemaVersion,
    restaurant: menu.restaurant,
    status: "blocked",
    blockers,
    candidates: [],
    uncoveredDemandIds: (cart.demands || []).map((demand) => demand.id),
    generationLimits: {
      maxConfigurationsPerCombo: MAX_CONFIGURATIONS_PER_COMBO,
    },
  };
}

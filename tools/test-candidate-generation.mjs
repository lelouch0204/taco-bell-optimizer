import assert from "node:assert/strict";
import { OPTIMIZER_SCHEMA_VERSION } from "../extension/optimizer/schema.js";
import { generateCartCandidates } from "../extension/optimizer/candidate-generator.js";

const alpha = "example:item:alpha";
const beta = "example:item:beta";
const modifier = "example:modifier:alpha:add-sauce";

const menu = {
  schemaVersion: OPTIMIZER_SCHEMA_VERSION,
  restaurant: "example",
  store: { id: "store-1" },
  collectedAt: "2026-10-02T00:00:00.000Z",
  items: {
    [alpha]: { id: alpha, sourceId: "alpha", name: "Alpha", modifierCapabilities: [{ id: modifier, sourceId: "add-sauce", name: "Add Sauce", optionGroup: "sauces", modifierType: "ADD", priceCents: 25, available: null }] },
    [beta]: { id: beta, sourceId: "beta", name: "Beta", modifierCapabilities: [] }
  },
  offers: {
    "example:offer:alpha": {
      id: "example:offer:alpha", sourceId: "alpha", name: "Alpha standalone", kind: "standalone", priceCents: 199, available: true, purchasable: true,
      fulfillment: { fixedItems: [{ itemId: alpha, quantity: 1 }], slots: [] }
    },
    "example:offer:alpha-unavailable": {
      id: "example:offer:alpha-unavailable", sourceId: "alpha-unavailable", name: "Alpha unavailable", kind: "standalone", priceCents: 99, available: false, purchasable: true,
      fulfillment: { fixedItems: [{ itemId: alpha, quantity: 1 }], slots: [] }
    },
    "example:offer:combo": {
      id: "example:offer:combo", sourceId: "combo", name: "Example combo", kind: "combo", priceCents: 399, available: true, purchasable: true, configurationStatus: "verified",
      fulfillment: {
        fixedItems: [],
        slots: [
          { id: "main:0", name: "Main", sourceGroupId: "main", minimumQuantity: 1, maximumQuantity: 1, defaultItemId: alpha, choices: [{ itemId: alpha, sourceId: "alpha", name: "Alpha", available: true, purchasable: true, priceCents: null }] },
          { id: "side:1", name: "Side", sourceGroupId: "side", minimumQuantity: 1, maximumQuantity: 1, defaultItemId: beta, choices: [{ itemId: beta, sourceId: "beta", name: "Beta", available: true, purchasable: true, priceCents: null }] }
        ]
      }
    }
  }
};

const cart = {
  schemaVersion: OPTIMIZER_SCHEMA_VERSION,
  restaurant: "example",
  store: { id: "store-1" },
  capturedAt: "2026-10-02T00:01:00.000Z",
  status: "ready",
  blockers: [],
  demands: [{ id: "cart-demand:alpha", itemId: alpha, name: "Alpha", quantity: 1, modifiers: [{ modifierId: modifier }], provenance: {} }]
};

const result = generateCartCandidates(menu, cart);
assert.equal(result.status, "ready");
assert.equal(result.candidates.length, 2);
assert.deepEqual(result.candidates.map((candidate) => candidate.offerId), ["example:offer:alpha", "example:offer:combo"]);
assert.equal(result.candidates[0].price.status, "modifier-adjustment-unmodeled");
assert.equal(result.candidates[1].selections.length, 2);
assert.deepEqual(result.candidates[1].fulfillments.map((entry) => entry.itemId), [alpha, beta]);
assert.equal(result.candidates[1].demandMatches[0].demandId, "cart-demand:alpha");
assert.equal(result.uncoveredDemandIds.length, 0);

const explicitlyUnavailableMenu = structuredClone(menu);
explicitlyUnavailableMenu.items[alpha].modifierCapabilities[0].available = false;
const unavailableResult = generateCartCandidates(explicitlyUnavailableMenu, cart);
assert.equal(unavailableResult.candidates.length, 0);
assert.deepEqual(unavailableResult.uncoveredDemandIds, ["cart-demand:alpha"]);

console.log("Cart-specific candidate-generation checks passed.");

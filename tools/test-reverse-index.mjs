import assert from "node:assert/strict";
import { OPTIMIZER_SCHEMA_VERSION } from "../extension/optimizer/schema.js";
import {
  buildReverseIndex,
  eligiblePathsForItem,
  eligiblePathsForModifier,
} from "../extension/optimizer/reverse-index.js";

const alpha = "example:item:alpha";
const beta = "example:item:beta";
const modifier = "example:modifier:alpha:add-sauce";

const menu = {
  schemaVersion: OPTIMIZER_SCHEMA_VERSION,
  restaurant: "example",
  store: { id: "store-1" },
  collectedAt: "2026-10-02T00:00:00.000Z",
  items: {
    [alpha]: {
      id: alpha,
      sourceId: "alpha",
      name: "Alpha",
      modifierCapabilities: [
        {
          id: modifier,
          sourceId: "add-sauce",
          name: "Add Sauce",
          optionGroup: "sauces",
          modifierType: "ADD",
          priceCents: 25,
          available: true,
        },
      ],
    },
    [beta]: {
      id: beta,
      sourceId: "beta",
      name: "Beta",
      modifierCapabilities: [],
    },
  },
  offers: {
    "example:offer:alpha": {
      id: "example:offer:alpha",
      sourceId: "alpha",
      name: "Alpha standalone",
      kind: "standalone",
      priceCents: 199,
      available: true,
      purchasable: true,
      fulfillment: { fixedItems: [{ itemId: alpha, quantity: 1 }], slots: [] },
    },
    "example:offer:alpha-unavailable": {
      id: "example:offer:alpha-unavailable",
      sourceId: "alpha-unavailable",
      name: "Alpha unavailable",
      kind: "standalone",
      priceCents: 99,
      available: false,
      purchasable: true,
      fulfillment: { fixedItems: [{ itemId: alpha, quantity: 1 }], slots: [] },
    },
    "example:offer:combo": {
      id: "example:offer:combo",
      sourceId: "combo",
      name: "Example combo",
      kind: "combo",
      priceCents: 399,
      available: true,
      purchasable: true,
      configurationStatus: "verified",
      fulfillment: {
        fixedItems: [],
        slots: [
          {
            id: "main:0",
            name: "Main",
            sourceGroupId: "main",
            minimumQuantity: 1,
            maximumQuantity: 1,
            choices: [
              {
                itemId: alpha,
                sourceId: "alpha",
                name: "Alpha",
                available: true,
                purchasable: true,
                priceCents: null,
              },
              {
                itemId: beta,
                sourceId: "beta",
                name: "Beta",
                available: false,
                purchasable: true,
                priceCents: null,
              },
            ],
          },
        ],
      },
    },
  },
};

const index = buildReverseIndex(menu);
assert.equal(index.byItem[alpha].length, 3);
assert.equal(index.byItem[beta].length, 1);
assert.deepEqual(
  eligiblePathsForItem(index, alpha).map((path) => path.offerId),
  ["example:offer:alpha", "example:offer:combo"]
);
assert.deepEqual(eligiblePathsForItem(index, beta), []);
assert.equal(
  index.byItem[alpha][1].eligibility.reasons[0],
  "offer-unavailable"
);
assert.equal(
  index.byItem[beta][0].eligibility.reasons[0],
  "slot-choice-unavailable"
);
assert.deepEqual(
  eligiblePathsForModifier(index, modifier).map((path) => path.offerId),
  ["example:offer:alpha", "example:offer:combo"]
);

console.log("Generic reverse-index checks passed.");

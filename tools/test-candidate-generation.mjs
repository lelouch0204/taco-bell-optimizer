import assert from "node:assert/strict";
import { OPTIMIZER_SCHEMA_VERSION } from "../extension/optimizer/schema.js";
import { generateCartCandidates } from "../extension/optimizer/candidate-generator.js";
import { solveCartCandidates } from "../extension/optimizer/solver.js";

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
          available: null,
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
            defaultItemId: alpha,
            choices: [
              {
                itemId: alpha,
                sourceId: "alpha",
                name: "Alpha",
                available: true,
                purchasable: true,
                surchargeCents: 0,
              },
            ],
          },
          {
            id: "side:1",
            name: "Side",
            sourceGroupId: "side",
            minimumQuantity: 1,
            maximumQuantity: 1,
            defaultItemId: beta,
            choices: [
              {
                itemId: beta,
                sourceId: "beta",
                name: "Beta",
                available: true,
                purchasable: true,
                surchargeCents: 0,
              },
            ],
          },
        ],
      },
    },
  },
};

const cart = {
  schemaVersion: OPTIMIZER_SCHEMA_VERSION,
  restaurant: "example",
  store: { id: "store-1" },
  capturedAt: "2026-10-02T00:01:00.000Z",
  status: "ready",
  blockers: [],
  demands: [
    {
      id: "cart-demand:alpha",
      itemId: alpha,
      name: "Alpha",
      quantity: 1,
      modifiers: [{ modifierId: modifier }],
      provenance: {},
    },
  ],
};

const result = generateCartCandidates(menu, cart);
assert.equal(result.status, "ready");
assert.equal(result.candidates.length, 2);
assert.deepEqual(
  result.candidates.map((candidate) => candidate.offerId),
  ["example:offer:alpha", "example:offer:combo"]
);
assert.equal(result.candidates[0].price.status, "modifier-price-invariant");
assert.equal(result.candidates[1].price.optimizationCents, 399);
assert.equal(result.candidates[1].selections.length, 2);
assert.deepEqual(
  result.candidates[1].fulfillments.map((entry) => entry.itemId),
  [alpha, beta]
);
assert.equal(
  result.candidates[1].demandMatches[0].demandId,
  "cart-demand:alpha"
);
assert.equal(result.uncoveredDemandIds.length, 0);

const optionalMainMenu = structuredClone(menu);
optionalMainMenu.offers[
  "example:offer:combo"
].fulfillment.slots[0].minimumQuantity = 0;
const optionalMainResult = generateCartCandidates(optionalMainMenu, cart);
assert.equal(
  optionalMainResult.candidates.find(
    (candidate) => candidate.offerId === "example:offer:combo"
  ).fulfillments[0].quantity,
  1
);

const missingSurchargeMenu = structuredClone(menu);
missingSurchargeMenu.offers[
  "example:offer:combo"
].fulfillment.slots[0].choices[0].surchargeCents = null;
const missingSurchargeResult = generateCartCandidates(
  missingSurchargeMenu,
  cart
);
assert.equal(
  missingSurchargeResult.candidates.find(
    (candidate) => candidate.offerId === "example:offer:combo"
  ).price.status,
  "selection-price-missing"
);

const explicitlyUnavailableMenu = structuredClone(menu);
explicitlyUnavailableMenu.items[alpha].modifierCapabilities[0].available =
  false;
const unavailableResult = generateCartCandidates(
  explicitlyUnavailableMenu,
  cart
);
assert.equal(unavailableResult.candidates.length, 0);
assert.deepEqual(unavailableResult.uncoveredDemandIds, ["cart-demand:alpha"]);

// Supreme Luxe Box shape: drink slot declares an unpurchasable placeholder
// default absent from choices; cart has no drink, only taco + burrito + chalupa.
const drinkPlaceholder = "example:item:drink-placeholder";
const realDrink = "example:item:real-drink";
const upchargedDrink = "example:item:upcharged-drink";
const chalupa = "example:item:chalupa";
const burrito = "example:item:burrito";
const taco = "example:item:taco";
const side = "example:item:side";
const boxMenu = {
  schemaVersion: OPTIMIZER_SCHEMA_VERSION,
  restaurant: "example",
  store: { id: "store-1" },
  collectedAt: "2026-10-02T00:00:00.000Z",
  items: {
    [drinkPlaceholder]: {
      id: drinkPlaceholder,
      sourceId: "drink-placeholder",
      name: "Medium Fountain Drink",
      modifierCapabilities: [],
    },
    [realDrink]: {
      id: realDrink,
      sourceId: "real-drink",
      name: "Pepsi",
      modifierCapabilities: [],
    },
    [upchargedDrink]: {
      id: upchargedDrink,
      sourceId: "upcharged-drink",
      name: "Freeze",
      modifierCapabilities: [],
    },
    [chalupa]: {
      id: chalupa,
      sourceId: "chalupa",
      name: "Chalupa Supreme",
      modifierCapabilities: [],
    },
    [burrito]: {
      id: burrito,
      sourceId: "burrito",
      name: "Beefy 5-Layer Burrito",
      modifierCapabilities: [],
    },
    [taco]: {
      id: taco,
      sourceId: "taco",
      name: "Crunchy Taco",
      modifierCapabilities: [],
    },
    [side]: {
      id: side,
      sourceId: "side",
      name: "Cinnamon Twists",
      modifierCapabilities: [],
    },
  },
  offers: {
    "example:offer:chalupa": {
      id: "example:offer:chalupa",
      sourceId: "chalupa",
      name: "Chalupa Supreme",
      kind: "standalone",
      priceCents: 539,
      available: true,
      purchasable: true,
      fulfillment: { fixedItems: [{ itemId: chalupa, quantity: 1 }], slots: [] },
    },
    "example:offer:burrito": {
      id: "example:offer:burrito",
      sourceId: "burrito",
      name: "Beefy 5-Layer Burrito",
      kind: "standalone",
      priceCents: 449,
      available: true,
      purchasable: true,
      fulfillment: { fixedItems: [{ itemId: burrito, quantity: 1 }], slots: [] },
    },
    "example:offer:taco": {
      id: "example:offer:taco",
      sourceId: "taco",
      name: "Crunchy Taco",
      kind: "standalone",
      priceCents: 199,
      available: true,
      purchasable: true,
      fulfillment: { fixedItems: [{ itemId: taco, quantity: 1 }], slots: [] },
    },
    "example:offer:box": {
      id: "example:offer:box",
      sourceId: "box",
      name: "Supreme Luxe Box",
      kind: "combo",
      priceCents: 700,
      available: true,
      purchasable: true,
      configurationStatus: "verified",
      fulfillment: {
        fixedItems: [],
        slots: [
          {
            id: "drink:0",
            name: "Drink",
            sourceGroupId: "drink",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultItemId: drinkPlaceholder,
            choices: [
              {
                itemId: upchargedDrink,
                sourceId: "upcharged-drink",
                name: "Freeze",
                available: true,
                purchasable: true,
                surchargeCents: 50,
              },
              {
                itemId: realDrink,
                sourceId: "real-drink",
                name: "Pepsi",
                available: true,
                purchasable: true,
                surchargeCents: 0,
              },
            ],
          },
          {
            id: "chalupa:1",
            name: "Chalupa",
            sourceGroupId: "chalupa",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultItemId: chalupa,
            choices: [
              {
                itemId: chalupa,
                sourceId: "chalupa",
                name: "Chalupa Supreme",
                available: true,
                purchasable: true,
                surchargeCents: 0,
              },
            ],
          },
          {
            id: "burrito:2",
            name: "Burrito",
            sourceGroupId: "burrito",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultItemId: burrito,
            choices: [
              {
                itemId: burrito,
                sourceId: "burrito",
                name: "Beefy 5-Layer Burrito",
                available: true,
                purchasable: true,
                surchargeCents: 0,
              },
            ],
          },
          {
            id: "taco:3",
            name: "Taco",
            sourceGroupId: "taco",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultItemId: taco,
            choices: [
              {
                itemId: taco,
                sourceId: "taco",
                name: "Crunchy Taco",
                available: true,
                purchasable: true,
                surchargeCents: 0,
              },
            ],
          },
          {
            id: "side:4",
            name: "Side",
            sourceGroupId: "side",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultItemId: side,
            choices: [
              {
                itemId: side,
                sourceId: "side",
                name: "Cinnamon Twists",
                available: true,
                purchasable: true,
                surchargeCents: 0,
              },
            ],
          },
        ],
      },
    },
  },
};
const boxCart = {
  schemaVersion: OPTIMIZER_SCHEMA_VERSION,
  restaurant: "example",
  store: { id: "store-1" },
  capturedAt: "2026-10-02T00:01:00.000Z",
  status: "ready",
  blockers: [],
  demands: [
    {
      id: "cart-demand:chalupa",
      itemId: chalupa,
      name: "Chalupa Supreme",
      quantity: 1,
      modifiers: [],
      provenance: {},
    },
    {
      id: "cart-demand:burrito",
      itemId: burrito,
      name: "Beefy 5-Layer Burrito",
      quantity: 1,
      modifiers: [],
      provenance: {},
    },
    {
      id: "cart-demand:taco",
      itemId: taco,
      name: "Crunchy Taco",
      quantity: 1,
      modifiers: [],
      provenance: {},
    },
  ],
};
const boxCandidates = generateCartCandidates(boxMenu, boxCart);
const boxCandidate = boxCandidates.candidates.find(
  (candidate) => candidate.offerId === "example:offer:box"
);
assert.ok(boxCandidate, "Expected combo with placeholder drink default");
assert.equal(boxCandidate.price.optimizationCents, 700);
assert.equal(boxCandidate.selections[0].choiceSourceId, "real-drink");
const boxSolution = solveCartCandidates(boxCart, boxCandidates);
assert.equal(boxSolution.status, "optimal");
assert.equal(boxSolution.optimizationCents, 700);
assert.equal(boxSolution.selections[0].candidate.offerId, "example:offer:box");

// Drink filler prefers $0.00 + isGroupDefault: true over +$1.50 Agua Refresca
// and +$0.20 Large Pepsi or non-default $0.00 drinks.
const drinkOrderMenu = structuredClone(boxMenu);
drinkOrderMenu.items["example:item:agua"] = {
  id: "example:item:agua",
  sourceId: "agua",
  name: "Agua Refresca",
  modifierCapabilities: [],
};
drinkOrderMenu.items["example:item:pepsi-large"] = {
  id: "example:item:pepsi-large",
  sourceId: "pepsi-large",
  name: "Pepsi - Large",
  modifierCapabilities: [],
};
drinkOrderMenu.items["example:item:alt-free"] = {
  id: "example:item:alt-free",
  sourceId: "alt-free",
  name: "Non-Default Free Drink",
  modifierCapabilities: [],
};
drinkOrderMenu.items["example:item:pepsi-med"] = {
  id: "example:item:pepsi-med",
  sourceId: "pepsi-med",
  name: "Pepsi - Medium",
  modifierCapabilities: [],
};
drinkOrderMenu.offers["example:offer:box"].fulfillment.slots[0].choices = [
  {
    itemId: "example:item:agua",
    sourceId: "agua",
    name: "Agua Refresca",
    available: true,
    purchasable: true,
    surchargeCents: 150,
    isGroupDefault: true,
  },
  {
    itemId: "example:item:pepsi-large",
    sourceId: "pepsi-large",
    name: "Pepsi - Large",
    available: true,
    purchasable: true,
    surchargeCents: 20,
    isGroupDefault: false,
  },
  {
    itemId: "example:item:alt-free",
    sourceId: "alt-free",
    name: "Non-Default Free Drink",
    available: true,
    purchasable: true,
    surchargeCents: 0,
    isGroupDefault: false,
  },
  {
    itemId: "example:item:pepsi-med",
    sourceId: "pepsi-med",
    name: "Pepsi - Medium",
    available: true,
    purchasable: true,
    surchargeCents: 0,
    isGroupDefault: true,
  },
];
const drinkOrderCandidates = generateCartCandidates(drinkOrderMenu, boxCart);
const drinkOrderBox = drinkOrderCandidates.candidates.find(
  (candidate) => candidate.offerId === "example:offer:box"
);
assert.equal(drinkOrderBox.price.optimizationCents, 700);
assert.equal(drinkOrderBox.selections[0].choiceSourceId, "pepsi-med");

console.log("Cart-specific candidate-generation checks passed.");

import assert from "node:assert/strict";
import { tacoBellAdapter } from "../extension/optimizer/taco-bell-adapter.js";
import {
  buildReverseIndex,
  eligiblePathsForItem,
} from "../extension/optimizer/reverse-index.js";
import { generateCartCandidates } from "../extension/optimizer/candidate-generator.js";
import { solveCartCandidates } from "../extension/optimizer/solver.js";

const menuSnapshot = {
  version: 1,
  capturedAt: "2026-09-30T00:00:00.000Z",
  store: { id: "042578" },
  products: [
    {
      code: "22100",
      name: "Crunchy Taco",
      priceCents: 199,
      availableInStore: true,
      purchasable: true,
      modifiable: true,
    },
    {
      code: "29093",
      name: "Discovery Luxe Box",
      itemType: "ComboProduct",
      productType: "Combo",
      priceCents: 899,
      availableInStore: true,
      purchasable: true,
    },
  ],
  combos: [{ code: "29093" }],
  productDetails: {
    22100: {
      optionGroups: [
        {
          name: "proteinOptions",
          options: [
            {
              code: "22040",
              name: "Black Beans",
              variants: [
                {
                  code: "22040",
                  name: "Black Beans",
                  modifierType: "ADD",
                  priceCents: 50,
                  availableInStore: true,
                },
              ],
            },
          ],
        },
      ],
    },
    29093: {
      comboRule: {
        selectionMode: "selectable",
        slots: [
          {
            groupId: "1",
            position: 0,
            slotKey: "Taco",
            minimumQuantity: 1,
            maximumQuantity: 1,
            defaultProductCode: "22100",
            allowedProductCodes: ["22100"],
            allowedItems: [
              {
                code: "22100",
                name: "Crunchy Taco",
                availableInStore: true,
                purchasable: true,
              },
            ],
          },
          {
            groupId: "2",
            position: 1,
            slotKey: "Drink",
            minimumQuantity: 1,
            maximumQuantity: 1,
            defaultProductCode: "3717",
            allowedProductCodes: ["3717"],
            allowedItems: [
              {
                code: "3717",
                name: "Strawberry Passionfruit Agua Refresca",
                availableInStore: true,
                purchasable: true,
              },
            ],
          },
        ],
      },
    },
  },
};

const cartSnapshot = {
  status: "ready",
  store: { id: "042578" },
  capturedAt: "2026-09-30T00:01:00.000Z",
  lines: [
    {
      lineKey: "0:22100",
      productCode: "22100",
      name: "Crunchy Taco",
      quantity: 1,
      modifiers: [
        { productCode: "22040", optionGroup: "proteinOptions", quantity: 1 },
      ],
      items: [],
    },
    {
      lineKey: "1:29093",
      productCode: "29093",
      name: "Discovery Luxe Box",
      quantity: 2,
      modifiers: [],
      items: [
        {
          productCode: "22100",
          name: "Crunchy Taco",
          groupCode: "1",
          quantity: 1,
          modifiers: [],
          items: [],
        },
        {
          productCode: "3717",
          name: "Strawberry Passionfruit Agua Refresca",
          groupCode: "2",
          quantity: 1,
          modifiers: [],
          items: [],
        },
      ],
    },
  ],
};

const input = tacoBellAdapter.createInput(menuSnapshot, cartSnapshot);
assert.equal(input.ok, true, input.errors.join("\n"));
assert.equal(Object.keys(input.menu.offers).length, 2);
assert.equal(
  input.menu.offers["taco-bell:offer:29093"].fulfillment.slots.length,
  2
);
assert.equal(
  input.menu.items["taco-bell:item:3717"].name,
  "Strawberry Passionfruit Agua Refresca"
);
assert.equal(input.cart.demands.length, 3);
assert.deepEqual(
  input.cart.demands.map((demand) => [demand.itemId, demand.quantity]),
  [
    ["taco-bell:item:22100", 1],
    ["taco-bell:item:22100", 2],
    ["taco-bell:item:3717", 2],
  ]
);
assert.equal(input.cart.demands[0].modifiers[0].modifierType, "ADD");
assert.equal(input.cart.demands[1].provenance.comboSourceGroupId, "1");
const index = buildReverseIndex(input.menu);
assert.deepEqual(
  eligiblePathsForItem(index, "taco-bell:item:3717").map(
    (path) => path.offerId
  ),
  ["taco-bell:offer:29093"]
);

// The observed cart may omit Taco Bell's `Main` suffix for a configured drink.
const suffixedCodeSnapshot = structuredClone(menuSnapshot);
const drinkSlot =
  suffixedCodeSnapshot.productDetails["29093"].comboRule.slots[1];
drinkSlot.defaultProductCode = "3717Main";
drinkSlot.allowedProductCodes = ["3717Main"];
drinkSlot.allowedItems[0].code = "3717Main";
const suffixedCodeInput = tacoBellAdapter.createInput(
  suffixedCodeSnapshot,
  cartSnapshot
);
assert.equal(
  suffixedCodeInput.ok,
  true,
  suffixedCodeInput.cart.blockers.join("\n")
);
assert.equal(
  suffixedCodeInput.cart.demands[2].itemId,
  "taco-bell:item:3717Main"
);

// A reviewed bundled rule is enough to describe a combo even before a current
// product-detail response has supplied display names for every slot choice.
const fallbackSnapshot = structuredClone(menuSnapshot);
delete fallbackSnapshot.productDetails["29093"].comboRule;
const fallbackMenu = tacoBellAdapter.normalizeMenu(fallbackSnapshot, {
  combos: {
    29093: {
      selectionMode: "selectable",
      slots: [
        {
          groupId: "1",
          position: 0,
          slotKey: "Taco",
          minimumQuantity: 1,
          maximumQuantity: 1,
          defaultProductCode: "22100",
          allowedProductCodes: ["22100"],
        },
      ],
    },
  },
});
assert.equal(
  fallbackMenu.offers["taco-bell:offer:29093"].configurationStatus,
  "verified"
);
assert.equal(
  fallbackMenu.offers["taco-bell:offer:29093"].fulfillment.slots[0].choices[0]
    .itemId,
  "taco-bell:item:22100"
);
assert.equal(
  fallbackMenu.offers["taco-bell:offer:29093"].fulfillment.slots[0].choices[0]
    .available,
  true
);
assert.equal(
  fallbackMenu.offers["taco-bell:offer:29093"].fulfillment.slots[0].choices[0]
    .purchasable,
  true
);

const pricedFallbackMenu = tacoBellAdapter.normalizeMenu(
  fallbackSnapshot,
  { combos: {} },
  {
    29093: {
      rule: {
        selectionMode: "selectable",
        slots: [
          {
            groupId: "1",
            position: 0,
            slotKey: "Taco",
            minimumQuantity: 1,
            maximumQuantity: 1,
            defaultProductCode: "22100",
            allowedItems: [
              {
                code: "22100",
                name: "Crunchy Taco",
                priceCents: 75,
                availableInStore: true,
                purchasable: true,
              },
            ],
          },
        ],
      },
    },
  }
);
assert.equal(
  pricedFallbackMenu.offers["taco-bell:offer:29093"].pricingStatus,
  "live"
);
assert.equal(
  pricedFallbackMenu.offers["taco-bell:offer:29093"].fulfillment.slots[0]
    .choices[0].surchargeCents,
  75
);

// unitPriceCents is preserved on normalized demand modifiers.
assert.equal(input.cart.demands[0].modifiers[0].unitPriceCents, 50);

// A `Main`-suffixed item resolves modifier capabilities from the unsuffixed
// productDetails record.
const suffixedModifierSnapshot = structuredClone(menuSnapshot);
suffixedModifierSnapshot.productDetails["3717"] = {
  optionGroups: [
    {
      name: "iceOptions",
      options: [
        {
          code: "9001",
          name: "Light Ice",
          variants: [
            {
              code: "9001",
              name: "Light Ice",
              modifierType: "EASY",
              priceCents: 0,
              availableInStore: true,
            },
          ],
        },
      ],
    },
  ],
};
const suffixedDrinkSlot =
  suffixedModifierSnapshot.productDetails["29093"].comboRule.slots[1];
suffixedDrinkSlot.defaultProductCode = "3717Main";
suffixedDrinkSlot.allowedProductCodes = ["3717Main"];
suffixedDrinkSlot.allowedItems[0].code = "3717Main";
const suffixedModifierMenu = tacoBellAdapter.normalizeMenu(
  suffixedModifierSnapshot
);
assert.equal(
  suffixedModifierMenu.items["taco-bell:item:3717Main"].modifierCapabilities[0]
    ?.sourceId,
  "9001"
);

// Self-describing live productDetails only count as live combo pricing when
// their storeId matches the active store (never `/0000` null storeId).
const selfDescribedSnapshot = structuredClone(fallbackSnapshot);
selfDescribedSnapshot.productDetails["29093"] = {
  source: "live",
  storeId: "042578",
  comboRule: structuredClone(menuSnapshot.productDetails["29093"].comboRule),
};
const selfDescribedLiveMenu = tacoBellAdapter.normalizeMenu(
  selfDescribedSnapshot,
  { combos: {} }
);
assert.equal(
  selfDescribedLiveMenu.offers["taco-bell:offer:29093"].pricingStatus,
  "live"
);

const genericFallbackDetailSnapshot = structuredClone(selfDescribedSnapshot);
genericFallbackDetailSnapshot.productDetails["29093"].storeId = null;
const genericFallbackDetailMenu = tacoBellAdapter.normalizeMenu(
  genericFallbackDetailSnapshot,
  { combos: {} }
);
assert.equal(
  genericFallbackDetailMenu.offers["taco-bell:offer:29093"].pricingStatus,
  "incomplete"
);

// Selectable drink slot with placeholder defaultProductCode "22901" must not
// inject an unpurchasable "22901" choice and must allow Supreme Luxe Box ($7.00)
// to beat standalone Crunchy Taco + Beefy 5-Layer Burrito + Chalupa Supreme ($11.87).
const supremeMenuSnapshot = {
  version: 1,
  capturedAt: "2026-10-03T00:00:00.000Z",
  store: { id: "042578" },
  products: [
    {
      code: "22100",
      name: "Crunchy Taco",
      priceCents: 199,
      availableInStore: true,
      purchasable: true,
    },
    {
      code: "22167",
      name: "Beefy 5-Layer Burrito",
      priceCents: 449,
      availableInStore: true,
      purchasable: true,
    },
    {
      code: "22850",
      name: "Chalupa Supreme",
      priceCents: 539,
      availableInStore: true,
      purchasable: true,
    },
    {
      code: "22525",
      name: "Cinnamon Twists",
      priceCents: 149,
      availableInStore: true,
      purchasable: true,
    },
    {
      code: "27276",
      name: "Supreme Luxe Box",
      itemType: "ComboProduct",
      productType: "Combo",
      priceCents: 700,
      availableInStore: true,
      purchasable: true,
    },
  ],
  combos: [{ code: "27276" }],
  productDetails: {
    27276: {
      source: "live",
      storeId: "042578",
      comboRule: {
        selectionMode: "selectable",
        slots: [
          {
            groupId: "23",
            position: 0,
            slotKey: "Drink",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultProductCode: "22901",
            allowedItems: [
              {
                code: "1002Main",
                name: "Pepsi",
                priceCents: null,
                availableInStore: true,
                purchasable: true,
              },
            ],
          },
          {
            groupId: "139",
            position: 1,
            slotKey: "Chalupa",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultProductCode: "22852",
            allowedItems: [
              {
                code: "22850",
                name: "Chalupa Supreme",
                priceCents: null,
                availableInStore: true,
                purchasable: true,
              },
            ],
          },
          {
            groupId: "28",
            position: 2,
            slotKey: "Burrito",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultProductCode: "22167",
            allowedItems: [
              {
                code: "22167",
                name: "Beefy 5-Layer Burrito",
                priceCents: null,
                availableInStore: true,
                purchasable: true,
              },
            ],
          },
          {
            groupId: "14",
            position: 3,
            slotKey: "Taco",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultProductCode: "22100",
            allowedItems: [
              {
                code: "22100",
                name: "Crunchy Taco",
                priceCents: null,
                availableInStore: true,
                purchasable: true,
              },
            ],
          },
          {
            groupId: "894",
            position: 4,
            slotKey: "Side",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultProductCode: "22525",
            allowedItems: [
              {
                code: "22525",
                name: "Cinnamon Twists",
                priceCents: null,
                availableInStore: true,
                purchasable: true,
              },
            ],
          },
        ],
      },
    },
  },
};
const supremeCartSnapshot = {
  status: "ready",
  store: { id: "042578" },
  capturedAt: "2026-10-03T00:01:00.000Z",
  lines: [
    {
      lineKey: "0:22100",
      productCode: "22100",
      name: "Crunchy Taco",
      quantity: 1,
      modifiers: [],
      items: [],
    },
    {
      lineKey: "1:22167",
      productCode: "22167",
      name: "Beefy 5-Layer Burrito",
      quantity: 1,
      modifiers: [],
      items: [],
    },
    {
      lineKey: "2:22850",
      productCode: "22850",
      name: "Chalupa Supreme",
      quantity: 1,
      modifiers: [],
      items: [],
    },
  ],
};
const supremeInput = tacoBellAdapter.createInput(
  supremeMenuSnapshot,
  supremeCartSnapshot
);
assert.equal(supremeInput.ok, true, supremeInput.errors.join("\n"));
assert.equal(
  supremeInput.menu.offers["taco-bell:offer:27276"].fulfillment.slots[0].choices.some(
    (choice) => choice.sourceId === "22901"
  ),
  false
);
const supremeCandidates = generateCartCandidates(
  supremeInput.menu,
  supremeInput.cart
);
const supremeSolution = solveCartCandidates(
  supremeInput.cart,
  supremeCandidates
);
assert.equal(supremeSolution.status, "optimal");
assert.equal(supremeSolution.optimizationCents, 700);
assert.equal(
  supremeSolution.selections[0].candidate.offerId,
  "taco-bell:offer:27276"
);

console.log("Optimizer schema and Taco Bell adapter checks passed.");

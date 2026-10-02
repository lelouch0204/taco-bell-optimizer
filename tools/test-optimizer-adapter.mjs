import assert from "node:assert/strict";
import { tacoBellAdapter } from "../extension/optimizer/taco-bell-adapter.js";
import { buildReverseIndex, eligiblePathsForItem } from "../extension/optimizer/reverse-index.js";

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
assert.deepEqual(eligiblePathsForItem(index, "taco-bell:item:3717").map((path) => path.offerId), ["taco-bell:offer:29093"]);

// The observed cart may omit Taco Bell's `Main` suffix for a configured drink.
const suffixedCodeSnapshot = structuredClone(menuSnapshot);
const drinkSlot = suffixedCodeSnapshot.productDetails["29093"].comboRule.slots[1];
drinkSlot.defaultProductCode = "3717Main";
drinkSlot.allowedProductCodes = ["3717Main"];
drinkSlot.allowedItems[0].code = "3717Main";
const suffixedCodeInput = tacoBellAdapter.createInput(suffixedCodeSnapshot, cartSnapshot);
assert.equal(suffixedCodeInput.ok, true, suffixedCodeInput.cart.blockers.join("\n"));
assert.equal(suffixedCodeInput.cart.demands[2].itemId, "taco-bell:item:3717Main");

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

console.log("Optimizer schema and Taco Bell adapter checks passed.");

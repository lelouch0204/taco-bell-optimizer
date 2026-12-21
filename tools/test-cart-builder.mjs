import assert from "node:assert/strict";
import { OPTIMIZER_SCHEMA_VERSION } from "../extension/optimizer/schema.js";
import { generateCartCandidates } from "../extension/optimizer/candidate-generator.js";
import { solveCartCandidates } from "../extension/optimizer/solver.js";
import { buildTacoBellCartRecords } from "../extension/optimizer/taco-bell-cart-builder.js";

const taco = "taco-bell:item:22100";
const burrito = "taco-bell:item:22167";
const chalupa = "taco-bell:item:22850";
const agua = "taco-bell:item:3717";
const pepsiLarge = "taco-bell:item:1002";
const pepsiMed = "taco-bell:item:1001";
const twists = "taco-bell:item:22525";
const modId = "taco-bell:modifier:22100:proteinOptions:22040";

const menu = {
  schemaVersion: OPTIMIZER_SCHEMA_VERSION,
  restaurant: "taco-bell",
  store: { id: "042578" },
  collectedAt: "2026-10-03T00:00:00.000Z",
  items: {
    [taco]: {
      id: taco,
      sourceId: "22100",
      name: "Crunchy Taco",
      modifierCapabilities: [
        {
          id: modId,
          sourceId: "22040",
          name: "Black Beans",
          optionGroup: "proteinOptions",
          modifierType: "ADD",
          priceCents: 50,
          available: true,
        },
      ],
    },
    [burrito]: {
      id: burrito,
      sourceId: "22167",
      name: "Beefy 5-Layer Burrito",
      modifierCapabilities: [],
    },
    [chalupa]: {
      id: chalupa,
      sourceId: "22850",
      name: "Chalupa Supreme",
      modifierCapabilities: [],
    },
    [agua]: {
      id: agua,
      sourceId: "3717",
      name: "Strawberry Passionfruit Agua Refresca - Medium",
      modifierCapabilities: [],
    },
    [pepsiLarge]: {
      id: pepsiLarge,
      sourceId: "1002",
      name: "Pepsi - Large",
      modifierCapabilities: [],
    },
    [pepsiMed]: {
      id: pepsiMed,
      sourceId: "1001",
      name: "Pepsi - Medium",
      modifierCapabilities: [],
    },
    [twists]: {
      id: twists,
      sourceId: "22525",
      name: "Cinnamon Twists",
      modifierCapabilities: [],
    },
  },
  offers: {
    "taco-bell:offer:22100": {
      id: "taco-bell:offer:22100",
      sourceId: "22100",
      name: "Crunchy Taco",
      kind: "standalone",
      priceCents: 199,
      available: true,
      purchasable: true,
      fulfillment: { fixedItems: [{ itemId: taco, quantity: 1 }], slots: [] },
    },
    "taco-bell:offer:22167": {
      id: "taco-bell:offer:22167",
      sourceId: "22167",
      name: "Beefy 5-Layer Burrito",
      kind: "standalone",
      priceCents: 449,
      available: true,
      purchasable: true,
      fulfillment: { fixedItems: [{ itemId: burrito, quantity: 1 }], slots: [] },
    },
    "taco-bell:offer:22850": {
      id: "taco-bell:offer:22850",
      sourceId: "22850",
      name: "Chalupa Supreme",
      kind: "standalone",
      priceCents: 539,
      available: true,
      purchasable: true,
      fulfillment: { fixedItems: [{ itemId: chalupa, quantity: 1 }], slots: [] },
    },
    "taco-bell:offer:27276": {
      id: "taco-bell:offer:27276",
      sourceId: "27276",
      name: "Supreme Luxe Box™",
      kind: "combo",
      priceCents: 700,
      available: true,
      purchasable: true,
      configurationStatus: "verified",
      fulfillment: {
        fixedItems: [],
        slots: [
          {
            id: "23:0",
            name: "Drink",
            sourceGroupId: "23",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultItemId: "taco-bell:item:22901",
            choices: [
              {
                itemId: agua,
                sourceId: "3717",
                name: "Strawberry Passionfruit Agua Refresca - Medium",
                available: true,
                purchasable: true,
                surchargeCents: 150,
                isGroupDefault: true,
              },
              {
                itemId: pepsiLarge,
                sourceId: "1002",
                name: "Pepsi - Large",
                available: true,
                purchasable: true,
                surchargeCents: 20,
                isGroupDefault: false,
              },
              {
                itemId: pepsiMed,
                sourceId: "1001",
                name: "Pepsi - Medium",
                available: true,
                purchasable: true,
                surchargeCents: 0,
                isGroupDefault: true,
              },
            ],
          },
          {
            id: "139:1",
            name: "Chalupa",
            sourceGroupId: "139",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultItemId: chalupa,
            choices: [
              {
                itemId: chalupa,
                sourceId: "22850",
                name: "Chalupa Supreme",
                available: true,
                purchasable: true,
                surchargeCents: 0,
              },
            ],
          },
          {
            id: "28:2",
            name: "Burrito",
            sourceGroupId: "28",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultItemId: burrito,
            choices: [
              {
                itemId: burrito,
                sourceId: "22167",
                name: "Beefy 5-Layer Burrito",
                available: true,
                purchasable: true,
                surchargeCents: 0,
              },
            ],
          },
          {
            id: "14:3",
            name: "Taco",
            sourceGroupId: "14",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultItemId: taco,
            choices: [
              {
                itemId: taco,
                sourceId: "22100",
                name: "Crunchy Taco",
                available: true,
                purchasable: true,
                surchargeCents: 0,
              },
            ],
          },
          {
            id: "894:4",
            name: "Side",
            sourceGroupId: "894",
            minimumQuantity: 0,
            maximumQuantity: 1,
            defaultItemId: twists,
            choices: [
              {
                itemId: twists,
                sourceId: "22525",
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

const rawCartRecords = [
  {
    id: "22100-abc",
    plu: "22100",
    itemName: "Crunchy Taco",
    qty: 1,
    variant: "Standard",
    maxOrderQuantity: 50,
    modifiers: [
      {
        includedWithStyle: false,
        opt: "proteinOptions",
        ots: true,
        plu: "22040",
      },
    ],
  },
  {
    id: "22167",
    plu: "22167",
    itemName: "Beefy 5-Layer Burrito",
    qty: 1,
    variant: "Standard",
    maxOrderQuantity: 50,
    modifiers: [],
  },
  {
    id: "22850",
    plu: "22850",
    itemName: "Chalupa Supreme",
    qty: 1,
    variant: "Standard",
    maxOrderQuantity: 50,
    modifiers: [],
  },
];

const cart = {
  schemaVersion: OPTIMIZER_SCHEMA_VERSION,
  restaurant: "taco-bell",
  store: { id: "042578" },
  capturedAt: "2026-10-03T00:01:00.000Z",
  status: "ready",
  blockers: [],
  demands: [
    {
      id: "cart-demand:0:22100:root",
      itemId: taco,
      name: "Crunchy Taco",
      quantity: 1,
      modifiers: [
        {
          modifierId: modId,
          sourceId: "22040",
          name: "Black Beans",
          optionGroup: "proteinOptions",
          modifierType: "ADD",
          unitPriceCents: 50,
          quantity: 1,
        },
      ],
      provenance: {},
    },
    {
      id: "cart-demand:1:22167:root",
      itemId: burrito,
      name: "Beefy 5-Layer Burrito",
      quantity: 1,
      modifiers: [],
      provenance: {},
    },
    {
      id: "cart-demand:2:22850:root",
      itemId: chalupa,
      name: "Chalupa Supreme",
      quantity: 1,
      modifiers: [],
      provenance: {},
    },
  ],
};

const candidates = generateCartCandidates(menu, cart);
const solution = solveCartCandidates(cart, candidates);
assert.equal(solution.status, "optimal");
assert.equal(solution.optimizationCents, 700);
assert.equal(solution.modifierCents, 50);
assert.equal(solution.estimatedTotalCents, 750);

const comboRecords = await buildTacoBellCartRecords({
  menu,
  cart,
  solution,
  rawCartRecords,
});
assert.equal(comboRecords.length, 1);
assert.equal(comboRecords[0].variant, "Combo");
assert.equal(comboRecords[0].plu, "27276");
assert.equal(comboRecords[0].qty, 1);
assert.match(comboRecords[0].id, /^27276-[0-9a-f]{64}$/);
const drinkItem = comboRecords[0].items.find((item) => item.groupCode === "23");
assert.equal(drinkItem.plu, "1001");
const tacoItem = comboRecords[0].items.find((item) => item.groupCode === "14");
assert.deepEqual(tacoItem.modifiers, [
  {
    includedWithStyle: false,
    opt: "proteinOptions",
    ots: true,
    plu: "22040",
  },
]);

// Identical plain standalone instances merge into a single record with id === plu.
const standaloneCart = {
  schemaVersion: OPTIMIZER_SCHEMA_VERSION,
  restaurant: "taco-bell",
  store: { id: "042578" },
  capturedAt: "2026-10-03T00:01:00.000Z",
  status: "ready",
  blockers: [],
  demands: [
    {
      id: "cart-demand:0:22850:root",
      itemId: chalupa,
      name: "Chalupa Supreme",
      quantity: 2,
      modifiers: [],
      provenance: {},
    },
  ],
};
const standaloneSolution = {
  status: "optimal",
  instances: [
    {
      candidate: {
        id: "candidate:taco-bell:offer:22850",
        kind: "standalone-offer",
        offerId: "taco-bell:offer:22850",
        offerName: "Chalupa Supreme",
      },
      fulfilledDemands: [
        { demandId: "cart-demand:0:22850:root", position: 0, modifiers: [] },
      ],
    },
    {
      candidate: {
        id: "candidate:taco-bell:offer:22850",
        kind: "standalone-offer",
        offerId: "taco-bell:offer:22850",
        offerName: "Chalupa Supreme",
      },
      fulfilledDemands: [
        { demandId: "cart-demand:0:22850:root", position: 1, modifiers: [] },
      ],
    },
  ],
};
const mergedStandalone = await buildTacoBellCartRecords({
  menu,
  cart: standaloneCart,
  solution: standaloneSolution,
  rawCartRecords: [],
});
assert.equal(mergedStandalone.length, 1);
assert.equal(mergedStandalone[0].id, "22850");
assert.equal(mergedStandalone[0].qty, 2);
assert.equal(mergedStandalone[0].variant, "Standard");

console.log("Taco Bell cart-builder checks passed.");

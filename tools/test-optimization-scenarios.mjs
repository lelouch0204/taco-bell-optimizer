import assert from "node:assert/strict";
import { tacoBellAdapter } from "../extension/optimizer/taco-bell-adapter.js";
import { generateCartCandidates } from "../extension/optimizer/candidate-generator.js";
import { solveCartCandidates } from "../extension/optimizer/solver.js";
import { buildTacoBellCartRecords } from "../extension/optimizer/taco-bell-cart-builder.js";

// Self-contained Store 042578 menu fixture derived from the Independent Menu &
// Pricing Oracle audit (zero dependency on gitignored capture files).
const STORE_ID = "042578";

const DRINK_CHOICES_MED = [
  {
    code: "1001",
    parentCode: "1002Main",
    name: "Pepsi - Medium",
    drinkSize: "MEDIUM",
    groupDefaultItem: true,
    priceCents: 0,
    availableInStore: true,
    purchasable: true,
  },
  {
    code: "1002",
    parentCode: "1002Main",
    name: "Pepsi - Large",
    drinkSize: "LARGE",
    groupDefaultItem: false,
    priceCents: 20,
    availableInStore: true,
    purchasable: true,
  },
  {
    code: "3717",
    parentCode: "3717Main",
    name: "Strawberry Passionfruit Agua Refresca - Medium",
    drinkSize: "MEDIUM",
    groupDefaultItem: true,
    priceCents: 90,
    availableInStore: true,
    purchasable: true,
  },
  {
    code: "1634",
    parentCode: "1634Main",
    name: "Wild Strawberry Freeze - Regular",
    drinkSize: "REGULAR",
    groupDefaultItem: true,
    priceCents: 80,
    availableInStore: true,
    purchasable: true,
  },
  {
    code: "1281",
    parentCode: "1281Main",
    name: "Iced Cinnabon Delights Coffee - Regular",
    drinkSize: "REGULAR",
    groupDefaultItem: true,
    priceCents: 0,
    availableInStore: true,
    purchasable: true,
  },
];

const DRINK_CHOICES_LRG = [
  {
    code: "1002",
    parentCode: "1002Main",
    name: "Pepsi - Large",
    drinkSize: "LARGE",
    groupDefaultItem: true,
    priceCents: 0,
    availableInStore: true,
    purchasable: true,
  },
  {
    code: "3717",
    parentCode: "3717Main",
    name: "Strawberry Passionfruit Agua Refresca - Medium",
    drinkSize: "MEDIUM",
    groupDefaultItem: true,
    priceCents: 70,
    availableInStore: true,
    purchasable: true,
  },
];

const CLASSIC_TACO_CHOICES = [
  {
    code: "22100",
    name: "Crunchy Taco",
    priceCents: 0,
    availableInStore: true,
    purchasable: true,
  },
  {
    code: "22110",
    name: "Soft Taco",
    priceCents: 0,
    availableInStore: true,
    purchasable: true,
  },
  {
    code: "22101",
    name: "Crunchy Taco Supreme",
    priceCents: 90,
    availableInStore: true,
    purchasable: true,
  },
  {
    code: "22172",
    name: "Nacho Cheese Doritos Locos Tacos",
    priceCents: 90,
    availableInStore: true,
    purchasable: true,
  },
];

function itemChoice(code, name, priceCents = 0) {
  return { code, name, priceCents, availableInStore: true, purchasable: true };
}

function liveComboDetail(code, slots) {
  return {
    source: "live",
    storeId: STORE_ID,
    comboRuleValidation: { complete: true, issues: [] },
    comboRule: {
      comboCode: code,
      selectionMode: "selectable",
      slots,
    },
  };
}

function makeMenuSnapshot() {
  const products = [
    { code: "22100", name: "Crunchy Taco", priceCents: 199, availableInStore: true, purchasable: true, modifiable: true },
    { code: "22110", name: "Soft Taco", priceCents: 199, availableInStore: true, purchasable: true },
    { code: "22101", name: "Crunchy Taco Supreme", priceCents: 299, availableInStore: true, purchasable: true },
    { code: "22111", name: "Soft Taco Supreme", priceCents: 299, availableInStore: true, purchasable: true },
    { code: "22172", name: "Nacho Cheese Doritos Locos Tacos", priceCents: 299, availableInStore: true, purchasable: true },
    { code: "22173", name: "Nacho Cheese Doritos Locos Tacos Supreme", priceCents: 399, availableInStore: true, purchasable: true },
    { code: "22167", name: "Beefy 5-Layer Burrito", priceCents: 439, availableInStore: true, purchasable: true },
    { code: "22850", name: "Chalupa Supreme", priceCents: 519, availableInStore: true, purchasable: true, modifiable: true },
    { code: "23153", name: "Black Bean Chalupa Supreme", priceCents: 519, availableInStore: true, purchasable: true },
    { code: "22525", name: "Cinnamon Twists", priceCents: 299, availableInStore: true, purchasable: true },
    { code: "22303", name: "Mexican Pizza", priceCents: 729, availableInStore: true, purchasable: true },
    { code: "22321", name: "Chicken Quesadilla", priceCents: 719, availableInStore: true, purchasable: true },
    { code: "3717", name: "Strawberry Passionfruit Agua Refresca - Medium", priceCents: 449, availableInStore: true, purchasable: true },
    { code: "1634", name: "Wild Strawberry Freeze - Regular", priceCents: 419, availableInStore: true, purchasable: true },
    { code: "1281", name: "Iced Cinnabon Delights Coffee - Regular", priceCents: 499, availableInStore: true, purchasable: true },
    { code: "1001", name: "Pepsi - Medium", priceCents: 249, availableInStore: true, purchasable: true },
    { code: "1002", name: "Pepsi - Large", priceCents: 279, availableInStore: true, purchasable: true },
    { code: "23919", name: "Diablo Ranch Crispy Chicken Crunchwrap Slider", priceCents: 299, availableInStore: true, purchasable: true },

    // Combos
    { code: "27272", name: "Classic Luxe Box™", itemType: "ComboProduct", productType: "Combo", priceCents: 500, availableInStore: true, purchasable: true },
    { code: "27114", name: "Classic Luxe Box™ (Chips)", itemType: "ComboProduct", productType: "Combo", priceCents: 500, availableInStore: true, purchasable: true },
    { code: "27276", name: "Supreme Luxe Box™", itemType: "ComboProduct", productType: "Combo", priceCents: 700, availableInStore: true, purchasable: true },
    {
      code: "27115",
      name: "Supreme Luxe Box™ (Fixed)",
      itemType: "ComboProduct",
      productType: "Combo",
      preconfigured: true,
      priceCents: 700,
      availableInStore: true,
      purchasable: true,
      comboGroups: [
        { id: "23", title: "Drink", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22901", customizable: false },
        { id: "28", title: "Burrito", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22167", customizable: false },
        { id: "139", title: "Chicken Chalupa", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22852", customizable: false },
        { id: "14", title: "Taco", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22100", customizable: false },
      ],
    },
    { code: "22608", name: "3 Crunchy Tacos Combo", itemType: "ComboProduct", productType: "Combo", priceCents: 949, availableInStore: true, purchasable: true },
    { code: "22604", name: "Mexican Pizza Combo", itemType: "ComboProduct", productType: "Combo", priceCents: 1429, availableInStore: true, purchasable: true },
    { code: "22607", name: "Chicken Quesadilla Combo", itemType: "ComboProduct", productType: "Combo", priceCents: 1139, availableInStore: true, purchasable: true },
    { code: "23760", name: "2 Chicken Chalupas Supreme Combo", itemType: "ComboProduct", productType: "Combo", priceCents: 1459, availableInStore: true, purchasable: true },
    { code: "60528", name: "Taco & Burrito Cravings Pack", itemType: "ComboProduct", productType: "Combo", priceCents: 1999, availableInStore: true, purchasable: true },
    { code: "22189", name: "Taco Party Pack", itemType: "ComboProduct", productType: "Combo", priceCents: 2099, availableInStore: true, purchasable: true },
    {
      code: "26055",
      name: "Supreme Variety Taco Party Pack",
      itemType: "ComboProduct",
      productType: "Combo",
      preconfigured: true,
      priceCents: 3399,
      availableInStore: true,
      purchasable: true,
      comboGroups: [
        { id: "29", title: "Crunchy Taco Supreme", minimumQuantity: 6, maximumQuantity: 6, defaultProductCode: "22101", customizable: false },
        { id: "137", title: "Nacho Cheese DLT Supreme", minimumQuantity: 6, maximumQuantity: 6, defaultProductCode: "22173", customizable: false },
      ],
    },
  ];

  const combos = products.filter((product) => product.itemType === "ComboProduct");
  const productDetails = {
    22100: {
      optionGroups: [
        {
          name: "proteinOptions",
          options: [
            {
              code: "22040",
              name: "Black Beans",
              variants: [
                { code: "22040", name: "Black Beans", modifierType: "ADD", priceCents: 50, availableInStore: true },
              ],
            },
          ],
        },
      ],
    },
    22850: {
      optionGroups: [
        {
          name: "addonOptions",
          options: [
            {
              code: "2121",
              name: "Extra Beef",
              variants: [
                { code: "2121", name: "Extra Beef", modifierType: "EXTRA", priceCents: 80, availableInStore: true },
              ],
            },
          ],
        },
      ],
    },
    27272: liveComboDetail("27272", [
      { groupId: "23", position: 0, slotKey: "Drink", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22901", allowedItems: DRINK_CHOICES_MED },
      { groupId: "28", position: 1, slotKey: "Burrito", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22167", allowedItems: [itemChoice("22167", "Beefy 5-Layer Burrito")] },
      { groupId: "14", position: 2, slotKey: "Taco", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22100", allowedItems: CLASSIC_TACO_CHOICES },
      {
        groupId: "894",
        position: 3,
        slotKey: "Side",
        minimumQuantity: 0,
        maximumQuantity: 1,
        defaultProductCode: "22525",
        allowedItems: [
          itemChoice("22525", "Cinnamon Twists", 0),
          itemChoice("22500", "Chips and Nacho Cheese Sauce", 0),
          itemChoice("23318", "Chips and Guacamole", 80),
        ],
      },
    ]),
    27114: liveComboDetail("27114", [
      { groupId: "23", position: 0, slotKey: "Drink", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22901", allowedItems: DRINK_CHOICES_MED },
      { groupId: "28", position: 1, slotKey: "Burrito", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22167", allowedItems: [itemChoice("22167", "Beefy 5-Layer Burrito")] },
      { groupId: "14", position: 2, slotKey: "Taco", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22100", allowedItems: CLASSIC_TACO_CHOICES },
      {
        groupId: "965",
        position: 3,
        slotKey: "Side",
        minimumQuantity: 0,
        maximumQuantity: 1,
        defaultProductCode: "22500",
        allowedItems: [
          itemChoice("22500", "Chips and Nacho Cheese Sauce", 0),
          itemChoice("23318", "Chips and Guacamole", 80),
        ],
      },
    ]),
    27276: liveComboDetail("27276", [
      { groupId: "23", position: 0, slotKey: "Drink", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22901", allowedItems: DRINK_CHOICES_MED },
      {
        groupId: "139",
        position: 1,
        slotKey: "Chalupa",
        minimumQuantity: 0,
        maximumQuantity: 1,
        defaultProductCode: "22852",
        allowedItems: [
          itemChoice("22852", "Chalupa Supreme - Chicken", 0),
          itemChoice("22850", "Chalupa Supreme", 0),
          itemChoice("23153", "Black Bean Chalupa Supreme", 0),
        ],
      },
      { groupId: "28", position: 2, slotKey: "Burrito", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22167", allowedItems: [itemChoice("22167", "Beefy 5-Layer Burrito")] },
      {
        groupId: "14",
        position: 3,
        slotKey: "Taco",
        minimumQuantity: 0,
        maximumQuantity: 1,
        defaultProductCode: "22100",
        allowedItems: [
          itemChoice("22100", "Crunchy Taco", 0),
          itemChoice("22110", "Soft Taco", 0),
          itemChoice("22172", "Nacho Cheese Doritos Locos Tacos", 90),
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
          itemChoice("22525", "Cinnamon Twists", 0),
          itemChoice("22500", "Chips and Nacho Cheese Sauce", 0),
          itemChoice("23318", "Chips and Guacamole", 80),
        ],
      },
    ]),
    22608: liveComboDetail("22608", [
      { groupId: "1", position: 0, slotKey: "Drink", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22902", allowedItems: DRINK_CHOICES_LRG },
      { groupId: "14", position: 1, slotKey: "Taco 1", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22100", allowedItems: CLASSIC_TACO_CHOICES.filter((c) => c.code !== "22101") },
      { groupId: "14", position: 2, slotKey: "Taco 2", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22100", allowedItems: CLASSIC_TACO_CHOICES.filter((c) => c.code !== "22101") },
      { groupId: "14", position: 3, slotKey: "Taco 3", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22100", allowedItems: CLASSIC_TACO_CHOICES.filter((c) => c.code !== "22101") },
    ]),
    22604: liveComboDetail("22604", [
      { groupId: "1", position: 0, slotKey: "Drink", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22902", allowedItems: DRINK_CHOICES_LRG },
      { groupId: "15", position: 1, slotKey: "Pizza", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22303", allowedItems: [itemChoice("22303", "Mexican Pizza")] },
      { groupId: "14", position: 2, slotKey: "Taco 1", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22101", allowedItems: [itemChoice("22101", "Crunchy Taco Supreme")] },
      { groupId: "14", position: 3, slotKey: "Taco 2", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22101", allowedItems: [itemChoice("22101", "Crunchy Taco Supreme")] },
    ]),
    22607: liveComboDetail("22607", [
      { groupId: "1", position: 0, slotKey: "Drink", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22902", allowedItems: DRINK_CHOICES_LRG },
      { groupId: "15", position: 1, slotKey: "Quesadilla", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22321", allowedItems: [itemChoice("22321", "Chicken Quesadilla")] },
      { groupId: "14", position: 2, slotKey: "Taco", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22100", allowedItems: [itemChoice("22100", "Crunchy Taco")] },
    ]),
    23760: liveComboDetail("23760", [
      { groupId: "1", position: 0, slotKey: "Drink", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22902", allowedItems: DRINK_CHOICES_LRG },
      {
        groupId: "139",
        position: 1,
        slotKey: "Chalupa 1",
        minimumQuantity: 0,
        maximumQuantity: 1,
        defaultProductCode: "22852",
        allowedItems: [itemChoice("22852", "Chalupa Supreme - Chicken"), itemChoice("22850", "Chalupa Supreme"), itemChoice("23153", "Black Bean Chalupa Supreme")],
      },
      {
        groupId: "139",
        position: 2,
        slotKey: "Chalupa 2",
        minimumQuantity: 0,
        maximumQuantity: 1,
        defaultProductCode: "22852",
        allowedItems: [itemChoice("22852", "Chalupa Supreme - Chicken"), itemChoice("22850", "Chalupa Supreme"), itemChoice("23153", "Black Bean Chalupa Supreme")],
      },
      { groupId: "14", position: 3, slotKey: "Taco", minimumQuantity: 0, maximumQuantity: 1, defaultProductCode: "22100", allowedItems: [itemChoice("22100", "Crunchy Taco")] },
    ]),
    60528: liveComboDetail("60528", [
      {
        groupId: "73",
        position: 0,
        slotKey: "Tacos",
        minimumQuantity: 4,
        maximumQuantity: 4,
        defaultProductCode: "22100",
        allowedItems: [
          itemChoice("22100", "Crunchy Taco", 0),
          itemChoice("22110", "Soft Taco", 0),
          itemChoice("22172", "Nacho Cheese Doritos Locos Tacos", 90),
        ],
      },
      {
        groupId: "74",
        position: 1,
        slotKey: "Burritos",
        minimumQuantity: 4,
        maximumQuantity: 4,
        defaultProductCode: "22167",
        allowedItems: [itemChoice("22167", "Beefy 5-Layer Burrito", 0)],
      },
    ]),
    22189: liveComboDetail("22189", [
      {
        groupId: "30",
        position: 0,
        slotKey: "Half 1",
        minimumQuantity: 6,
        maximumQuantity: 6,
        defaultProductCode: "22100",
        allowedItems: [itemChoice("22100", "Crunchy Taco", 0), itemChoice("22110", "Soft Taco", 0)],
      },
      {
        groupId: "30",
        position: 1,
        slotKey: "Half 2",
        minimumQuantity: 6,
        maximumQuantity: 6,
        defaultProductCode: "22100",
        allowedItems: [itemChoice("22100", "Crunchy Taco", 0), itemChoice("22110", "Soft Taco", 0)],
      },
    ]),
  };

  return {
    version: 1,
    capturedAt: "2026-10-03T00:00:00.000Z",
    store: { id: STORE_ID },
    products,
    combos,
    productDetails,
  };
}

function makeCart(lines) {
  return {
    status: "ready",
    store: { id: STORE_ID },
    capturedAt: "2026-10-03T00:01:00.000Z",
    lines: lines.map((line, index) => ({
      lineKey: `${index}:${line.productCode}`,
      quantity: 1,
      modifiers: [],
      items: [],
      ...line,
    })),
  };
}

/**
 * Independent brute-force oracle written with zero imports from
 * reverse-index.js, candidate-generator.js, or solver.js.
 */
function independentBruteForceMinCost(menu, cart) {
  const demandedItems = new Map();
  for (const demand of cart.demands) {
    demandedItems.set(
      demand.itemId,
      (demandedItems.get(demand.itemId) || 0) + demand.quantity
    );
  }
  const itemKeys = [...demandedItems.keys()];
  const itemIdx = new Map(itemKeys.map((id, i) => [id, i]));
  const target = itemKeys.map((id) => demandedItems.get(id));

  const vectors = new Map();
  const addOption = (cost, counts) => {
    if (!counts.some((c) => c > 0)) return;
    const key = counts.join(",");
    const prev = vectors.get(key);
    if (prev == null || cost < prev) vectors.set(key, cost);
  };

  for (const offer of Object.values(menu.offers)) {
    if (offer.available !== true || offer.purchasable !== true) continue;
    if (!Number.isInteger(offer.priceCents)) continue;

    if (offer.kind === "standalone") {
      const counts = new Array(itemKeys.length).fill(0);
      for (const fixed of offer.fulfillment.fixedItems) {
        const idx = itemIdx.get(fixed.itemId);
        if (idx != null) counts[idx] += fixed.quantity;
      }
      addOption(offer.priceCents, counts);
      continue;
    }

    if (offer.kind === "combo" && offer.configurationStatus === "verified") {
      const slotOptions = [];
      let validCombo = true;
      for (const slot of offer.fulfillment.slots) {
        const qty = slot.minimumQuantity > 0 ? slot.minimumQuantity : 1;
        const eligible = slot.choices.filter(
          (c) =>
            c.available === true &&
            c.purchasable === true &&
            Number.isInteger(c.surchargeCents)
        );
        if (!eligible.length) {
          validCombo = false;
          break;
        }
        const relevant = eligible.filter((c) => itemIdx.has(c.itemId));
        const cheapest = [...eligible].sort(
          (a, b) => a.surchargeCents - b.surchargeCents
        )[0];
        const picked = new Map();
        for (const c of [...relevant, cheapest]) {
          if (!picked.has(c.itemId)) picked.set(c.itemId, { ...c, qty });
        }
        slotOptions.push([...picked.values()]);
      }
      if (!validCombo) continue;

      const walk = (pos, cost, counts) => {
        if (pos === slotOptions.length) {
          addOption(cost, counts);
          return;
        }
        for (const choice of slotOptions[pos]) {
          const nextCounts = counts.slice();
          const idx = itemIdx.get(choice.itemId);
          if (idx != null) nextCounts[idx] += choice.qty;
          walk(pos + 1, cost + choice.surchargeCents * choice.qty, nextCounts);
        }
      };
      walk(0, offer.priceCents, new Array(itemKeys.length).fill(0));
    }
  }

  const options = [...vectors.entries()].map(([key, cost]) => ({
    cost,
    counts: key.split(",").map(Number),
  }));
  const memo = new Map();
  const solve = (rem) => {
    if (rem.every((v) => v === 0)) return 0;
    const key = rem.join(",");
    if (memo.has(key)) return memo.get(key);
    let best = Infinity;
    for (const opt of options) {
      if (!opt.counts.some((c, i) => c > 0 && rem[i] > 0)) continue;
      const next = rem.map((v, i) => Math.max(0, v - opt.counts[i]));
      const sub = solve(next);
      if (opt.cost + sub < best) best = opt.cost + sub;
    }
    memo.set(key, best);
    return best;
  };
  return solve(target);
}

function runScenario(name, lines, expectedCents, { menuSnapshot = makeMenuSnapshot(), verifyOracle = true, check } = {}) {
  const cartSnapshot = makeCart(lines);
  const input = tacoBellAdapter.createInput(menuSnapshot, cartSnapshot);
  assert.equal(input.ok, true, `${name} input failed: ${[...input.errors, ...input.cart.blockers].join("; ")}`);

  const candidates = generateCartCandidates(input.menu, input.cart);
  assert.equal(candidates.status, "ready", `${name} candidates failed: ${candidates.blockers.join("; ")}`);

  const solution = solveCartCandidates(input.cart, candidates);
  assert.equal(solution.status, "optimal", `${name} solver failed: ${(solution.blockers || []).join("; ")}`);
  assert.equal(
    solution.optimizationCents,
    expectedCents,
    `${name}: expected ${expectedCents}c, got ${solution.optimizationCents}c (${solution.selections.map((s) => `${s.quantity}x ${s.candidate.offerName}`).join(" + ")})`
  );

  if (verifyOracle) {
    const oracleCents = independentBruteForceMinCost(input.menu, input.cart);
    assert.equal(
      oracleCents,
      expectedCents,
      `${name}: independent brute-force oracle returned ${oracleCents}c, expected ${expectedCents}c`
    );
  }

  if (check) check({ input, candidates, solution });
  return { input, candidates, solution };
}

function offerIds(solution) {
  return solution.selections
    .flatMap((entry) => Array(entry.quantity).fill(entry.candidate.offerId.replace("taco-bell:offer:", "")))
    .sort();
}

// S1: Chalupa + Burrito + Taco -> Supreme Luxe Box (27276, NOT fixed 27115)
runScenario(
  "S1 Chalupa+Burrito+Taco",
  [
    { productCode: "22850", name: "Chalupa Supreme" },
    { productCode: "22167", name: "Beefy 5-Layer Burrito" },
    { productCode: "22100", name: "Crunchy Taco" },
  ],
  700,
  {
    check: ({ solution }) => {
      assert.deepEqual(offerIds(solution), ["27276"]);
    },
  }
);

// S2: Only 2 items (Burrito + Taco) -> Classic Luxe Box ($5.00 < $6.38)
runScenario(
  "S2 Burrito+Taco",
  [
    { productCode: "22167", name: "Beefy 5-Layer Burrito" },
    { productCode: "22100", name: "Crunchy Taco" },
  ],
  500,
  {
    check: ({ solution }) => {
      assert.equal(solution.selections.length, 1);
      assert.ok(["27272", "27114"].includes(offerIds(solution)[0]));
    },
  }
);

// S3: Burrito + Soft Taco + Cinnamon Twists + Med Drink -> uniquely 27272 (27114 lacks 22525)
runScenario(
  "S3 Classic Luxe w/ Twists",
  [
    { productCode: "22167", name: "Beefy 5-Layer Burrito" },
    { productCode: "22110", name: "Soft Taco" },
    { productCode: "22525", name: "Cinnamon Twists" },
    { productCode: "1001", name: "Pepsi - Medium" },
  ],
  500,
  {
    check: ({ solution }) => {
      assert.deepEqual(offerIds(solution), ["27272"]);
    },
  }
);

// S4: Value-trap check — 3 Crunchy Tacos + Med Drink is cheaper standalone ($8.46) than 27272+2 ($8.98) or 22608 ($9.49)
runScenario(
  "S4 3 Tacos+Med Drink standalone wins",
  [
    { productCode: "22100", name: "Crunchy Taco", quantity: 3 },
    { productCode: "1001", name: "Pepsi - Medium" },
  ],
  846,
  {
    check: ({ solution }) => {
      assert.deepEqual(offerIds(solution), ["1001", "22100", "22100", "22100"]);
    },
  }
);

// S5: Adding Cinnamon Twists flips winner to 27272 + 2 Crunchy Tacos ($8.98)
runScenario(
  "S5 3 Tacos+Med Drink+Twists",
  [
    { productCode: "22100", name: "Crunchy Taco", quantity: 3 },
    { productCode: "1001", name: "Pepsi - Medium" },
    { productCode: "22525", name: "Cinnamon Twists" },
  ],
  898,
  {
    check: ({ solution }) => {
      assert.deepEqual(offerIds(solution), ["22100", "22100", "27272"]);
    },
  }
);

// S6: Chalupa + 2 Burritos + 2 Tacos -> 1x Supreme + 1x Classic ($12.00)
runScenario(
  "S6 Supreme+Classic combo pair",
  [
    { productCode: "22850", name: "Chalupa Supreme" },
    { productCode: "22167", name: "Beefy 5-Layer Burrito", quantity: 2 },
    { productCode: "22100", name: "Crunchy Taco", quantity: 2 },
  ],
  1200,
  {
    check: ({ solution }) => {
      const ids = offerIds(solution);
      assert.equal(ids.length, 2);
      assert.ok(ids.includes("27276"));
      assert.ok(ids.includes("27272") || ids.includes("27114"));
    },
  }
);

// S7: Combo-only Chips & Guac (23318) + stacked swap surcharges -> 760c (500 + 90 + 90 + 80)
runScenario(
  "S7 Stacked swap surcharges",
  [
    {
      productCode: "27114",
      name: "Classic Luxe Box™ (Chips)",
      items: [
        { productCode: "3717", groupCode: "23", quantity: 1 },
        { productCode: "22167", groupCode: "28", quantity: 1 },
        { productCode: "22172", groupCode: "14", quantity: 1 },
        { productCode: "23318", groupCode: "965", quantity: 1 },
      ],
    },
  ],
  760
);

// S8: Large drink upgrade in Classic Luxe Box (+20c -> 520c)
runScenario(
  "S8 Large drink upgrade",
  [
    { productCode: "22167", name: "Beefy 5-Layer Burrito" },
    { productCode: "22100", name: "Crunchy Taco" },
    { productCode: "1002", name: "Pepsi - Large" },
  ],
  520,
  {
    check: ({ solution }) => {
      assert.equal(solution.selections.length, 1);
      assert.ok(["27272", "27114"].includes(offerIds(solution)[0]));
    },
  }
);

// S9: 1-cent Cravings Pack edge (60528 = 1999c beats 4x Classic Luxe = 2000c),
// and with 4 DLTs (+90c * 4 = 360c -> 2359c vs 2360c!).
runScenario(
  "S9a 4 Tacos+4 Burritos -> 60528 (1c win)",
  [
    { productCode: "22100", name: "Crunchy Taco", quantity: 4 },
    { productCode: "22167", name: "Beefy 5-Layer Burrito", quantity: 4 },
  ],
  1999,
  {
    check: ({ solution }) => {
      assert.deepEqual(offerIds(solution), ["60528"]);
    },
  }
);

runScenario(
  "S9b 4 DLTs+4 Burritos -> 60528 w/ 4x90c surcharge (1c win)",
  [
    { productCode: "22172", name: "Nacho Cheese Doritos Locos Tacos", quantity: 4 },
    { productCode: "22167", name: "Beefy 5-Layer Burrito", quantity: 4 },
  ],
  2359,
  {
    check: ({ solution }) => {
      assert.deepEqual(offerIds(solution), ["60528"]);
    },
  }
);

// S10: Adding 1 Med Drink flips winner from 60528 ($22.48) to 4x Classic Luxe ($20.00)
runScenario(
  "S10 1-drink flip to 4x Classic Luxe",
  [
    { productCode: "22100", name: "Crunchy Taco", quantity: 4 },
    { productCode: "22167", name: "Beefy 5-Layer Burrito", quantity: 4 },
    { productCode: "1001", name: "Pepsi - Medium" },
  ],
  2000,
  {
    check: ({ solution }) => {
      const ids = offerIds(solution);
      assert.equal(ids.length, 4);
      assert.ok(ids.every((id) => id === "27272" || id === "27114"));
    },
  }
);

// S11: 12-taco Party Pack with split cart lines (3+3 Crunchy + 6 Soft -> 2099c)
runScenario(
  "S11 Taco Party Pack split lines",
  [
    { productCode: "22100", name: "Crunchy Taco", quantity: 3 },
    { productCode: "22100", name: "Crunchy Taco", quantity: 3 },
    { productCode: "22110", name: "Soft Taco", quantity: 6 },
  ],
  2099,
  {
    check: ({ solution }) => {
      assert.deepEqual(offerIds(solution), ["22189"]);
    },
  }
);

// S12: Standalone Mexican Pizza ($7.29) — must NOT overbundle into 22604 ($14.29)
runScenario(
  "S12 Mexican Pizza standalone",
  [{ productCode: "22303", name: "Mexican Pizza" }],
  729,
  {
    check: ({ solution }) => {
      assert.deepEqual(offerIds(solution), ["22303"]);
    },
  }
);

// S13: Bad combo in cart repack (22608 $9.49 + 22167 $4.39 + 22525 $2.99 = $16.87 -> $9.18)
runScenario(
  "S13 Suboptimal 22608 repack",
  [
    {
      productCode: "22608",
      name: "3 Crunchy Tacos Combo",
      items: [
        { productCode: "1002", groupCode: "1", quantity: 1 },
        { productCode: "22100", groupCode: "14", quantity: 1 },
        { productCode: "22100", groupCode: "14", quantity: 1 },
        { productCode: "22100", groupCode: "14", quantity: 1 },
      ],
    },
    { productCode: "22167", name: "Beefy 5-Layer Burrito" },
    { productCode: "22525", name: "Cinnamon Twists" },
  ],
  918,
  {
    check: ({ solution }) => {
      assert.deepEqual(offerIds(solution), ["22100", "22100", "27272"]);
    },
  }
);

// S14: 18-item 4-person watch party ($57.82 standalone -> $24.00 via 2x 27276 + 2x 27272)
runScenario(
  "S14 4-person watch party",
  [
    { productCode: "22850", name: "Chalupa Supreme", quantity: 2 },
    { productCode: "22167", name: "Beefy 5-Layer Burrito", quantity: 4 },
    { productCode: "22100", name: "Crunchy Taco", quantity: 4 },
    { productCode: "22525", name: "Cinnamon Twists", quantity: 4 },
    { productCode: "1001", name: "Pepsi - Medium", quantity: 4 },
  ],
  2400,
  {
    check: ({ solution }) => {
      assert.deepEqual(offerIds(solution), ["27272", "27272", "27276", "27276"]);
    },
  }
);

// S15: Fixed 12-taco Supreme Variety Party Pack (26055 = $33.99 vs $41.88 standalone)
runScenario(
  "S15 Fixed Supreme Variety Party Pack",
  [
    { productCode: "22101", name: "Crunchy Taco Supreme", quantity: 6 },
    { productCode: "22173", name: "Nacho Cheese Doritos Locos Tacos Supreme", quantity: 6 },
  ],
  3399,
  {
    check: ({ solution }) => {
      assert.deepEqual(offerIds(solution), ["26055"]);
    },
  }
);

// S16: Paid modifier + unavailable Classic Luxe Boxes -> falls back to Supreme Luxe Box (27276)
// and buildTacoBellCartRecords carries the Black Beans modifier into the taco slot.
const unavailableClassicMenu = makeMenuSnapshot();
for (const product of unavailableClassicMenu.products) {
  if (product.code === "27272" || product.code === "27114") {
    product.availableInStore = false;
  }
}
const s16Lines = [
  { productCode: "22167", name: "Beefy 5-Layer Burrito" },
  {
    productCode: "22100",
    name: "Crunchy Taco",
    modifiers: [{ productCode: "22040", optionGroup: "proteinOptions", quantity: 1 }],
  },
  { productCode: "1001", name: "Pepsi - Medium" },
];
const s16RawCart = [
  { id: "22167", plu: "22167", itemName: "Beefy 5-Layer Burrito", qty: 1, variant: "Standard", maxOrderQuantity: 50, modifiers: [] },
  {
    id: "22100-mod",
    plu: "22100",
    itemName: "Crunchy Taco",
    qty: 1,
    variant: "Standard",
    maxOrderQuantity: 50,
    modifiers: [{ includedWithStyle: false, opt: "proteinOptions", ots: true, plu: "22040" }],
  },
  { id: "1001", plu: "1001", itemName: "Pepsi - Medium", qty: 1, variant: "Standard", maxOrderQuantity: 50, modifiers: [] },
];
const s16 = runScenario("S16 Modifier + unavailable Classic fallback", s16Lines, 700, {
  menuSnapshot: unavailableClassicMenu,
  check: ({ solution }) => {
    assert.deepEqual(offerIds(solution), ["27276"]);
    assert.equal(solution.modifierCents, 50);
    assert.equal(solution.estimatedTotalCents, 750);
  },
});
const s16Records = await buildTacoBellCartRecords({
  menu: s16.input.menu,
  cart: s16.input.cart,
  solution: s16.solution,
  rawCartRecords: s16RawCart,
});
assert.equal(s16Records.length, 1);
assert.equal(s16Records[0].variant, "Combo");
assert.equal(s16Records[0].plu, "27276");
assert.deepEqual(
  s16Records[0].items.find((entry) => entry.groupCode === "14").modifiers,
  [{ includedWithStyle: false, opt: "proteinOptions", ots: true, plu: "22040" }]
);

console.log("All 16 oracle-verified optimization scenarios passed.");

import assert from "node:assert/strict";
import { solveCartCandidates } from "../extension/optimizer/solver.js";

const cart = {
  demands: [
    { id: "taco", quantity: 1 },
    { id: "drink", quantity: 1 },
  ],
};
const candidate = (id, cents, matches) => ({
  id,
  price: { optimizationCents: cents },
  demandMatches: matches,
});
const result = solveCartCandidates(cart, {
  status: "ready",
  candidates: [
    candidate("taco", 299, [
      { demandId: "taco", quantity: 1, fulfillmentKey: "taco" },
    ]),
    candidate("drink", 249, [
      { demandId: "drink", quantity: 1, fulfillmentKey: "drink" },
    ]),
    candidate("combo", 399, [
      { demandId: "taco", quantity: 1, fulfillmentKey: "slot-taco" },
      { demandId: "drink", quantity: 1, fulfillmentKey: "slot-drink" },
    ]),
  ],
});
assert.equal(result.status, "optimal");
assert.equal(result.optimizationCents, 399);
assert.equal(result.selections[0].candidate.id, "combo");

// A swap surcharge belongs to the offer configuration, not the selected item.
// The same NCDLT can therefore be cheaper in Discovery than in Supreme.
const configurationPriceResult = solveCartCandidates(
  { demands: [{ id: "ncdlt", quantity: 1 }] },
  {
    status: "ready",
    candidates: [
      candidate("discovery-ncdlt", 700, [
        { demandId: "ncdlt", quantity: 1, fulfillmentKey: "discovery:slot" },
      ]),
      candidate("supreme-ncdlt", 800, [
        { demandId: "ncdlt", quantity: 1, fulfillmentKey: "supreme:slot" },
      ]),
    ],
  }
);
assert.equal(configurationPriceResult.status, "optimal");
assert.equal(configurationPriceResult.optimizationCents, 700);
assert.equal(
  configurationPriceResult.selections[0].candidate.id,
  "discovery-ncdlt"
);
assert.equal(configurationPriceResult.modifierCents, 0);
assert.equal(configurationPriceResult.estimatedTotalCents, 700);

// Bitmask dominance pruning collapses identical masks and discards dominated
// lower-coverage or higher-cost configurations.
const dominatedResult = solveCartCandidates(
  {
    demands: [
      { id: "taco", quantity: 1 },
      { id: "drink", quantity: 1 },
      { id: "side", quantity: 1 },
    ],
  },
  {
    status: "ready",
    candidates: [
      candidate("full-combo-expensive", 600, [
        { demandId: "taco", quantity: 1, fulfillmentKey: "a:1" },
        { demandId: "drink", quantity: 1, fulfillmentKey: "a:2" },
        { demandId: "side", quantity: 1, fulfillmentKey: "a:3" },
      ]),
      candidate("full-combo-cheap", 500, [
        { demandId: "taco", quantity: 1, fulfillmentKey: "b:1" },
        { demandId: "drink", quantity: 1, fulfillmentKey: "b:2" },
        { demandId: "side", quantity: 1, fulfillmentKey: "b:3" },
      ]),
      candidate("partial-combo-dominated", 500, [
        { demandId: "taco", quantity: 1, fulfillmentKey: "c:1" },
        { demandId: "drink", quantity: 1, fulfillmentKey: "c:2" },
      ]),
      candidate("taco-only-dominated", 550, [
        { demandId: "taco", quantity: 1, fulfillmentKey: "d:1" },
      ]),
      candidate("side-only", 200, [
        { demandId: "side", quantity: 1, fulfillmentKey: "e:1" },
      ]),
    ],
  }
);
assert.equal(dominatedResult.status, "optimal");
assert.equal(dominatedResult.optimizationCents, 500);
assert.equal(dominatedResult.selections[0].candidate.id, "full-combo-cheap");
assert.equal(dominatedResult.exploredStates, 1);

// Modifier cost totals use already-multiplied demand modifier quantities.
const pricedModifierResult = solveCartCandidates(
  {
    demands: [
      {
        id: "taco",
        quantity: 2,
        modifiers: [{ modifierId: "cheese", unitPriceCents: 60, quantity: 2 }],
      },
    ],
  },
  {
    status: "ready",
    candidates: [
      candidate("taco", 200, [
        { demandId: "taco", quantity: 2, fulfillmentKey: "taco" },
      ]),
    ],
  }
);
assert.equal(pricedModifierResult.status, "optimal");
assert.equal(pricedModifierResult.optimizationCents, 200);
assert.equal(pricedModifierResult.modifierCents, 120);
assert.equal(pricedModifierResult.estimatedTotalCents, 320);

const unpricedModifierResult = solveCartCandidates(
  {
    demands: [
      {
        id: "taco",
        quantity: 1,
        modifiers: [
          { modifierId: "mystery", unitPriceCents: null, quantity: 1 },
        ],
      },
    ],
  },
  {
    status: "ready",
    candidates: [
      candidate("taco", 200, [
        { demandId: "taco", quantity: 1, fulfillmentKey: "taco" },
      ]),
    ],
  }
);
assert.equal(unpricedModifierResult.status, "optimal");
assert.equal(unpricedModifierResult.modifierCents, null);
assert.equal(unpricedModifierResult.estimatedTotalCents, null);

// Truncated candidate generation must never be solved as exact optimal.
const limitedResult = solveCartCandidates(
  { demands: [{ id: "taco", quantity: 1 }] },
  {
    status: "ready",
    candidates: [
      {
        ...candidate("taco", 200, [
          { demandId: "taco", quantity: 1, fulfillmentKey: "taco" },
        ]),
        generationLimited: true,
      },
    ],
  }
);
assert.equal(limitedResult.status, "blocked");
assert.match(limitedResult.blockers[0], /safety limit/i);

console.log("Exact solver checks passed.");

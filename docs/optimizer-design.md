# Optimizer design decisions

## Purpose

The extension will read a Taco Bell cart and find a lower-cost collection of
standalone items and valid combo configurations that preserves the requested
food. It is read-only: a person decides whether to apply a recommendation.

This document records the agreed design before optimizer implementation. The
existing capture and cart-reader pipelines remain restaurant-specific; the
optimizer itself should not be.

## Problem formulation

This is a **minimum-cost constrained multiset cover** problem.

Given a cart's normalized demands, choose a non-negative quantity of purchasable
offers that covers every demand while minimizing total price. An offer may be a
standalone item or a particular valid configuration of a combo.

It is related to weighted set cover/multicover and integer linear programming,
not ordinary knapsack:

- Knapsack normally maximizes value under a budget.
- This optimizer minimizes cost while satisfying required food and customization
  constraints.

In abstract form:

```text
minimize     sum(price(offer) * quantity(offer))

subject to   for each demanded item:
             sum(fulfills(offer, item) * quantity(offer)) >= demand(item)

             availability, combo-slot, modifier, and compatibility constraints
```

All money is represented as integer cents, never floating point.

## Restaurant-neutral model

The optimizer consumes a normalized model rather than Taco Bell response
shapes. Restaurant adapters convert a captured menu and cart into this model.

```ts
type ItemKey = string;

type Demand = {
  item: ItemKey;
  quantity: number;
  modifiers?: ModifierDemand[];
};

type Offer = {
  id: string;
  restaurant: string;
  name: string;
  priceCents: number;
  available: boolean;
  fulfills: Fulfillment[];
  constraints?: OfferConstraint[];
};

type Fulfillment = {
  item: ItemKey;
  quantity: number;
  modifierSupport?: ModifierCapability[];
};

type Menu = {
  restaurant: string;
  storeId: string;
  collectedAt: string;
  items: Record<ItemKey, Item>;
  offers: Record<string, Offer>;
};
```

A standalone product is an offer that fulfills one item. A combo is a
configurable offer whose selected slots determine its fulfillments.

```ts
type ConfigurableOffer = {
  baseOfferId: string;
  slots: Array<{
    id: string;
    min: number;
    max: number;
    choices: Array<{
      item: ItemKey;
      available: boolean | null;
      purchasable: boolean | null;
      priceCents: number | null;
    }>;
  }>;
};
```

Taco Bell-specific meanings such as a Luxe Box, `drinkSwap`, product codes, and
the live product-detail schema stay in the Taco Bell adapter.

## Reverse index

Build a reverse index from the normalized menu whenever the menu snapshot is
loaded. It is derived data, not another manually maintained catalog.

```ts
type ReverseIndex = {
  offersForItem: Map<ItemKey, OfferId[]>;
  offersForModifier: Map<ModifierKey, OfferId[]>;
};
```

For any requested food item, this makes it fast to find its standalone offer
and every compatible combo slot. It also lets candidate generation avoid
scanning the full catalog.

The implementation is `extension/optimizer/reverse-index.js`. It retains
ineligible paths with reasons for diagnostics, while its eligible-only queries
exclude unavailable, unpurchasable, unpriced, or unverified configurations.

## Lazy combo configurations

Do not enumerate the Cartesian product of all combo slots when ingesting the
menu. Drinks, sides, proteins, and substitutions can make that unnecessarily
large.

Instead, when optimizing a cart, generate only configurations that can satisfy
at least one outstanding cart demand. A requested Crunchy Taco, for example,
causes only compatible taco-slot alternatives to be considered. The selected
configuration must still obey every slot's min/max and allowed-item rules.

## Solver choice

Start with an exact, dependency-free JavaScript branch-and-bound solver.

1. Normalize the cart into item and modifier demands.
2. Use the reverse index to build cart-relevant candidate offers.
3. Lazily materialize valid combo configurations needed by those demands.
4. Search candidate quantities, pruning branches that cannot beat the best
   current price or cannot cover remaining demands.
5. Return the cheapest valid solution and its fulfillment provenance.

This is practical for the expected problem size: small customer carts and a
small number of relevant offers per requested item. It also gives an exact,
auditable answer without adding a solver dependency to the MV3 extension.

The model deliberately permits a future ILP/CP-SAT/WASM solver replacement if
a restaurant has a materially larger search space. The adapter and normalized
schema do not change in that case.

Greedy weighted-set-cover may later be used as a time-bounded fallback, but it
must be labelled as approximate because it can miss a cheaper combo plus
standalone combination.

## Correctness and product rules

- Include only offers currently available at the selected store.
- Preserve paid modifiers and only use a substitution when its compatibility is
  explicitly known.
- Never infer equivalence from product names.
- Preserve provenance: each recommendation must identify which requested item
  or modifier is fulfilled by each standalone offer or combo slot.
- If a demand or customization cannot be represented confidently, return no
  safe optimization rather than guessing.
- The optimizer reads cart state only when the user invokes it; it does not
  track the cart continuously.
- The optimizer must not change the Taco Bell cart automatically and must not
  involve account, loyalty, payment, or checkout data.

## Extensibility boundary

```text
Restaurant adapter
  raw menu + raw cart
        -> normalized Menu + Demand[]
        -> generic optimizer
        -> recommendation with provenance
```

Each restaurant provides an adapter such as:

```ts
interface RestaurantAdapter<RawMenu, RawCart> {
  normalizeMenu(rawMenu: RawMenu): Menu;
  normalizeCart(rawCart: RawCart, menu: Menu): Demand[];
}
```

The generic engine owns reverse-index creation, candidate pruning, solving,
price comparison, and explanations. A future McDonald's adapter should only
need to map its menu, meal/bundle rules, prices, availability, and cart schema
into the same model.

## Implementation order

1. Add the restaurant-neutral optimizer types and Taco Bell adapter.
2. Convert the normalized cart snapshot into demands, including modifiers and
   combo-slot provenance.
3. Build and test the reverse index.
4. Implement cart-relevant candidate generation and lazy combo configurations.
5. Implement exact branch-and-bound solving with deterministic fixture tests.
6. Add an explanation comparing the current cart to the recommended cart.
7. Expose an explicit Optimize action only after fixture validation.

`extension/optimizer/candidate-generator.js` now implements step 4. It
generates standalone offers and complete combo configurations only when they
can satisfy a cart demand. It preserves all required combo slots by selecting
their eligible defaults when they are not cart-relevant. Modifier-containing
candidates are marked as requiring modifier-price modeling, so a later solver
cannot mistake their base price for their final price.

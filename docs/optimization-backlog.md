# Deferred optimizer refinements

## Pareto/dominance pruning of combo configurations

Status: deferred before implementing the exact solver.

Cart-relevant candidate generation intentionally produces a complete set of
valid combo configurations. This can include many configurations for the same
combo offer: the current cart produced 104 Discovery Luxe Box configurations
and 160 Crispy Chicken Nuggets Deluxe Combo configurations.

Before searching those candidates, prune configurations only when one clearly
dominates another within the same offer:

```text
same offer + same final price
configuration A fulfills a subset of configuration B's requested demands
configuration B preserves every required modifier represented by A
=> discard A
```

Example: if two configurations have the same combo price and one can fulfill
only the requested drink while another can fulfill that drink, a requested taco,
and requested chips, the drink-only configuration cannot be part of a cheaper
solution and can be removed.

Do not prune when the configurations have different final prices, different
modifier compatibility, or incomparable demand coverage. Candidate generation
currently marks modifier-price handling as unresolved, so price-sensitive
pruning must wait until modifier adjustment semantics are modeled.

Implement this as a generic optimizer pass, not Taco Bell-specific logic. It
should operate on candidate fulfillments/demand matches and leave the raw
candidate diagnostics available for explanation and testing.

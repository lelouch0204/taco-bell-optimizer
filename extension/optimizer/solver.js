/** Exact branch-and-bound set-cover solver over cart candidate fulfillments. */
export function solveCartCandidates(cart, candidateResult) {
  if (candidateResult?.status !== "ready")
    return blocked(candidateResult?.blockers || ["Candidates are not ready."]);
  if (
    (candidateResult.candidates || []).some(
      (candidate) => candidate.generationLimited === true
    )
  ) {
    return blocked(["Combo configuration search exceeded the safety limit."]);
  }
  const units = expandDemands(cart.demands || []);
  if (!units.length) return blocked(["Cart has no demands."]);
  const rawOptions = candidateResult.candidates
    .filter((candidate) => Number.isInteger(candidate.price?.optimizationCents))
    .flatMap((candidate) => coverageOptions(candidate, units));
  const options = pruneDominatedOptions(rawOptions);
  const fullMask = (1n << BigInt(units.length)) - 1n;
  const byUnit = units.map((_, index) =>
    options.filter((option) => (option.mask & (1n << BigInt(index))) !== 0n)
  );
  if (byUnit.some((entries) => !entries.length))
    return blocked(["At least one cart demand has no priced candidate."]);

  let best = null;
  const seen = new Map();
  const visit = (remaining, cost, selections) => {
    if (best && cost >= best.cost) return;
    if (remaining === 0n) {
      best = { cost, selections };
      return;
    }
    const unit = hardestUnit(remaining, byUnit);
    for (const option of byUnit[unit]) {
      const covered = option.mask & remaining;
      if (!covered) continue;
      const next = remaining & ~covered;
      const nextCost = cost + option.candidate.price.optimizationCents;
      if (seen.get(next) != null && seen.get(next) <= nextCost) continue;
      seen.set(next, nextCost);
      visit(next, nextCost, [...selections, { option, covered }]);
    }
  };
  visit(fullMask, 0, []);
  if (!best) return blocked(["No candidate combination covers the cart."]);
  const modifierCents = computeModifierCents(cart.demands || []);
  return {
    status: "optimal",
    optimizationCents: best.cost,
    modifierCents,
    estimatedTotalCents:
      modifierCents == null ? null : best.cost + modifierCents,
    modifierPricePolicy: "invariant-excluded",
    selections: summarize(best.selections, units),
    exploredStates: seen.size,
  };
}

function pruneDominatedOptions(options) {
  const bestByMask = new Map();
  for (const option of options) {
    const existing = bestByMask.get(option.mask);
    if (
      !existing ||
      option.candidate.price.optimizationCents <
        existing.candidate.price.optimizationCents ||
      (option.candidate.price.optimizationCents ===
        existing.candidate.price.optimizationCents &&
        option.candidate.id.localeCompare(existing.candidate.id) < 0)
    ) {
      bestByMask.set(option.mask, option);
    }
  }
  const unique = [...bestByMask.values()];
  return unique.filter(
    (option, index) =>
      !unique.some(
        (other, otherIndex) =>
          otherIndex !== index &&
          (option.mask & other.mask) === option.mask &&
          other.candidate.price.optimizationCents <=
            option.candidate.price.optimizationCents
      )
  );
}

function computeModifierCents(demands) {
  let total = 0;
  for (const demand of demands) {
    for (const modifier of demand.modifiers || []) {
      if (
        !Number.isInteger(modifier.unitPriceCents) ||
        !Number.isInteger(modifier.quantity)
      ) {
        return null;
      }
      total += modifier.unitPriceCents * modifier.quantity;
    }
  }
  return total;
}

function coverageOptions(candidate, units) {
  const buckets = new Map();
  for (const match of candidate.demandMatches || []) {
    const key = match.fulfillmentKey || `${match.itemId}:${match.demandId}`;
    const bucket = buckets.get(key) || { capacity: match.quantity, mask: 0n };
    for (let index = 0; index < units.length; index += 1)
      if (units[index].demandId === match.demandId)
        bucket.mask |= 1n << BigInt(index);
    buckets.set(key, bucket);
  }
  let masks = new Set([0n]);
  for (const bucket of buckets.values()) {
    const next = new Set();
    for (const prior of masks)
      for (const subset of subsets(bucket.mask & ~prior, bucket.capacity))
        next.add(prior | subset);
    masks = next;
  }
  const maximal = [...masks].filter(
    (mask) =>
      mask &&
      ![...masks].some((other) => other !== mask && (other | mask) === other)
  );
  return maximal.map((mask) => ({ candidate, mask }));
}

function* subsets(mask, capacity) {
  let subset = mask;
  while (true) {
    if (bitCount(subset) <= capacity) yield subset;
    if (subset === 0n) return;
    subset = (subset - 1n) & mask;
  }
}

function expandDemands(demands) {
  return demands.flatMap((demand) =>
    Array.from({ length: demand.quantity }, (_, position) => ({
      demandId: demand.id,
      position,
      modifiers: demand.modifiers || [],
    }))
  );
}

function hardestUnit(remaining, byUnit) {
  let selected = -1;
  let fewest = Infinity;
  for (let index = 0; index < byUnit.length; index += 1)
    if (remaining & (1n << BigInt(index)) && byUnit[index].length < fewest) {
      selected = index;
      fewest = byUnit[index].length;
    }
  return selected;
}

function summarize(selections, units) {
  const result = new Map();
  for (const { option, covered } of selections) {
    const entry = result.get(option.candidate.id) || {
      candidate: option.candidate,
      quantity: 0,
      fulfilledDemands: [],
    };
    entry.quantity += 1;
    for (let index = 0; index < units.length; index += 1)
      if (covered & (1n << BigInt(index)))
        entry.fulfilledDemands.push(units[index]);
    result.set(option.candidate.id, entry);
  }
  return [...result.values()];
}

function bitCount(mask) {
  let count = 0;
  for (let value = mask; value; value >>= 1n) count += Number(value & 1n);
  return count;
}
function blocked(blockers) {
  return { status: "blocked", blockers, selections: [] };
}

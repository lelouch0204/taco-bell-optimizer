/** Exact branch-and-bound multiset-cover solver over cart candidate fulfillments. */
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
  const demands = (cart.demands || []).filter(
    (demand) => Number.isInteger(demand.quantity) && demand.quantity > 0
  );
  if (!demands.length) return blocked(["Cart has no demands."]);

  const { units, demandOffsets } = expandDemandsWithOffsets(demands);
  const demandIndexById = new Map(
    demands.map((demand, index) => [demand.id, index])
  );
  const rawOptions = candidateResult.candidates
    .filter((candidate) => Number.isInteger(candidate.price?.optimizationCents))
    .flatMap((candidate) =>
      coverageCountOptions(candidate, demands, demandIndexById)
    );
  const options = pruneDominatedCountOptions(rawOptions);
  const byDemand = demands.map((_, index) =>
    options.filter((option) => option.counts[index] > 0)
  );
  if (byDemand.some((entries) => !entries.length))
    return blocked(["At least one cart demand has no priced candidate."]);

  const initialRemaining = demands.map((demand) => demand.quantity);
  let best = null;
  const seen = new Map();
  const visit = (remaining, cost, steps) => {
    if (best && cost >= best.cost) return;
    if (isZeroVector(remaining)) {
      best = { cost, steps };
      return;
    }
    const demandIndex = hardestDemand(remaining, byDemand);
    for (const option of byDemand[demandIndex]) {
      const next = remaining.map((value, index) =>
        value > option.counts[index] ? value - option.counts[index] : 0
      );
      const nextCost = cost + option.candidate.price.optimizationCents;
      if (best && nextCost >= best.cost) continue;
      const stateKey = next.join(",");
      if (seen.get(stateKey) != null && seen.get(stateKey) <= nextCost)
        continue;
      seen.set(stateKey, nextCost);
      const fulfilledDemands = [];
      for (let index = 0; index < demands.length; index += 1) {
        const take = remaining[index] - next[index];
        if (take <= 0) continue;
        const alreadyDone = demands[index].quantity - remaining[index];
        for (let offset = 0; offset < take; offset += 1) {
          fulfilledDemands.push(
            units[demandOffsets[index] + alreadyDone + offset]
          );
        }
      }
      visit(next, nextCost, [
        ...steps,
        { candidate: option.candidate, fulfilledDemands },
      ]);
    }
  };
  visit(initialRemaining, 0, []);
  if (!best) return blocked(["No candidate combination covers the cart."]);
  const modifierCents = computeModifierCents(demands);
  return {
    status: "optimal",
    optimizationCents: best.cost,
    modifierCents,
    estimatedTotalCents:
      modifierCents == null ? null : best.cost + modifierCents,
    modifierPricePolicy: "invariant-excluded",
    selections: summarizeSteps(best.steps),
    instances: best.steps,
    exploredStates: seen.size,
  };
}

function pruneDominatedCountOptions(options) {
  const bestByKey = new Map();
  for (const option of options) {
    const key = option.counts.join(",");
    const existing = bestByKey.get(key);
    if (
      !existing ||
      option.candidate.price.optimizationCents <
        existing.candidate.price.optimizationCents ||
      (option.candidate.price.optimizationCents ===
        existing.candidate.price.optimizationCents &&
        String(option.candidate.id).localeCompare(
          String(existing.candidate.id)
        ) < 0)
    ) {
      bestByKey.set(key, option);
    }
  }
  const unique = [...bestByKey.values()];
  return unique.filter(
    (option, index) =>
      !unique.some(
        (other, otherIndex) =>
          otherIndex !== index &&
          other.candidate.price.optimizationCents <=
            option.candidate.price.optimizationCents &&
          option.counts.every((count, i) => count <= other.counts[i])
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

function coverageCountOptions(candidate, demands, demandIndexById) {
  const buckets = new Map();
  for (const match of candidate.demandMatches || []) {
    const dIdx = demandIndexById.get(match.demandId);
    if (dIdx == null) continue;
    const key = match.fulfillmentKey || `${match.itemId}:${match.demandId}`;
    const offered = Number.isInteger(match.offeredQuantity)
      ? match.offeredQuantity
      : match.quantity;
    const bucket = buckets.get(key) || {
      capacity: offered,
      byDemand: new Map(),
    };
    bucket.capacity = Math.max(bucket.capacity, offered);
    const maxTake = Math.min(demands[dIdx].quantity, match.quantity);
    bucket.byDemand.set(
      dIdx,
      Math.max(bucket.byDemand.get(dIdx) || 0, maxTake)
    );
    buckets.set(key, bucket);
  }

  let vectors = new Map();
  const zero = new Array(demands.length).fill(0);
  vectors.set(zero.join(","), zero);

  for (const bucket of buckets.values()) {
    const entries = [...bucket.byDemand.entries()];
    if (!entries.length) continue;
    const allocs = bucketAllocations(entries, bucket.capacity);
    const nextVectors = new Map();
    for (const prior of vectors.values()) {
      for (const alloc of allocs) {
        const next = prior.slice();
        for (const [dIdx, take] of alloc) {
          next[dIdx] = Math.min(demands[dIdx].quantity, next[dIdx] + take);
        }
        nextVectors.set(next.join(","), next);
      }
    }
    vectors = nextVectors;
  }

  const nonZero = [...vectors.values()].filter((vec) => !isZeroVector(vec));
  const maximal = nonZero.filter(
    (vec, index) =>
      !nonZero.some(
        (other, otherIndex) =>
          otherIndex !== index &&
          vec.every((value, i) => value <= other[i]) &&
          vec.some((value, i) => value < other[i])
      )
  );
  return maximal.map((counts) => ({ candidate, counts }));
}

function bucketAllocations(entries, capacity) {
  const allocs = [[]];
  if (entries.length === 1) {
    const [dIdx, maxTake] = entries[0];
    const take = Math.min(capacity, maxTake);
    if (take > 0) allocs.push([[dIdx, take]]);
    return allocs;
  }
  const current = [];
  const visit = (position, remainingCapacity, skippedAny) => {
    if (position === entries.length) {
      if (current.length > 0 && (!skippedAny || remainingCapacity === 0)) {
        allocs.push(current.slice());
      }
      return;
    }
    const [dIdx, maxTake] = entries[position];
    const upper = Math.min(maxTake, remainingCapacity);
    for (let take = upper; take >= 0; take -= 1) {
      if (take > 0) current.push([dIdx, take]);
      visit(position + 1, remainingCapacity - take, skippedAny || take < maxTake);
      if (take > 0) current.pop();
    }
  };
  visit(0, capacity, false);
  return allocs;
}

function expandDemandsWithOffsets(demands) {
  const units = [];
  const demandOffsets = [];
  for (const demand of demands) {
    demandOffsets.push(units.length);
    for (let position = 0; position < demand.quantity; position += 1) {
      units.push({
        demandId: demand.id,
        position,
        modifiers: demand.modifiers || [],
      });
    }
  }
  return { units, demandOffsets };
}

function isZeroVector(vector) {
  return vector.every((value) => value === 0);
}

function hardestDemand(remaining, byDemand) {
  let selected = -1;
  let fewest = Infinity;
  let largestRemaining = -1;
  for (let index = 0; index < byDemand.length; index += 1) {
    if (remaining[index] <= 0) continue;
    const count = byDemand[index].length;
    if (
      count < fewest ||
      (count === fewest && remaining[index] > largestRemaining)
    ) {
      selected = index;
      fewest = count;
      largestRemaining = remaining[index];
    }
  }
  return selected;
}

function summarizeSteps(steps) {
  const result = new Map();
  for (const step of steps) {
    const entry = result.get(step.candidate.id) || {
      candidate: step.candidate,
      quantity: 0,
      fulfilledDemands: [],
    };
    entry.quantity += 1;
    entry.fulfilledDemands.push(...step.fulfilledDemands);
    result.set(step.candidate.id, entry);
  }
  return [...result.values()];
}

function blocked(blockers) {
  return { status: "blocked", blockers, selections: [] };
}

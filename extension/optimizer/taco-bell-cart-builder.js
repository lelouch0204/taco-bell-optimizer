// Converts an optimal solver solution into Taco Bell IndexedDB cart records
// (`database: "cart"`, `objectStore: "cart"`, `keyPath: "id"`).

function stripMain(code) {
  return String(code).replace(/Main$/, "");
}

function slotIdFromFulfillmentKey(fulfillmentKey) {
  if (typeof fulfillmentKey !== "string") return null;
  const parts = fulfillmentKey.split("\n");
  return parts[3] || null;
}

function findRawNodeByDemandId(demandId, rawCartRecords) {
  const match = /^cart-demand:(\d+):[^:]+:(.+)$/.exec(String(demandId || ""));
  if (!match) return null;
  const lineIndex = Number(match[1]);
  const pathPart = match[2];
  let node = rawCartRecords?.[lineIndex] || null;
  if (!node) return null;
  if (pathPart === "root") return node;
  for (const segment of pathPart.split(".")) {
    const idx = Number(segment);
    if (!Number.isInteger(idx) || !Array.isArray(node.items)) return null;
    node = node.items[idx] || null;
    if (!node) return null;
  }
  return node;
}

function buildModifiersByDemandId(demands, rawCartRecords) {
  const map = new Map();
  for (const demand of demands || []) {
    const rawNode = findRawNodeByDemandId(demand.id, rawCartRecords);
    if (rawNode && Array.isArray(rawNode.modifiers)) {
      map.set(
        demand.id,
        rawNode.modifiers.map((modifier) => ({
          includedWithStyle: modifier.includedWithStyle === true,
          opt: String(modifier.opt || ""),
          ots: modifier.ots === true,
          plu: stripMain(modifier.plu ?? modifier.id ?? modifier.code ?? ""),
          ...(Number.isInteger(modifier.qty) && modifier.qty > 1
            ? { qty: modifier.qty }
            : {}),
        }))
      );
      continue;
    }
    map.set(
      demand.id,
      (demand.modifiers || []).map((modifier) => ({
        includedWithStyle: false,
        opt: String(modifier.optionGroup || ""),
        ots: false,
        plu: stripMain(modifier.sourceId || ""),
      }))
    );
  }
  return map;
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function buildTacoBellCartRecords({
  menu,
  cart,
  solution,
  rawCartRecords = [],
}) {
  if (
    solution?.status !== "optimal" ||
    !Array.isArray(solution.instances) ||
    !solution.instances.length
  ) {
    throw new TypeError(
      "Cannot build cart records without an optimal solution containing instances."
    );
  }

  const modifiersByDemandId = buildModifiersByDemandId(
    cart?.demands || [],
    rawCartRecords
  );
  const merged = new Map();

  for (const instance of solution.instances) {
    const { candidate, fulfilledDemands = [] } = instance;
    const offer = menu?.offers?.[candidate.offerId];
    if (!offer) {
      throw new TypeError(
        `Offer ${candidate.offerId} is missing from normalized menu.`
      );
    }
    const plu = stripMain(offer.sourceId);
    const itemName = candidate.offerName || offer.name;

    if (candidate.kind === "standalone-offer") {
      const unit = fulfilledDemands[0] || null;
      const modifiers = unit
        ? modifiersByDemandId.get(unit.demandId) || []
        : [];
      const key = JSON.stringify({ variant: "Standard", plu, modifiers });
      const existing = merged.get(key);
      if (existing) {
        existing.qty += 1;
      } else {
        merged.set(key, {
          variant: "Standard",
          plu,
          itemName,
          qty: 1,
          modifiers,
        });
      }
      continue;
    }

    if (candidate.kind === "combo-configuration") {
      const remainingUnits = [...fulfilledDemands].sort(
        (left, right) =>
          (right.modifiers?.length || 0) - (left.modifiers?.length || 0)
      );
      const items = [];
      for (const selection of (candidate.selections || []).filter(
        (entry) => entry.quantity > 0
      )) {
        const eligibleDemandIds = (candidate.demandMatches || [])
          .filter(
            (match) =>
              slotIdFromFulfillmentKey(match.fulfillmentKey) ===
              selection.slotId
          )
          .map((match) => match.demandId);
        const matchedUnits = [];
        for (let q = 0; q < selection.quantity; q += 1) {
          const unitIndex = remainingUnits.findIndex((unit) =>
            eligibleDemandIds.includes(unit.demandId)
          );
          if (unitIndex < 0) break;
          matchedUnits.push(remainingUnits.splice(unitIndex, 1)[0]);
        }
        const unit = matchedUnits[0] || null;
        items.push({
          groupCode: String(selection.sourceGroupId),
          modifiers: unit ? modifiersByDemandId.get(unit.demandId) || [] : [],
          plu: stripMain(selection.choiceSourceId),
          qty: selection.quantity,
        });
      }
      const key = JSON.stringify({ variant: "Combo", plu, items });
      const existing = merged.get(key);
      if (existing) {
        existing.qty += 1;
      } else {
        merged.set(key, {
          variant: "Combo",
          plu,
          itemName,
          qty: 1,
          items,
        });
      }
    }
  }

  const records = [];
  for (const entry of merged.values()) {
    if (entry.variant === "Standard") {
      const id =
        entry.modifiers.length === 0
          ? entry.plu
          : `${entry.plu}-${await sha256Hex(
              JSON.stringify({ plu: entry.plu, modifiers: entry.modifiers })
            )}`;
      records.push({
        id,
        itemName: entry.itemName,
        maxOrderQuantity: 50,
        modifiers: entry.modifiers,
        plu: entry.plu,
        qty: entry.qty,
        variant: "Standard",
      });
    } else {
      const id = `${entry.plu}-${await sha256Hex(
        JSON.stringify({ plu: entry.plu, items: entry.items })
      )}`;
      records.push({
        id,
        itemName: entry.itemName,
        items: entry.items,
        maxOrderQuantity: 50,
        modifiers: [],
        plu: entry.plu,
        qty: entry.qty,
        variant: "Combo",
      });
    }
  }

  return records;
}

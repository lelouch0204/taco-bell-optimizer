export function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

export function isObjectMap(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function validateOptimizerMenuEnvelope(menu, schemaVersion) {
  if (!isObjectMap(menu)) return ["Menu is not an object."];

  const errors = [];
  if (menu.schemaVersion !== schemaVersion)
    errors.push("Unsupported optimizer menu schema version.");
  if (!isNonEmptyString(menu.restaurant))
    errors.push("Menu restaurant is missing.");
  if (!isObjectMap(menu.items))
    errors.push("Menu items must be an object map.");
  if (!isObjectMap(menu.offers))
    errors.push("Menu offers must be an object map.");
  return errors;
}

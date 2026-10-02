import { readFile, writeFile } from "node:fs/promises";

const [inputPath, templatePath, rulesPath] = process.argv.slice(2);
if (!inputPath || !templatePath || !rulesPath) {
  throw new Error(
    "Usage: node tools/build-menu-template.mjs <catalog-export> <template-output> <rules-output>"
  );
}

const snapshot = JSON.parse(await readFile(inputPath, "utf8"));
const combos = new Set((snapshot.combos || []).map((combo) => combo.code));
const products = (snapshot.products || []).map(
  ({ code, name, itemType, productType }) => ({
    code,
    name,
    itemType,
    productType,
  })
);
const productDetails = Object.fromEntries(
  Object.values(snapshot.productDetails || {}).map(
    ({ code, name, optionGroups }) => [
      code,
      {
        code,
        name,
        optionGroups: (optionGroups || []).map((group) => ({
          name: group.name,
          options: (group.options || []).map((option) => ({
            code: option.code,
            name: option.name,
            variants: (option.variants || []).map(
              ({ code, name, modifierType }) => ({ code, name, modifierType })
            ),
          })),
        })),
      },
    ]
  )
);
const comboRules = Object.fromEntries(
  Object.values(snapshot.productDetails || {})
    .filter(
      (detail) =>
        combos.has(detail.code) &&
        detail.comboRuleValidation?.complete &&
        detail.comboRule
    )
    .map((detail) => [
      detail.code,
      {
        ...detail.comboRule,
        slots: detail.comboRule.slots.map(({ allowedItems, ...slot }) => slot),
      },
    ])
);

if (!products.length || !Object.keys(comboRules).length)
  throw new Error(
    "The catalog export has no products or validated combo rules."
  );

const generatedAt = snapshot.capturedAt || new Date().toISOString();
await writeFile(
  templatePath,
  `${JSON.stringify(
    {
      schemaVersion: 1,
      generatedAt,
      source: {
        description:
          "Initial generic Taco Bell catalog capture; static identity only.",
        templateVersion: "initial-generic",
      },
      products,
      productDetails,
    },
    null,
    2
  )}\n`
);
await writeFile(
  rulesPath,
  `${JSON.stringify(
    {
      schemaVersion: 1,
      generatedAt,
      source: {
        description:
          "Initial generic Taco Bell product-detail capture; static compatibility only.",
        ruleSetVersion: "initial-generic",
      },
      combos: comboRules,
    },
    null,
    2
  )}\n`
);

console.log(
  `Wrote ${products.length} static products and ${Object.keys(comboRules).length} combo rules.`
);

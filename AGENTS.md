# Taco Bell Optimizer contributor guide

## Project goal

Build a Chrome extension that captures a Taco Bell store menu, reads a user's cart, and eventually finds a lower-cost combination of standalone items and combos that preserves the requested food.

The current milestone is an optimizer-ready, store-specific menu snapshot. Do not begin optimization work until menu capture is complete and validated.

## Repository layout

- `extension/` — unpacked Manifest V3 Chrome extension.
- `extension/page-recorder.js` — runs in Taco Bell's page context; observes JSON responses and performs the product-detail crawl.
- `extension/content-bridge.js` — relays page-context events to the extension.
- `extension/service-worker.js` — persists raw captures and normalizes catalog/detail responses.
- `extension/sidepanel.*` — operator UI for capture, progress, and exports.

## What the live site currently provides

- `.../tacobell/products/menu/0000` returns the full catalog: categories, products, prices, availability, combo defaults, and combo group metadata.
- `.../tacobell/products/{product-code}/0000` returns a product detail record, including customization options and modifier price deltas.
- The initial catalog does not expose all allowed alternatives for every combo slot. Verify the relevant product-detail payloads before making assumptions about substitutions.

Treat these endpoints and schemas as observed implementation details, not a stable public API. Keep parsing defensive and record source URLs/capture times in exports.

## Development workflow

1. Load `extension/` through `chrome://extensions` with Developer mode enabled.
2. After modifying extension files, click Reload on the unpacked extension and refresh Taco Bell before testing.
3. Select a restaurant, capture the catalog, then run **Capture all configurations** from the side panel.
4. Use **Export diagnostics** when debugging payload shape or failed detail requests. Captures are ignored by Git.
5. Do not test while logged in and do not visit checkout. The extension must not collect account, loyalty, payment, or order data.

## Implementation constraints

- Use Manifest V3; keep permissions narrowly scoped to Taco Bell and extension storage.
- Content scripts run in an isolated world. Code that wraps page `fetch`/XHR belongs in the `MAIN` world and must communicate through the bridge.
- Do not depend on DOM selectors for canonical menu data; prefer captured JSON.
- Keep raw diagnostic data separate from normalized snapshots. Never commit capture files or user data.
- Preserve existing user changes. Use `apply_patch` for source edits.
- Add no external dependencies unless they materially reduce complexity and are justified in the PR/hand-off.

## Validation requirements

Before calling a capture complete, confirm:

- every catalog product has a price and availability state;
- all categories are represented;
- product details are captured for every modifiable product, or failures are explicitly listed;
- combos include each required group, min/max quantity, and allowed selections once that schema is confirmed;
- the selected store/location identity and collection timestamp are persisted.

The current detail crawler times out a stalled request after eight seconds and continues. It is intentionally conservative; inspect diagnostics and improve retry/reporting before increasing concurrency.

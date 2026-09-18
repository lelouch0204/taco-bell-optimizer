# Taco Bell Optimizer

## First milestone: menu capture

`extension/` is a Manifest V3 diagnostic extension. It records JSON responses from menu-related Taco Bell requests for the location selected in the browser, then lets you export the raw capture.

### Try it

1. Visit `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
2. Select this repository's `extension` directory.
3. Open Taco Bell's ordering site and select a restaurant. The initial menu request captures its 18-category catalog in one response.
4. Open the side panel and press **Capture unknown combo rules** when the catalog contains a combo absent from `extension/data/combo-rules.json`. It captures only those combo details, two at a time, and makes the results available for this browser session.
5. Use **Export combo-rule candidate** to create a review artifact before deliberately merging validated rules into the checked-in baseline. Use **Capture all configurations** only when you need the complete product-customization diagnostic.

The extension records only the observed `/products/menu/` catalog and `/products/{product-code}/0000` detail responses. Catalog responses are capped at 1.5 MB; product details at 5 MB. Oversized responses are recorded as metadata-only diagnostics, never silently dropped or stored in full. The normalized snapshot retains only fields needed for catalog, configuration, and combo compatibility analysis. Do not log in or visit checkout while capturing.

Combo compatibility rules are defined by `extension/data/combo-rules.schema.json`. A `selectable` rule has live-observed alternatives for every slot. A `fixed` rule is a preconfigured catalog product whose detail response confirms no selectable groups; it records only catalog defaults and never implies substitutions.

`extension/data/menu-template.json` is the bundled static template (product code, name, type, and configuration structure without price or availability). `extension/data/combo-rules.json` is the bundled static compatibility template. The live catalog is matched by product code and supplies only the store overlay: price, availability, and display/purchasable state. Regenerate both static assets from a reviewed generic catalog export with `node tools/build-menu-template.mjs <catalog-export> extension/data/menu-template.json extension/data/combo-rules.json`.

## Combo parsing sequence

```mermaid
sequenceDiagram
  participant TB as Taco Bell page
  participant Recorder as MAIN-world recorder
  participant Bridge as content bridge
  participant Worker as service worker
  participant Session as session rule cache
  participant UI as side panel

  TB->>Recorder: catalog JSON (/products/menu/0000)
  Recorder->>Bridge: catalog body (only recognized endpoint)
  Bridge->>Worker: menu-response
  Worker->>Worker: normalize products, defaults, and group constraints
  Worker->>Session: clear rules only for a new catalog capture

  UI->>Worker: Capture unknown combo rules
  Worker->>TB: request detail for each unruled ComboProduct
  TB->>Recorder: detail JSON (/products/{code}/0000)
  Recorder->>Bridge: body, or metadata if above 5 MB
  Bridge->>Worker: menu-response

  alt detail groups match catalog and every group has swapList
    Worker->>Worker: validate code, slot order, defaults, and min/max
    Worker->>Session: save selectionMode = selectable
  else detail has zero groups and catalog is a preconfigured default-only bundle
    Worker->>Worker: validate every catalog group has a fixed default
    Worker->>Session: save selectionMode = fixed
  else missing, oversized, or structurally inconsistent detail
    Worker->>Session: record diagnostic attempt; do not save a rule
  end

  UI->>Worker: Export combo-rule candidate
  Worker-->>UI: compact rules (codes/slots only; no local price or availability)
```

Rule safety policy:

- `selectable` permits only product codes observed in that slot's `swapList`.
- `fixed` permits only the catalog default product code for each slot.
- `unresolved` products receive no compatibility rule and must not be optimized as a combo.
- Raw diagnostics remain separate from normalized rules. Repeated raw responses may backfill a missing rule, but can never replace a validated session rule with a weaker payload.

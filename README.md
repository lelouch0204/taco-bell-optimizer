# Taco Bell Optimizer

## First milestone: menu capture

`extension/` is a Manifest V3 diagnostic extension. It records JSON responses from menu-related Taco Bell requests for the location selected in the browser, then lets you export the raw capture.

### Try it

1. Visit `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
2. Select this repository's `extension` directory.
3. Open Taco Bell's ordering site and select a restaurant. The initial menu request captures its 18-category catalog in one response.
4. Open the side panel and press **Capture unknown combo rules** when the catalog contains a combo absent from `extension/data/combo-rules.json`. It captures only those combo details, two at a time, and makes the results available for this browser session.
5. Use **Export combo-rule candidate** to create a review artifact before deliberately merging validated rules into the checked-in baseline. Use **Capture all configurations** only when you need the complete product-customization diagnostic.

The extension recognizes `/products/menu/` as the full catalog response, then asks the selected Taco Bell page for product-detail data from `/products/{product-code}/0000`. The exported snapshot includes the allowed ingredient variants and their price deltas. Do not log in or visit checkout while capturing.

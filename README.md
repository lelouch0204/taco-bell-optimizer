# Taco Bell Optimizer

## First milestone: menu capture

`extension/` is a Manifest V3 diagnostic extension. It records JSON responses from menu-related Taco Bell requests for the location selected in the browser, then lets you export the raw capture.

### Try it

1. Visit `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
2. Select this repository's `extension` directory.
3. Open Taco Bell's ordering site and select a restaurant. The initial menu request captures its 18-category catalog in one response.
4. Open the extension side panel and press **Capture all configurations** while the Taco Bell tab is active. It requests the detail response for every modifiable catalog product (two at a time) and skips a stalled request after eight seconds.
5. Wait for the capture count to reach its required total, then press **Export catalog**.

The extension recognizes `/products/menu/` as the full catalog response, then asks the selected Taco Bell page for product-detail data from `/products/{product-code}/0000`. The exported snapshot includes the allowed ingredient variants and their price deltas. Do not log in or visit checkout while capturing.

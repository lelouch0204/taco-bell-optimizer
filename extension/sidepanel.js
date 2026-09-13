const $ = (id) => document.getElementById(id);

async function getCapture() { return chrome.runtime.sendMessage({ type: "get-capture" }); }
function readableBytes(bytes) { return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`; }
async function refresh() {
  const { capture, menuSnapshot } = await getCapture();
  const bytes = capture.responses.reduce((total, response) => total + response.bytes, 0);
  $("count").textContent = menuSnapshot ? `${menuSnapshot.completeness.uniqueProductCount} products in ${menuSnapshot.completeness.categoryCount} categories` : capture.responses.length;
  $("bytes").textContent = readableBytes(bytes);
  const config = menuSnapshot?.completeness.configuration;
  $("status").textContent = menuSnapshot
    ? `Catalog complete. ${menuSnapshot.combos.length} combos/party packs found. Configuration details: ${config.capturedProductCount}/${config.requiredProductCount}.`
    : "No complete menu-catalog response captured yet.";
}
$("refresh").addEventListener("click", refresh);
$("capture-config").addEventListener("click", async () => {
  const { menuSnapshot } = await getCapture();
  if (!menuSnapshot) return;
  const productCodes = menuSnapshot.products.filter((product) => product.modifiable).map((product) => product.code);
  const result = await chrome.runtime.sendMessage({ type: "crawl-configurations", productCodes });
  $("status").textContent = result.ok ? `Capturing details for ${result.total} configurable products…` : result.error;
});
$("clear").addEventListener("click", async () => { await chrome.runtime.sendMessage({ type: "clear-capture" }); refresh(); });
function downloadJson(data, prefix) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob); link.download = `${prefix}-${Date.now()}.json`; link.click(); URL.revokeObjectURL(link.href);
}
$("export").addEventListener("click", async () => {
  const { capture, menuSnapshot } = await getCapture();
  downloadJson(menuSnapshot || capture, "taco-bell-menu-catalog");
});
$("export-raw").addEventListener("click", async () => {
  const { capture } = await getCapture();
  downloadJson(capture, "taco-bell-menu-diagnostics");
});
refresh();

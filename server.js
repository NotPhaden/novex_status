const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const PORT = Number(process.env.PORT || 3000);
const SOURCE_URL = process.env.NOVEX_SOURCE_URL;
if (!SOURCE_URL) throw new Error("Set NOVEX_SOURCE_URL to the status page URL before starting NOVEX.");
const REFRESH_MS = 30_000;
const CACHE_FILE = path.join(__dirname, "status-cache.json");
const PROFILE_DIR = path.join(__dirname, ".novex-browser-profile");

let cache = null;
let refreshing = false;
let browserContext = null;
let sourcePage = null;

async function parseSourcePage(page) {
  // Prefer the source site's actual status rows. The screenshot shows
  // li.cStatus_row with .cStatus_name and .cStatus_st children.
  const rows = await page.locator("li.cStatus_row").evaluateAll(items =>
    items.map(row => ({
      name: row.querySelector(".cStatus_name")?.textContent?.replace(/\s+/g, " ").trim() || "",
      status: row.querySelector(".cStatus_st")?.textContent?.replace(/\s+/g, " ").trim() || ""
    })).filter(row => row.name && row.status)
  );

  const findStatus = (matcher) => rows.find(row => matcher.test(row.name));
  const rob = findStatus(/^rob\s*run$/i);
  const spoofer = findStatus(/(?:novex\s*)?spoofer/i);

  if (!rob) {
    // Fallback for source pages that do not expose the expected row classes.
    const text = (await page.locator("body").innerText({ timeout: 15000 })).replace(/\s+/g, " ").trim();
    const match = text.match(/\bRob\s+Run\s*(Undetected|Updating|Detected|Maintenance|Down)\b/i);
    if (!match) throw new Error("Rob Run status not found in the rendered source page.");
    return {
      products: {
        robRun: { name: "Rob Run", status: normalize(match[1]) },
        novexSpoofer: spoofer ? { name: "Novex Spoofer", status: normalize(spoofer.status) } : null
      },
      sourceUpdated: null
    };
  }

  return {
    products: {
      robRun: { name: "Rob Run", status: normalize(rob.status) },
      // The second product is optional. Its absence must not block Rob Run.
      novexSpoofer: spoofer ? { name: "Novex Spoofer", status: normalize(spoofer.status) } : null
    },
    sourceUpdated: null
  };
}
function normalize(s) {
  return s[0].toUpperCase() + s.slice(1).toLowerCase();
}

async function startBrowser() {
  console.log("Starting visible Chromium for NOVEX status sync...");
  browserContext = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless: false,
    viewport: { width: 1365, height: 900 },
    args: ["--disable-blink-features=AutomationControlled"]
  });
  sourcePage = browserContext.pages()[0] || await browserContext.newPage();
  sourcePage.setDefaultNavigationTimeout(60000);
  sourcePage.setDefaultTimeout(30000);
  await sourcePage.goto(SOURCE_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
  console.log("Status source opened in Chromium.");
  console.log("If the source shows a verification page, complete it in the opened browser. NOVEX will then sync automatically.");
}

async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    if (!sourcePage || sourcePage.isClosed()) throw new Error("NOVEX source browser page is not available.");
    // Reload the configured source in a real browser context, retaining its cookies.
    await sourcePage.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
    await sourcePage.waitForTimeout(1800);
    const title = await sourcePage.title().catch(() => "");
    const text = await sourcePage.locator("body").innerText({ timeout: 15000 });
    if (/just a moment|verify you are human|checking your browser|access denied/i.test(text) && !/Rob\s+Run/i.test(text)) {
      throw new Error("The status source is showing a browser verification/block page. Complete verification in the Chromium window.");
    }
    const parsed = await parseSourcePage(sourcePage);
    cache = {
      ...parsed,
      fetchedAt: new Date().toISOString(),
      stale: false,
      refreshError: null
    };
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
    console.log(new Date().toISOString(), "NOVEX synced:", parsed.products.robRun.status, "/", parsed.products.novexSpoofer.status);
  } catch (err) {
    console.error("Status refresh failed:", err.message);
    if (cache) cache = { ...cache, stale: true, refreshError: err.message };
  } finally {
    refreshing = false;
  }
}

try {
  if (fs.existsSync(CACHE_FILE)) {
    cache = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
    // Normalize any previous second-product cache key to the NOVEX public key.
    if (cache?.products && !cache.products.novexSpoofer) {
      const previousKey = Object.keys(cache.products).find(key => key !== "robRun");
      if (previousKey) {
        cache.products.novexSpoofer = cache.products[previousKey];
        delete cache.products[previousKey];
      }
    }
    if (cache?.products?.novexSpoofer) cache.products.novexSpoofer.name = "Novex Spoofer";
    delete cache.source;
  }
} catch { cache = null; }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (url.pathname === "/api/status") {
    res.writeHead(cache ? 200 : 503, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify(cache || { error: "No successful sync yet. Check the opened NOVEX browser window." }));
    return;
  }
  if (url.pathname === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, cached: Boolean(cache), fetchedAt: cache?.fetchedAt || null }));
    return;
  }
  const file = url.pathname === "/" ? path.join(__dirname, "public", "index.html") : path.join(__dirname, "public", path.basename(url.pathname));
  if (!file.startsWith(path.join(__dirname, "public"))) { res.writeHead(403); res.end("Forbidden"); return; }
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404); res.end("Not found"); return; }
    res.writeHead(200, { "content-type": file.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream", "cache-control": "no-store" });
    res.end(body);
  });
});

server.listen(PORT, () => console.log(`NOVEX Status running at http://localhost:${PORT}`));

(async () => {
  try {
    await startBrowser();
    await refresh();
    setInterval(refresh, REFRESH_MS);
  } catch (err) {
    console.error("Could not start NOVEX browser:", err.message);
    console.error("Run: npx playwright install chromium");
  }
})();

process.on("SIGINT", async () => {
  console.log("\nClosing NOVEX...");
  try { if (browserContext) await browserContext.close(); } catch {}
  server.close(() => process.exit(0));
});

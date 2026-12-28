require("dotenv").config();
const { chromium } = require("playwright");
const path = require("node:path");

const API_URL = `${(process.env.NOVEX_VERCEL_URL || "").replace(/\/+$/, "")}/api/push`;
const PUSH_SECRET = process.env.NOVEX_PUSH_SECRET;
const PRIMARY_SOURCE = process.env.NOVEX_SOURCE_URL || "https://status.klar.gg/";
const FALLBACK_SOURCE = process.env.NOVEX_FALLBACK_URL || "https://klar.gg/status/";
const REFRESH_MS = Math.max(15, Number(process.env.NOVEX_REFRESH_SECONDS || 30)) * 1000;
const PROFILE = path.join(__dirname, ".browser-profile");
const VALID = ["Undetected", "Updating", "Detected", "Maintenance", "Down"];

if (!process.env.NOVEX_VERCEL_URL || !PUSH_SECRET) {
  console.error("Configure NOVEX_VERCEL_URL and NOVEX_PUSH_SECRET in worker/.env first.");
  process.exit(1);
}

function findStatus(text, regex, label) {
  const match = text.match(regex);
  if (!match) throw new Error(`${label}: status not found in source page.`);
  const value = match[1].toLowerCase();
  return VALID.find(x => x.toLowerCase() === value);
}

function parseStatuses(raw) {
  const text = raw.replace(/\s+/g, " ").trim();
  const robRun = findStatus(
    text,
    /\bRob\s+Run\b[\s:–—-]*(Undetected|Updating|Detected|Maintenance|Down)\b/i,
    "Rob Run"
  );
  const spoofer = findStatus(
    text,
    /\b(?:klar\s+)?Spoofer\b(?:\s*\([^)]*\))?[\s:–—-]*(Undetected|Updating|Detected|Maintenance|Down)\b/i,
    "Spoofer"
  );
  return { robRun, spoofer };
}

async function readSource(page, url) {
  console.log(`\nOpening source: ${url}`);
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(2500);
  let body = await page.locator("body").innerText({ timeout: 30000 }).catch(() => "");
  if (/verify you are human|checking your browser|attention required|cloudflare/i.test(body) &&
      !/\bRob\s+Run\b/i.test(body)) {
    console.log("Browser verification detected. Complete it in the Chromium window; retrying shortly...");
    for (let i = 0; i < 24; i++) {
      await page.waitForTimeout(5000);
      body = await page.locator("body").innerText({ timeout: 30000 }).catch(() => "");
      if (/\bRob\s+Run\b/i.test(body)) break;
    }
  }
  return body;
}

async function push(statuses, sourceUrl) {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${PUSH_SECRET}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      products: {
        robRun: { status: statuses.robRun },
        novexSpoofer: { status: statuses.spoofer }
      },
      sourceUrl
    })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Vercel API HTTP ${response.status}`);
  console.log(`✓ Sent to Vercel | Rob Run: ${statuses.robRun} | Spoofer: ${statuses.spoofer} | ${result.fetchedAt}`);
}

async function main() {
  const context = await chromium.launchPersistentContext(PROFILE, {
    headless: false,
    viewport: { width: 1365, height: 900 },
    args: ["--disable-blink-features=AutomationControlled"]
  });
  const page = context.pages()[0] || await context.newPage();
  page.setDefaultNavigationTimeout(90000);

  let activeSource = PRIMARY_SOURCE;
  async function sync() {
    try {
      let body;
      try {
        body = await readSource(page, activeSource);
        const parsed = parseStatuses(body);
        await push(parsed, activeSource);
        return;
      } catch (primaryError) {
        if (activeSource === FALLBACK_SOURCE) throw primaryError;
        console.warn(`Primary source failed: ${primaryError.message}`);
        console.log("Trying fallback status page...");
        body = await readSource(page, FALLBACK_SOURCE);
        const parsed = parseStatuses(body);
        activeSource = FALLBACK_SOURCE;
        await push(parsed, activeSource);
      }
    } catch (error) {
      console.error(`✗ Sync failed: ${error.message}`);
      console.error("Dashboard will keep showing the last saved status and mark it as stale after 90 seconds.");
    }
  }

  console.log("NOVEX Worker started. Keep this window and the Chromium window open.");
  console.log(`Dashboard API: ${API_URL}`);
  await sync();
  setInterval(sync, REFRESH_MS);

  const shutdown = async () => {
    console.log("\nStopping NOVEX worker...");
    await context.close().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});

const CACHE_TTL = 15_000;
let cache = null;
let cachedAt = 0;

function htmlToText(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}
function statusFor(text, productPattern) {
  const match = text.match(productPattern);
  return match ? match[1][0].toUpperCase() + match[1].slice(1).toLowerCase() : null;
}
function parse(html) {
  const text = htmlToText(html);
  const robRun = statusFor(text, /\bRob\s+Run\b[\s:–-]*(Undetected|Updating|Detected|Maintenance|Down)\b/i);
  let spoofer = statusFor(text, /\b(?:Novex\s+)?Spoofer\b(?:\s*\([^)]*\))?[\s:–-]*(Undetected|Updating|Detected|Maintenance|Down)\b/i);
  if (!robRun || !spoofer) {
    throw new Error("Nu am putut identifica ambele statusuri în pagina sursă. Sursa poate necesita JavaScript sau structura ei s-a schimbat.");
  }
  const updated = text.match(/Last updated\s+(.+?)(?=\s+(?:Rob Run|Rust|WARDOGS|Novex Spoofer)\b)/i);
  return {
    products: {
      robRun: { name: "Rob Run", status: robRun },
      novexSpoofer: { name: "Novex Spoofer", status: spoofer }
    },
    sourceUpdated: updated ? updated[1] : null
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const sourceUrl = process.env.NOVEX_SOURCE_URL;
  if (!sourceUrl) return res.status(500).json({ error: "Lipsește variabila NOVEX_SOURCE_URL din Vercel → Settings → Environment Variables." });

  if (cache && Date.now() - cachedAt < CACHE_TTL) {
    return res.status(200).json({ ...cache, stale: false, cached: true });
  }

  try {
    const target = new URL(sourceUrl);
    if (!["http:", "https:"].includes(target.protocol)) throw new Error("NOVEX_SOURCE_URL trebuie să fie un URL HTTP(S).");
    const response = await fetch(target, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; NOVEXStatus/2.0; +https://vercel.com)",
        "Accept": "text/html,application/xhtml+xml"
      },
      signal: AbortSignal.timeout(12_000)
    });
    if (!response.ok) throw new Error(`Pagina sursă a răspuns cu HTTP ${response.status}.`);
    const html = await response.text();
    const parsed = parse(html);
    cache = { ...parsed, fetchedAt: new Date().toISOString(), stale: false, refreshError: null };
    cachedAt = Date.now();
    return res.status(200).json({ ...cache, cached: false });
  } catch (error) {
    if (cache) return res.status(200).json({ ...cache, stale: true, refreshError: error.message, cached: true });
    return res.status(502).json({ error: error.message || "Nu s-a putut citi pagina sursă." });
  }
};

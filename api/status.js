const SOURCE_URL = "https://klar.gg/status/";
const STATUS_WORDS = "(Undetected|Updating|Detected|Maintenance|Down)";

function decodeEntities(value) {
  return value
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/[\u00a0\s]+/g, " ")
  ).trim();
}

function extractStatus(text, expression, label) {
  const match = text.match(expression);
  if (!match) throw new Error(`Could not find ${label} status in the source page.`);
  return match[1][0].toUpperCase() + match[1].slice(1).toLowerCase();
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  // Let Vercel's CDN cache this response briefly to avoid repeatedly hitting the source.
  res.setHeader("Cache-Control", "public, s-maxage=20, stale-while-revalidate=40");

  try {
    const upstream = await fetch(SOURCE_URL, {
      method: "GET",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; NOVEXStatusMonitor/1.0)",
        "Accept": "text/html,application/xhtml+xml"
      },
      signal: AbortSignal.timeout(12000)
    });

    if (!upstream.ok) {
      return res.status(502).json({
        error: `The status source returned HTTP ${upstream.status}.`
      });
    }

    const html = await upstream.text();
    const text = htmlToText(html);

    if (/just a moment|verify you are human|checking your browser|access denied/i.test(text) &&
        !/\bRob\s+Run\b/i.test(text)) {
      return res.status(502).json({
        error: "The source is blocking automated requests with a browser verification page."
      });
    }

    const robRun = extractStatus(
      text,
      new RegExp("\\bRob\\s+Run\\s*" + STATUS_WORDS, "i"),
      "Rob Run"
    );

    // The source labels this product "klar Spoofer (Spoofer)".
    const novexSpoofer = extractStatus(
      text,
      new RegExp("\\bSpoofer\\s*\\(\\s*Spoofer\\s*\\)\\s*" + STATUS_WORDS, "i"),
      "Spoofer"
    );

    const updatedMatch = text.match(/\bLast updated\s+(.+?)(?=\s+(?:klarpex|ARC Raiders|Rob Run)\b)/i);

    return res.status(200).json({
      ok: true,
      source: SOURCE_URL,
      fetchedAt: new Date().toISOString(),
      sourceUpdated: updatedMatch ? updatedMatch[1].trim() : null,
      products: {
        robRun: { name: "Rob Run", status: robRun },
        novexSpoofer: { name: "Novex Spoofer", status: novexSpoofer }
      }
    });
  } catch (error) {
    return res.status(502).json({
      error: error.name === "TimeoutError"
        ? "The status source did not respond within 12 seconds."
        : `Could not read the status source: ${error.message}`
    });
  }
};

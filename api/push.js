const crypto = require("node:crypto");

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const expected = process.env.NOVEX_PUSH_SECRET;
  const provided = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!expected || !safeEqual(provided, expected)) {
    return res.status(401).json({ error: "Unauthorized worker" });
  }

  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!redisUrl || !redisToken) {
    return res.status(500).json({ error: "Storage is not configured. Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in Vercel." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const allowed = ["Undetected", "Updating", "Detected", "Maintenance", "Down"];
    const rob = body?.products?.robRun?.status;
    const spoof = body?.products?.novexSpoofer?.status;
    if (!allowed.includes(rob) || !allowed.includes(spoof)) {
      return res.status(400).json({ error: "Invalid payload: expected Rob Run and Spoofer statuses." });
    }

    const record = {
      products: {
        robRun: { name: "Rob Run", status: rob },
        novexSpoofer: { name: "Novex Spoofer", status: spoof }
      },
      sourceUrl: String(body.sourceUrl || "").slice(0, 500),
      fetchedAt: new Date().toISOString()
    };

    const redis = await fetch(redisUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(["SET", "novex:status:v1", JSON.stringify(record), "EX", "864000"])
    });
    const result = await redis.json();
    if (!redis.ok || result.error) throw new Error(result.error || `Redis HTTP ${redis.status}`);
    return res.status(200).json({ ok: true, fetchedAt: record.fetchedAt });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Could not save status." });
  }
};

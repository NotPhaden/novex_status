module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!redisUrl || !redisToken) {
    return res.status(500).json({ error: "Storage is not configured. Configure Upstash Redis in Vercel." });
  }

  try {
    const response = await fetch(redisUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(["GET", "novex:status:v1"])
    });
    const result = await response.json();
    if (!response.ok || result.error) throw new Error(result.error || `Redis HTTP ${response.status}`);
    if (!result.result) {
      return res.status(503).json({ error: "Nu există încă date. Pornește worker-ul NOVEX de pe PC." });
    }

    const data = JSON.parse(result.result);
    const ageMs = Date.now() - new Date(data.fetchedAt).getTime();
    return res.status(200).json({
      ...data,
      stale: !Number.isFinite(ageMs) || ageMs > 90_000,
      ageSeconds: Number.isFinite(ageMs) ? Math.max(0, Math.floor(ageMs / 1000)) : null
    });
  } catch (error) {
    return res.status(502).json({ error: error.message || "Could not read status storage." });
  }
};

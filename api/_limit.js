// A small per-visitor rate limit for the endpoints that cost money (the language model and the voice).
// Only active on Vercel; local development is never limited. Best effort: each serverless instance keeps its own count.
const hits = new Map();
export function limited(req, res, perMinute = 90) {
  if (!process.env.VERCEL) return false;
  const ip = String(req.headers?.["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  if (recent.length > perMinute) { res.status(429).json({ error: "Too many requests, slow down." }); return true; }
  return false;
}

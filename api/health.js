// Reports which live services work. Never returns the keys themselves.
// Sarvam is checked for real (a two-letter voice request, cached for 5 minutes), so "no credits" or a bad key shows up
// as Sarvam being off instead of the app trying it on every turn.
let sarvamCheck = { at: 0, ok: false, reason: "" };

async function checkSarvam(key) {
  if (Date.now() - sarvamCheck.at < 5 * 60 * 1000) return sarvamCheck;
  try {
    const r = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: { "api-subscription-key": key, "content-type": "application/json" },
      body: JSON.stringify({ text: "ok", target_language_code: "en-IN", model: process.env.SARVAM_TTS_MODEL || "bulbul:v3", speaker: process.env.SARVAM_TTS_SPEAKER || "neha" }),
      signal: AbortSignal.timeout(4000),
    });
    const j = r.ok ? null : await r.json().catch(() => null);
    sarvamCheck = { at: Date.now(), ok: r.ok, reason: r.ok ? "" : r.status === 402 ? "no credits" : r.status === 401 || r.status === 403 ? "key rejected" : (j?.error?.message || `error ${r.status}`) };
  } catch (e) {
    sarvamCheck = { at: Date.now(), ok: false, reason: "unreachable" };
  }
  return sarvamCheck;
}

export default async function handler(req, res) {
  const llm = process.env.ANTHROPIC_API_KEY ? "Claude" : process.env.OPENAI_API_KEY ? "OpenAI" : null;
  let sarvam = false, sarvamReason = "no key";
  if (process.env.SARVAM_API_KEY) {
    const c = await checkSarvam(process.env.SARVAM_API_KEY);
    sarvam = c.ok; sarvamReason = c.reason;
  }
  res.status(200).json({ llm: Boolean(llm), llmName: llm, sarvam, sarvamReason: sarvam ? undefined : sarvamReason });
}

// Speech to text through Sarvam (Saarika). Auto-detects the language. Optional, like tts.
import { limited } from "./_limit.js";
export const config = { api: { bodyParser: false } };

async function readBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  if (limited(req, res)) return;
  const key = process.env.SARVAM_API_KEY;
  if (!key) return res.status(503).json({ error: "no key" });
  try {
    const audio = await readBody(req);
    const type = (req.headers["content-type"] || "audio/webm").split(";")[0];
    const form = new FormData();
    form.append("file", new Blob([audio], { type }), "speech.webm");
    form.append("model", process.env.SARVAM_STT_MODEL || "saarika:v2.5");
    form.append("language_code", "unknown");
    const r = await fetch("https://api.sarvam.ai/speech-to-text", {
      method: "POST",
      headers: { "api-subscription-key": key },
      body: form,
    });
    const j = await r.json();
    if (!r.ok) return res.status(r.status).json({ error: j?.error?.message || "stt failed" });
    return res.status(200).json({ transcript: j.transcript || "", language_code: j.language_code || null });
  } catch (e) {
    return res.status(502).json({ error: String(e) });
  }
}

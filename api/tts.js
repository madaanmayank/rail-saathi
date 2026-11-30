// Text to speech through Sarvam (Bulbul). Optional: without SARVAM_API_KEY the app uses browser speech.
import { limited } from "./_limit.js";
export default async function handler(req, res) {
  if (limited(req, res)) return;
  const key = process.env.SARVAM_API_KEY;
  if (!key) return res.status(503).json({ error: "no key" });
  const { text, lang = "hi-IN", pace = 1, speaker } = req.body || {};
  if (!text) return res.status(400).json({ error: "text required" });
  try {
    const r = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: { "api-subscription-key": key, "content-type": "application/json" },
      body: JSON.stringify({
        text: String(text).slice(0, 1500),
        target_language_code: lang,
        model: process.env.SARVAM_TTS_MODEL || "bulbul:v3",
        speaker: speaker || process.env.SARVAM_TTS_SPEAKER || "neha",
        pace,
        output_audio_codec: "mp3",
      }),
    });
    const j = await r.json();
    if (!r.ok) return res.status(r.status).json({ error: j?.error?.message || "tts failed" });
    return res.status(200).json({ audio: (j.audios || [])[0] || null, mime: "audio/mpeg" });
  } catch (e) {
    return res.status(502).json({ error: String(e) });
  }
}

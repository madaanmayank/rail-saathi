// One-time: speaks the welcome-page example sentences with the Sarvam voice and saves them as static files.
// The page plays these files; it never calls a voice model. Re-run only if the sentences change:
//   node scripts/make-welcome-audio.mjs        (needs SARVAM_API_KEY in .env.local)
import fs from "node:fs";
import path from "node:path";

const env = Object.fromEntries(
  fs.readFileSync(".env.local", "utf8").split("\n").map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, "")]),
);
const key = env.SARVAM_API_KEY;
if (!key) throw new Error("SARVAM_API_KEY missing in .env.local");

// id, language code, the sentence exactly as the page shows it
const CLIPS = [
  ["sc-0", "en-IN", "I need two tickets to Patna for tomorrow night."],
  ["sc-1", "ta-IN", "எனக்கு நாளைக்கு Chennai போகணும், night train இருக்கா?"],
  ["sc-2", "gu-IN", "મારે આવતીકાલે અમદાવાદ જવું છે, બે ટિકિટ જોઈએ છે."],
  ["sc-3", "hi-IN", "मुझे Delhi से Patna जाना है, कल की ticket चाहिए।"],
  ["sc-4", "pa-IN", "ਮੈਨੂੰ ਕੱਲ੍ਹ ਅੰਮ੍ਰਿਤਸਰ ਜਾਣਾ ਹੈ, ਇੱਕ ਟਿਕਟ ਚਾਹੀਦੀ ਹੈ।"],
  ["sc-5", "bn-IN", "আমি Kolkata থেকে Patna যেতে চাই, আমরা two people।"],
  ["sc-6", "mr-IN", "मला उद्या पुण्याला जायचं आहे, एक तिकीट हवं आहे."],
  ["sc-7", "te-IN", "నాకు రేపు Hyderabad వెళ్ళాలి, morning train కావాలి."],
  ["hero-0", "en-IN", "We are two people, and we want to go from Delhi to Patna tomorrow."],
  ["hero-1", "hi-IN", "हम दो लोग हैं और हमें कल दिल्ली से पटना जाना है।"],
  ["hero-2", "ta-IN", "நாங்கள் இரண்டு பேர், நாளை டெல்லியிலிருந்து பாட்னா போக வேண்டும்."],
  ["hero-3", "pa-IN", "ਅਸੀਂ ਦੋ ਜਣੇ ਹਾਂ, ਸਾਨੂੰ ਕੱਲ੍ਹ ਦਿੱਲੀ ਤੋਂ ਪਟਨਾ ਜਾਣਾ ਹੈ।"],
];

fs.mkdirSync("public/audio/welcome", { recursive: true });
for (const [id, lang, text] of CLIPS) {
  const out = `public/audio/welcome/${id}.mp3`;
  if (fs.existsSync(out) && !process.argv.includes("--force")) { console.log("skip", id); continue; }
  const r = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { "api-subscription-key": key, "content-type": "application/json" },
    body: JSON.stringify({ text, target_language_code: lang, model: "bulbul:v3", speaker: "priya", pace: 0.95, output_audio_codec: "mp3", speech_sample_rate: 24000 }),
  });
  const j = await r.json();
  if (!r.ok || !j.audios?.[0]) { console.error("FAILED", id, lang, JSON.stringify(j).slice(0, 200)); process.exitCode = 1; continue; }
  fs.writeFileSync(out, Buffer.from(j.audios[0], "base64"));
  console.log("saved", id, lang, (fs.statSync(out).size / 1024).toFixed(0) + " KB");
}

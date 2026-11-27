// Live voice relay: the browser streams mic audio here and gets transcripts back; it sends reply text
// and gets speech audio back. The Sarvam key stays on the server. Used by the Vite dev server and server/index.mjs.
import { WebSocket, WebSocketServer } from "ws";

const STT_URL = "wss://api.sarvam.ai/speech-to-text-realtime/ws";
const TTS_URL = "wss://api.sarvam.ai/text-to-speech/ws";

// Place names the caller is likely to say, so speech-to-text spells them right (saaras:v4 keyterms, max 50).
const KEYTERMS = ["Rail Saathi", "Patna", "Delhi", "Anand Vihar", "Rohtak", "Lucknow", "Gorakhpur", "Varanasi", "Darbhanga", "Muzaffarpur",
  "Danapur", "Rajendra Nagar", "Kolkata", "Howrah", "Mumbai", "Chennai", "Kanpur", "Prayagraj", "Gaya", "Barauni", "Siwan", "Chhapra",
  "Tatkal", "Aadhaar", "DigiLocker", "UPI", "Chhath", "Diwali", "Sleeper", "AC"];

export function attachRelay(httpServer, env = process.env) {
  const wss = new WebSocketServer({ noServer: true });
  httpServer.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url || "/", "http://x");
    if (url.pathname !== "/ws/stt" && url.pathname !== "/ws/tts") return; // leave Vite's HMR socket alone
    if (!env.SARVAM_API_KEY) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (client) => (url.pathname === "/ws/stt" ? stt(client, url, env) : tts(client, url, env)));
  });
  return wss;
}

function pipe(client, upstream) {
  const pending = [];
  upstream.on("open", () => { for (const m of pending.splice(0)) upstream.send(m); });
  client.on("message", (m, isBinary) => {
    const data = isBinary ? m : m.toString();
    if (upstream.readyState === WebSocket.OPEN) upstream.send(data); else pending.push(data);
  });
  upstream.on("message", (m) => client.readyState === WebSocket.OPEN && client.send(m.toString()));
  upstream.on("error", (e) => { if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ event: "error", type: "error", message: String(e.message || e) })); client.close(); });
  upstream.on("close", (code, reason) => client.readyState === WebSocket.OPEN && client.close(code === 1005 || code === 1006 ? 1000 : code, reason.toString().slice(0, 120)));
  client.on("close", () => upstream.readyState <= WebSocket.OPEN && upstream.close());
}

function stt(client, url, env) {
  const q = new URLSearchParams({
    model: env.SARVAM_STT_LIVE_MODEL || "saaras:v4",
    language_code: url.searchParams.get("lang") || "unknown",
    sample_rate: "16000",
    encoding: "linear16",
    stream_type: "balanced",
    endpointing: "vad",
    silence_duration_ms: "650",
    min_speech_duration_ms: "250",
    threshold: "0.45",
    keyterms: JSON.stringify(KEYTERMS),
  });
  if (q.get("language_code") === "unknown") q.set("language_code", "auto");
  pipe(client, new WebSocket(`${STT_URL}?${q}`, { headers: { "api-subscription-key": env.SARVAM_API_KEY } }));
}

function tts(client, url, env) {
  const model = env.SARVAM_TTS_LIVE_MODEL || "bulbul:v3";
  pipe(client, new WebSocket(`${TTS_URL}?model=${encodeURIComponent(model)}&send_completion_event=true`, { headers: { "api-subscription-key": env.SARVAM_API_KEY } }));
}

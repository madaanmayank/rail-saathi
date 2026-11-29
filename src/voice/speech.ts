// Speech in and out. Live: Sarvam through /api/stt and /api/tts. Fallback: the browser's own speech.
// Last resort: typed input and on-screen text, so the demo never dead-ends.
import { LANGS, type Lang } from "@/lang/languages";
import { attempt, getHealth, getMode, report, voiceDown } from "@/services/mode";

// ---------- text to speech ----------
let currentAudio: HTMLAudioElement | null = null;
let speakGen = 0; // bumped on every new utterance or stop; anything from an older one must stay silent
let speakingResolve: (() => void) | null = null;

export function stopSpeaking(): void {
  speakGen++;
  if (currentAudio) { currentAudio.pause(); currentAudio = null; }
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  speakingResolve?.();
  speakingResolve = null;
}

function pickVoice(lang: Lang, other = false): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  const bcp = LANGS[lang].bcp.toLowerCase();
  const short = bcp.slice(0, 2);
  const all = [...voices.filter((v) => v.lang.toLowerCase() === bcp), ...voices.filter((v) => v.lang.toLowerCase().startsWith(short) && v.lang.toLowerCase() !== bcp)];
  // The demo caller (other) gets a different voice from the app's when the device has one, so the two sides sound like two people.
  return other ? all[1] ?? all[0] : all[0];
}

let keepAlive: SpeechSynthesisUtterance | null = null; // Chrome drops onend if the utterance is garbage-collected

function voicesReady(): Promise<void> {
  if (!("speechSynthesis" in window) || window.speechSynthesis.getVoices().length) return Promise.resolve();
  return new Promise((r) => {
    const done = () => r();
    window.speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1200);
  });
}

async function browserSpeak(text: string, lang: Lang, rate: number, gen: number, pitch = 1): Promise<void> {
  if (!("speechSynthesis" in window)) return;
  await voicesReady();
  if (gen !== speakGen) return;
  let voice = pickVoice(lang, pitch < 1);
  // No voice for this language on the device (common for Punjabi, Gujarati, Bengali, Tamil, Telugu, Kannada): these scripts
  // share Devanagari's layout, so shift the
  // letters across and read it with the Hindi voice. Close enough to be understood, better than silence.
  const SHIFT: Partial<Record<Lang, number>> = { bn: 0x80, pa: 0x100, gu: 0x180, ta: 0x280, te: 0x300, kn: 0x380 };
  if (!voice && SHIFT[lang] && pickVoice("hi")) {
    const base = 0x900 + SHIFT[lang]!;
    text = text.replace(/[\u0980-\u0CFF]/g, (ch) => { const c = ch.charCodeAt(0); return c >= base && c < base + 0x80 ? String.fromCharCode(c - SHIFT[lang]!) : ch; });
    voice = pickVoice("hi");
    lang = "hi";
  }
  if (!voice && lang !== "hi" && lang !== "en" && lang !== "bho" && lang !== "mr") {
    report("Voice output", "fallback", `No ${LANGS[lang].name} voice on this device, showing text`);
    await new Promise((r) => setTimeout(r, Math.min(3500, 500 + text.length * 40)));
    return;
  }
  return new Promise((resolve) => {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    keepAlive = u;
    u.lang = voice?.lang ?? LANGS[lang].bcp;
    if (voice) u.voice = voice;
    u.rate = rate;
    u.pitch = pitch;
    let settled = false;
    const finish = () => { if (settled) return; settled = true; clearInterval(poll); clearTimeout(safety); speakingResolve = null; keepAlive = null; resolve(); };
    speakingResolve = finish;
    u.onend = finish;
    u.onerror = finish;
    // Safety nets: Chrome sometimes never fires onend. Resolve when the engine goes quiet, or after a length-based limit.
    let started = false;
    const poll = setInterval(() => {
      if (window.speechSynthesis.speaking) started = true;
      else if (started) finish();
    }, 250);
    const safety = setTimeout(finish, 2500 + text.length * 110);
    window.speechSynthesis.speak(u);
  });
}

// ---------- saved voice ----------
// A line that has been spoken before is played from a file in public/audio/demo, never from the server. Scripted demos repeat the
// same words every run, so after one recording pass they cost nothing. Record mode (?record=1, dev server only) saves new lines.
let saved: Record<string, string> | null = null;
let savedLoad: Promise<void> | null = null;
function loadSaved(): Promise<void> {
  savedLoad ??= fetch("/audio/demo/manifest.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((m) => { saved = m; });
  return savedLoad;
}
export function audioKey(text: string, lang: Lang, speaker: string | undefined, rate: number): string {
  const str = `${lang}|${speaker ?? "default"}|${rate.toFixed(2)}|${text}`;
  let a = 2166136261, b = 5381;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = (Math.imul(b, 33) ^ c) >>> 0; }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}
function checkMode(): boolean {
  try { return new URLSearchParams(window.location.search).get("record") === "check"; } catch { return false; }
}
export function recordMode(): boolean {
  try { return new URLSearchParams(window.location.search).get("record") === "1" || localStorage.getItem("railsaathi.record") === "1"; } catch { return false; }
}
async function saveClip(key: string, audio: string, ext = "mp3"): Promise<void> {
  try { await fetch("/__demo-audio", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key, audio, ext }) }); if (saved) saved[key] = `${key}.${ext}`; } catch { /* only the dev server can save */ }
}
const DEMO_SPEED = 1.12;
function playFile(url: string, gen: number): Promise<boolean> {
  if (gen !== speakGen) return Promise.resolve(true);
  return new Promise((resolve) => {
    const a = new Audio(url);
    a.playbackRate = DEMO_SPEED; // saved demo voice plays 12% faster, pitch kept; no re-recording needed
    currentAudio = a;
    speakingResolve = () => resolve(true);
    a.onended = () => { currentAudio = null; speakingResolve = null; resolve(true); };
    a.onerror = () => { currentAudio = null; speakingResolve = null; resolve(false); };
    a.play().catch(() => resolve(false));
  });
}

async function sarvamSpeak(text: string, lang: Lang, rate: number, gen: number, speaker?: string): Promise<void> {
  const r = await fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, lang: LANGS[lang].bcp, pace: rate, speaker }) });
  if (!r.ok) { if (r.status === 402 || r.status === 401 || r.status === 403) voiceDown(r.status === 402 ? "Sarvam has no credits" : "Sarvam key rejected"); throw new Error("tts " + r.status); }
  const { audio } = await r.json();
  if (!audio) throw new Error("tts empty");
  if (recordMode()) void saveClip(audioKey(text, lang, speaker, rate), audio);
  if (gen !== speakGen) return; // superseded while the audio was being made
  return new Promise((resolve) => {
    const a = new Audio(`data:audio/mpeg;base64,${audio}`);
    currentAudio = a;
    speakingResolve = resolve;
    a.onended = () => { currentAudio = null; speakingResolve = null; resolve(); };
    a.onerror = () => { currentAudio = null; speakingResolve = null; resolve(); };
    a.play().catch(() => resolve());
  });
}

export async function speak(text: string, lang: Lang, opts: { muted?: boolean; rate?: number; speaker?: string; pitch?: number } = {}): Promise<void> {
  if (opts.muted || !text) return;
  const rate = opts.rate ?? 1;
  stopSpeaking(); // never two voices at once
  const gen = speakGen;
  await loadSaved();
  const key = audioKey(text, lang, opts.speaker, rate);
  if (checkMode()) {
    // Check mode (?record=check): list the lines that have no saved file, and move on at once.
    if (!saved?.[key]) ((window as unknown as { __missing?: string[] }).__missing ??= []).push(`${lang}|${opts.speaker ?? "default"}|${text}`);
    return;
  }
  if (recordMode()) {
    // Record mode: make sure the line is saved (fetch it once if not), and move on at once without playing it.
    if (!saved?.[key] && getHealth().tts) { try { await sarvamSpeak(text, lang, rate, -1, opts.speaker); } catch { /* try the next line */ } }
    return;
  }
  const file = saved?.[key];
  if (file) {
    report("Voice output", "snapshot", "saved recording");
    if (await playFile(`/audio/demo/${file}`, gen)) return;
  }
  let liveFailed = false;
  await attempt(
    "Voice output",
    getHealth().tts ? () => sarvamSpeak(text, lang, rate, gen, opts.speaker) : null,
    () => { liveFailed = true; },
    9000,
    true,
  );
  if (liveFailed && gen === speakGen) await browserSpeak(text, lang, rate, gen, opts.pitch ?? 1);
}

// ---------- speech to text ----------
export interface ListenHandlers {
  onInterim?: (text: string) => void;
  onFinal: (text: string, confidence: number) => void;
  onEnd?: () => void;
  onSpeech?: () => void; // the caller started talking
  onError?: (msg: string) => void;
}

type Rec = { stop: () => void };
let active: Rec | null = null;

export function browserSttSupported(): boolean {
  return "webkitSpeechRecognition" in window || "SpeechRecognition" in window;
}

function browserListen(lang: Lang, h: ListenHandlers): Rec {
  const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  const rec = new SR();
  rec.lang = LANGS[lang].bcp;
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = "";
  let conf = 0.9;
  rec.onresult = (e: any) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) { finalText += r[0].transcript; conf = r[0].confidence || 0.85; }
      else interim += r[0].transcript;
    }
    if (interim) h.onInterim?.(finalText + interim);
  };
  rec.onerror = (e: any) => h.onError?.(e.error ?? "speech error");
  rec.onend = () => {
    report("Speech to text", "fallback", "Browser speech recognition");
    if (finalText.trim()) h.onFinal(finalText.trim(), conf);
    h.onEnd?.();
  };
  rec.start();
  return { stop: () => rec.stop() };
}

function sarvamListen(lang: Lang, h: ListenHandlers): Rec {
  let stopped = false;
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  const chunks: Blob[] = [];
  let voicedMs = 0;
  const finish = async () => {
    stream?.getTracks().forEach((t) => t.stop());
    const blob = new Blob(chunks, { type: recorder?.mimeType || "audio/webm" });
    // Silence or a cough: don't send it. Speech-to-text invents words from empty audio.
    if (blob.size < 2000 || voicedMs < 350) { h.onEnd?.(); return; }
    h.onInterim?.("…");
    try {
      const r = await fetch(`/api/stt?lang=${LANGS[lang].bcp}`, { method: "POST", headers: { "content-type": blob.type }, body: blob });
      if (!r.ok) throw new Error("stt " + r.status);
      const j = await r.json();
      report("Speech to text", "live", `Sarvam, heard ${j.language_code ?? "?"}`);
      if (j.transcript) h.onFinal(j.transcript, 0.9);
    } catch (err) {
      report("Speech to text", "fallback", String((err as Error).message));
      h.onError?.("live-stt-failed");
    }
    h.onEnd?.();
  };
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then((s) => {
    if (stopped) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s;
    recorder = new MediaRecorder(s);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = finish;
    recorder.start();
    // End-of-speech detection against the room's own noise level: learn the floor for 300 ms, then
    // count speech only when it is clearly louder. Stop 1.2 s after speech ends; give up after 12 s of nothing.
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(s);
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    let heard = false, quietSince = 0, floor = 0, floorN = 0, last = performance.now();
    const startedAt = last;
    const tick = () => {
      if (stopped || recorder?.state !== "recording") { ctx.close(); return; }
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += (v - 128) ** 2;
      const rms = Math.sqrt(sum / buf.length);
      const now = performance.now();
      const dt = now - last; last = now;
      if (now - startedAt < 300) { floor = (floor * floorN + rms) / ++floorN; requestAnimationFrame(tick); return; }
      const loud = rms > Math.max(4, floor * 2.2);
      if (loud) { voicedMs += dt; if (voicedMs > 150 && !heard) { heard = true; h.onSpeech?.(); } quietSince = 0; }
      else if (heard && !quietSince) quietSince = now;
      if ((heard && quietSince && now - quietSince > 1200) || (!heard && now - startedAt > 12000) || now - startedAt > 20000) { recorder?.stop(); ctx.close(); return; }
      requestAnimationFrame(tick);
    };
    tick();
  }).catch((e) => h.onError?.(String(e)));
  return { stop: () => { stopped = true; if (recorder?.state === "recording") recorder.stop(); } };
}

export function listen(lang: Lang, h: ListenHandlers): void {
  stopListening();
  const useLive = getHealth().stt && getMode() !== "mock" && "MediaRecorder" in window;
  if (useLive) {
    active = sarvamListen(lang, {
      ...h,
      onError: (m) => {
        if (m === "live-stt-failed" && browserSttSupported()) { active = browserListen(lang, h); return; }
        h.onError?.(m);
      },
    });
    return;
  }
  if (!browserSttSupported()) { h.onError?.("no-stt"); return; }
  active = browserListen(lang, h);
}

export function stopListening(): void {
  active?.stop();
  active = null;
}

// ---------- background noise for the "noisy station" demo ----------
let noiseCtx: AudioContext | null = null;
export function setNoise(on: boolean): void {
  if (!on) { noiseCtx?.close(); noiseCtx = null; return; }
  if (noiseCtx) return;
  noiseCtx = new AudioContext();
  const len = noiseCtx.sampleRate * 2;
  const buffer = noiseCtx.createBuffer(1, len, noiseCtx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; data[i] = last * 3.2; }
  const src = noiseCtx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const gain = noiseCtx.createGain();
  gain.gain.value = 0.18;
  src.connect(gain).connect(noiseCtx.destination);
  src.start();
}


// ---------- a voice note: records until the user sends it, then understands the whole thing ----------
export interface Note { stop: () => Promise<string>; cancel: () => void }

export function recordNote(lang: Lang, h: { onInterim?: (t: string) => void; onError?: (m: string) => void }): Note | null {
  stopListening();
  if (getHealth().stt && getMode() !== "mock" && "MediaRecorder" in window) return sarvamNote(lang, h);
  if (!browserSttSupported()) { h.onError?.("no-stt"); return null; }
  return browserNote(lang, h);
}

// Browser speech recognition, kept running through pauses; the text is handed over only when the user sends the note.
function browserNote(lang: Lang, h: { onInterim?: (t: string) => void; onError?: (m: string) => void }): Note {
  const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  const rec = new SR();
  rec.lang = LANGS[lang].bcp;
  rec.interimResults = true;
  rec.continuous = true;
  let text = "", interim = "", ending = false;
  let done: ((t: string) => void) | null = null;
  rec.onresult = (e: any) => {
    interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) text += (text ? " " : "") + r[0].transcript.trim();
      else interim += r[0].transcript;
    }
    h.onInterim?.((text + " " + interim).trim());
  };
  rec.onerror = (e: any) => { if (e.error !== "no-speech" && e.error !== "aborted") h.onError?.(e.error ?? "speech error"); };
  // Chrome ends recognition on its own after a pause or a while: keep going until the user sends.
  rec.onend = () => {
    if (!ending) { try { rec.start(); } catch { /* already running */ } return; }
    done?.((text + " " + interim).trim());
  };
  try { rec.start(); } catch (e) { h.onError?.(String(e)); }
  return {
    stop: () => new Promise((res) => { ending = true; done = res; rec.stop(); setTimeout(() => res((text + " " + interim).trim()), 1500); }),
    cancel: () => { ending = true; done = () => {}; rec.abort(); },
  };
}

// Sarvam: record the audio, and send the whole file for transcription when the user sends the note.
function sarvamNote(lang: Lang, h: { onInterim?: (t: string) => void; onError?: (m: string) => void }): Note {
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let cancelled = false;
  const chunks: Blob[] = [];
  const ready = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then((s) => {
    if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s;
    recorder = new MediaRecorder(s);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.start();
  }).catch((e) => h.onError?.(String(e)));
  const release = () => stream?.getTracks().forEach((t) => t.stop());
  return {
    stop: async () => {
      await ready;
      if (!recorder) return "";
      const stopped = new Promise<void>((r) => { recorder!.onstop = () => r(); });
      if (recorder.state === "recording") recorder.stop();
      await stopped; release();
      const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
      if (blob.size < 2000) return "";
      try {
        const r = await fetch(`/api/stt?lang=${LANGS[lang].bcp}`, { method: "POST", headers: { "content-type": blob.type }, body: blob });
        if (!r.ok) throw new Error("stt " + r.status);
        const j = await r.json();
        report("Speech to text", "live", `Sarvam, heard ${j.language_code ?? "?"}`);
        return String(j.transcript ?? "").trim();
      } catch (err) {
        report("Speech to text", "fallback", String((err as Error).message));
        return "";
      }
    },
    cancel: () => { cancelled = true; if (recorder?.state === "recording") recorder.stop(); release(); },
  };
}

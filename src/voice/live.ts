// Live call audio, like a real phone line: the mic stays open for the whole call and streams to
// speech-to-text; replies stream back as audio and start playing within a fraction of a second.
// The caller can talk over the bot at any time and it stops (barge-in).
// Goes through our own relay (/ws/stt, /ws/tts) so no key ever reaches the browser.

export interface LiveHandlers {
  onSpeechStart: () => void; // caller started talking
  onPartial: (text: string) => void;
  onFinal: (text: string, lang?: string) => void;
  onError: (msg: string) => void;
}

const WORKLET = `
class Cap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Int16Array(1600); this.n = 0; }
  process(inputs) {
    const ch = inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      const v = Math.max(-1, Math.min(1, ch[i]));
      this.buf[this.n++] = v < 0 ? v * 0x8000 : v * 0x7fff;
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.buffer.slice(0)); this.n = 0; }
    }
    return true;
  }
}
registerProcessor("cap", Cap);`;

function b64(buf: ArrayBuffer): string {
  let s = "";
  const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

function wsUrl(path: string): string {
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${path}`;
}

export function liveSupported(): boolean {
  return "AudioWorkletNode" in window && "WebSocket" in window && !!navigator.mediaDevices?.getUserMedia;
}

export class LiveLine {
  static all = new Set<LiveLine>();
  private stt?: WebSocket;
  private micCtx?: AudioContext;
  private stream?: MediaStream;
  private out?: AudioContext;
  private playing: AudioBufferSourceNode[] = [];
  private playEnd = 0;
  private gen = 0;
  private tts?: WebSocket;
  private ttsLang = "";
  private closed = false;
  speaking = false;
  voiceError = ""; // the last error from the voice service, e.g. "Credits exhausted"
  private tailUntil = 0; // keep the gate closed briefly after the bot stops, so its last syllables are not heard as the caller

  constructor(private h: LiveHandlers) {}

  // Mute is for the caller's microphone only: the assistant keeps talking.
  setMicMuted(muted: boolean) { this.stream?.getAudioTracks().forEach((t) => { t.enabled = !muted; }); }

  // Voice output only, no microphone: for the scripted demo, where the caller's lines are spoken by a second voice.
  async openOutput(): Promise<void> {
    for (const old of LiveLine.all) old.close();
    LiveLine.all.add(this);
    this.out = new AudioContext();
    this.ttsSocket("hi-IN", 1);
  }

  // Opens the mic and the speech-to-text stream. Resolves once audio is flowing; rejects if the relay is not there.
  async open(lang: string): Promise<void> {
    for (const old of LiveLine.all) old.close(); // only one live line can exist
    LiveLine.all.add(this);
    this.out = new AudioContext();
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    this.micCtx = new AudioContext({ sampleRate: 16000 });
    await this.micCtx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" })));
    const node = new AudioWorkletNode(this.micCtx, "cap");
    this.micCtx.createMediaStreamSource(this.stream).connect(node);
    await this.connectStt(lang);
    this.ttsSocket("hi-IN", 1); // warm up the voice line so the first reply starts fast
    node.port.onmessage = (e) => {
      if (this.stt?.readyState !== WebSocket.OPEN) return;
      let buf: ArrayBuffer = e.data;
      // Echo gate: while the bot talks (and just after), the mic mostly hears the bot. Send silence unless the sound is
      // clearly louder than any echo, i.e. the caller really is talking over it.
      if (this.speaking || performance.now() < this.tailUntil) {
        const a = new Int16Array(buf);
        let sum = 0;
        for (let i = 0; i < a.length; i++) sum += a[i] * a[i];
        if (Math.sqrt(sum / a.length) < 1700) buf = new ArrayBuffer(buf.byteLength);
      }
      this.stt.send(JSON.stringify({ event: "audio_input", audio: b64(buf) }));
    };
  }

  private connectStt(lang: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl(`/ws/stt?lang=${encodeURIComponent(lang)}`));
      let ok = false;
      const timer = setTimeout(() => { if (!ok) { ws.close(); reject(new Error("relay timeout")); } }, 5000);
      ws.onmessage = (m) => {
        const j = JSON.parse(m.data);
        if (j.event === "session.begin") { ok = true; clearTimeout(timer); resolve(); }
        else if (j.event === "vad.speech_start") this.h.onSpeechStart();
        else if (j.event === "transcript.partial" && j.text) this.h.onPartial(j.text);
        else if (j.event === "transcript.final") { if (j.text?.trim()) this.h.onFinal(j.text.trim(), j.language); }
        else if (j.event === "error" && j.is_fatal !== false) this.h.onError(j.message || j.code || "stt error");
      };
      ws.onerror = () => { if (!ok) { clearTimeout(timer); reject(new Error("relay unavailable")); } };
      ws.onclose = () => {
        if (!ok) { clearTimeout(timer); reject(new Error("relay closed")); return; }
        if (!this.closed) setTimeout(() => !this.closed && this.connectStt(lang).catch((e) => this.h.onError(String(e))), 300); // reconnect after idle drops
      };
      this.stt = ws;
    });
  }

  // Streams one reply and resolves when it has finished playing (or was cut off). Resolves false when the voice service
  // failed before any sound came out, so the caller of this can say it another way.
  speak(text: string, lang: string, pace = 1, speaker = "neha"): Promise<boolean> {
    if (this.speaking) this.stopSpeaking();
    const my = ++this.gen;
    const out = this.out!;
    if (out.state === "suspended") void out.resume();
    this.speaking = true;
    return new Promise((resolve) => {
      let done = false, gotFinal = false, heard = false, failed = "";
      const finish = () => { if (done) return; done = true; if (my === this.gen) { this.speaking = false; this.tailUntil = performance.now() + 600; } resolve(heard || !failed); };
      const ws = this.ttsSocket(lang, pace, speaker);
      const onMsg = (m: MessageEvent) => {
        if (my !== this.gen) return;
        const j = JSON.parse(m.data);
        if (j.type === "audio") { heard = true; this.schedule(j.data.audio); }
        else if (j.type === "event" && j.data?.event_type === "final") {
          gotFinal = true;
          ws.removeEventListener("message", onMsg);
          const left = Math.max(0, this.playEnd - out.currentTime);
          setTimeout(() => my === this.gen && finish(), left * 1000 + 80);
        } else if (j.type === "error") { failed = String(j.data?.message ?? "voice error"); this.voiceError = failed; ws.removeEventListener("message", onMsg); finish(); }
      };
      ws.addEventListener("message", onMsg);
      ws.addEventListener("close", () => { if (!gotFinal) finish(); }, { once: true });
      const send = () => { ws.send(JSON.stringify({ type: "text", data: { text } })); ws.send(JSON.stringify({ type: "flush" })); };
      if (ws.readyState === WebSocket.OPEN) send(); else ws.addEventListener("open", send, { once: true });
      // Cut-off by barge-in: stopSpeaking bumps gen; resolve right away.
      const watch = setInterval(() => { if (my !== this.gen) { clearInterval(watch); finish(); } else if (done) clearInterval(watch); }, 60);
      setTimeout(() => finish(), 4000 + text.length * 120); // never hang the call
    });
  }

  private ttsSocket(lang: string, pace: number, speaker = "neha"): WebSocket {
    const key = `${lang}|${pace}|${speaker}`;
    if (this.tts && this.tts.readyState <= WebSocket.OPEN && this.ttsLang === key) return this.tts;
    this.tts?.close();
    const ws = new WebSocket(wsUrl("/ws/tts"));
    ws.addEventListener("open", () => ws.send(JSON.stringify({ type: "config", data: { language_code: lang, speaker, pace, output_audio_codec: "linear16", speech_sample_rate: 24000, min_buffer_size: 30, max_chunk_length: 120 } })), { once: true });
    this.tts = ws;
    this.ttsLang = key;
    return ws;
  }

  private schedule(audio: string) {
    const out = this.out!;
    const bin = atob(audio);
    const pcm = new Int16Array(bin.length >> 1);
    for (let i = 0; i < pcm.length; i++) pcm[i] = (bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8)) << 16 >> 16;
    const buf = out.createBuffer(1, pcm.length, 24000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
    const src = out.createBufferSource();
    src.buffer = buf;
    src.connect(out.destination);
    const at = Math.max(out.currentTime + 0.03, this.playEnd);
    src.start(at);
    this.playEnd = at + buf.duration;
    this.playing.push(src);
    src.onended = () => { this.playing = this.playing.filter((x) => x !== src); };
  }

  stopSpeaking() {
    this.gen++;
    for (const s of this.playing) { try { s.stop(); } catch { /* already stopped */ } }
    this.playing = [];
    this.playEnd = 0;
    this.speaking = false;
    this.tailUntil = performance.now() + 400;
    // There is no cancel on the TTS stream: drop the socket so leftover audio never plays.
    if (this.tts && this.tts.readyState <= WebSocket.OPEN) { this.tts.close(); this.tts = undefined; }
  }

  close() {
    LiveLine.all.delete(this);
    this.closed = true;
    this.stopSpeaking();
    try { this.stt?.send(JSON.stringify({ event: "end" })); } catch { /* closed */ }
    this.stt?.close();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.micCtx?.close();
    void this.out?.close();
  }
}

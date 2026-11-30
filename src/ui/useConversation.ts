import { useCallback, useEffect, useRef, useState } from "react";
import {
  digilockerApproved, handle, leaveForWhatsApp, newSession, paymentDone, startAsync,
  type Channel, type Opening, type Session, type Turn,
} from "@/dialog/engine";
import { listen, speak as browserOrRestSpeak, stopListening, stopSpeaking as stopRestSpeaking } from "@/voice/speech";
import { LiveLine, liveSupported } from "@/voice/live";
import { getHealth, getMode, voiceDown } from "@/services/mode";
import { onService, report, type ServiceEvent } from "@/services/mode";
import { LANGS } from "@/lang/languages";
import { reprompt } from "@/dialog/engine";
import { t } from "@/lang/strings";

// The live phone line for the current call (streaming mic + streaming voice), if the relay is reachable.
let line: LiveLine | null = null;
const bcp = (lang: string) => LANGS[lang as keyof typeof LANGS]?.bcp ?? "hi-IN";
function speak(text: string, lang: string, opts: { muted?: boolean; rate?: number; speaker?: string; pitch?: number } = {}): Promise<void> {
  if (opts.muted || !text) return Promise.resolve();
  stopRestSpeaking(); // the browser and REST voices must be silent before the live voice starts
  if (line && getHealth().tts) {
    const l = line;
    return l.speak(text, bcp(lang), opts.rate && opts.rate < 0.9 ? 0.93 : 1.1, opts.speaker).then((played) => {
      if (played) return;
      // The streaming voice failed before a sound came out (no credits, bad key): say it with the browser voice, and stay there.
      voiceDown(/credit/i.test(l.voiceError) ? "Sarvam has no credits" : `Sarvam voice failed (${l.voiceError.slice(0, 40)})`);
      return browserOrRestSpeak(text, lang as never, opts);
    });
  }
  return browserOrRestSpeak(text, lang as never, opts);
}
function stopSpeaking() { line?.stopSpeaking(); stopRestSpeaking(); }

// Said only when a reply is really late (about 3.5 seconds), in the caller's language. Quick replies need no filler.
const FILLERS: Record<string, string[]> = {
  hi: ["जी, देख रही हूँ…", "बस थोड़ा सा, देख रही हूँ…"],
  bho: ["जी, देखत बानी…", "तनी रुकीं, देखत बानी…"],
  en: ["I'm checking, just a moment…", "Still checking…"],
  bn: ["দেখছি, একটু…", "এখনও দেখছি…"],
  mr: ["बघते आहे, थोडं थांबा…", "अजून बघते आहे…"],
  ta: ["பார்க்கிறேன், கொஞ்சம்…", "இன்னும் பார்க்கிறேன்…"],
  te: ["చూస్తున్నాను, కొంచెం…", "ఇంకా చూస్తున్నాను…"],
  kn: ["ನೋಡುತ್ತಿದ್ದೇನೆ, ಸ್ವಲ್ಪ…", "ಇನ್ನೂ ನೋಡುತ್ತಿದ್ದೇನೆ…"],
  gu: ["જોઉં છું, થોડું…", "હજી જોઉં છું…"],
  pa: ["ਵੇਖ ਰਹੀ ਹਾਂ, ਥੋੜ੍ਹਾ…", "ਹਾਲੇ ਵੇਖ ਰਹੀ ਹਾਂ…"],
};
const FILLER_AFTER_MS = 3500;
let fillerTurn = 0;

// "Are you there?" then the current question, once.
function nudge(s: Session): string[] {
  return [t(s.lang, "still_there"), ...reprompt(s).say];
}

export interface Line { id: number; who: "bot" | "user"; text: string; lang: string }

let lineId = 0;

export function useConversation(channel: Channel, device: "feature" | "smart") {
  const [session, setSession] = useState<Session | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [interim, setInterim] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [callerTalking, setCallerTalking] = useState(false); // the demo caller's voice is playing
  const demoRef = useRef(false);
  const [talking, setTalking] = useState(false); // the caller is speaking right now (not just the mic being open)
  const [busy, setBusy] = useState(false);
  const [events, setEvents] = useState<ServiceEvent[]>([]);
  const [muted, setMuted] = useState(false);
  const [micMuted, setMicMutedState] = useState(false); // the caller's mic; never silences the assistant
  const micMutedRef = useRef(false);
  const [handsFree, setHandsFree] = useState(true);
  const [noisy, setNoisy] = useState(false);
  const [micError, setMicError] = useState(false);
  const [, force] = useState(0);
  const sRef = useRef<Session | null>(null);
  const callSeq = useRef(0); // bumped when a call starts, ends or is reset: late replies from an older call are dropped
  const busyRef = useRef(false);
  const alive = useRef(false);
  const mutedRef = useRef(muted);
  const handsFreeRef = useRef(handsFree);
  const noisyRef = useRef(noisy);
  mutedRef.current = muted;
  handsFreeRef.current = handsFree;
  noisyRef.current = noisy;

  useEffect(() => onService((e) => setEvents((ev) => [...ev.slice(-40), e])), []);

  const refresh = () => force((n) => n + 1);

  const push = (who: "bot" | "user", text: string) => {
    const lang = sRef.current?.lang ?? "hi";
    setLines((l) => [...l.slice(-30), { id: ++lineId, who, text, lang }]);
  };

  const lastBot = useRef("");
  const retries = useRef(0);
  // The caller talked over a question: remember it, so it is asked again if what they said did not answer it.
  const cutOff = useRef(false);
  const interrupted = () => { cutOff.current = true; };

  // Speak the whole reply as one utterance, then (and only then) open the mic.
  const sayTurn = useCallback(async (turn: Turn) => {
    const s = sRef.current;
    if (!s) return;
    const seq = callSeq.current;
    refresh();
    if (!alive.current) return; // the call has ended: nothing more may be spoken
    for (const text of turn.say) push("bot", text);
    const whole = turn.say.join(" ");
    lastBot.current = whole;
    if (whole) {
      setSpeaking(true);
      await speak(whole, s.lang, { muted: mutedRef.current, rate: s.slow ? 0.82 : 1.08 });
      setSpeaking(false);
      if (seq !== callSeq.current) return;
    }
    refresh();
    if (turn.end || s.step === "ended" || s.step === "handoff") { alive.current = false; refresh(); return; }
    retries.current = 0;
    if (line) { if (!demoRef.current) armSilence(); return; }
    if (alive.current && handsFreeRef.current && !["paying", "digilocker_wait", "pin"].includes(s.step)) {
      await new Promise((r) => setTimeout(r, 600)); // let the speaker go quiet so the mic doesn't hear the app
      startListening();
    }
  }, []);

  const looksLikeEcho = (heard: string) => {
    const a = new Set(heard.toLowerCase().split(/\s+/).filter((w) => w.length > 1));
    const b = new Set(lastBot.current.toLowerCase().split(/\s+/).filter((w) => w.length > 1));
    if (a.size < 3) return false;
    let overlap = 0;
    a.forEach((w) => b.has(w) && overlap++);
    return overlap / a.size > 0.6;
  };

  // Live line: if the caller says nothing for a while after the bot finishes, ask once, gently.
  const silenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nudged = useRef(false);
  const armSilence = () => {
    if (silenceTimer.current) clearTimeout(silenceTimer.current);
    const s = sRef.current;
    if (!s || !alive.current || ["paying", "digilocker_wait", "ended", "handoff", "booked", "return_q"].includes(s.step)) return;
    silenceTimer.current = setTimeout(() => {
      if (!alive.current || nudged.current) return;
      if (busyRef.current || line?.speaking) { armSilence(); return; }
      nudged.current = true;
      void sayTurn({ say: nudge(s) });
    }, 11000);
  };
  const pendingText = useRef("");
  const heard = useRef("");
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openLine = async (lang: string): Promise<boolean> => {
    if (!liveSupported() || !getHealth().stt || getMode() === "mock") return false;
    const l = new LiveLine({
      onSpeechStart: () => { if (silenceTimer.current) clearTimeout(silenceTimer.current); if (settleTimer.current) clearTimeout(settleTimer.current); setListening(true); setTalking(true);
        // The echo gate only lets loud sound through while the bot talks, so a speech start now is the caller: stop and listen.
        if (l.speaking) { l.stopSpeaking(); setSpeaking(false); interrupted(); report("Caller interrupted", "live", "Stopped speaking"); } },
      onPartial: (t) => {
        setInterim(t);
        if (settleTimer.current) clearTimeout(settleTimer.current); // still talking: hold the answer until they stop
        // Barge-in: the caller is really talking (not our own voice leaking back), so stop speaking.
        if (l.speaking && t.split(/\s+/).length >= 2 && !looksLikeEcho(t)) { l.stopSpeaking(); setSpeaking(false); interrupted(); report("Caller interrupted", "live", "Stopped speaking"); }
      },
      onFinal: (t) => {
        setInterim("");
        setListening(false);
        setTalking(false);
        // The echo gate already silences the mic while the bot talks unless the caller is clearly louder, so a final that is not our own words is the caller, even a one-word "हाँ".
        if (looksLikeEcho(t) || !t.trim()) {
          report("Ignored own voice", "live", t.slice(0, 40));
          // A noise cut the question short and nothing real was said: ask it again.
          const s0 = sRef.current;
          if (cutOff.current && s0 && !busyRef.current) { cutOff.current = false; void sayTurn({ say: reprompt(s0).say }); }
          return;
        }
        if (l.speaking) { l.stopSpeaking(); setSpeaking(false); interrupted(); report("Caller interrupted", "live", "Stopped speaking"); }
        nudged.current = false;
        // People pause mid-sentence. Collect the pieces and answer once they have really finished.
        heard.current = (heard.current + " " + t).trim();
        if (settleTimer.current) clearTimeout(settleTimer.current);
        const quick = heard.current.split(/\s+/).length <= 2;
        settleTimer.current = setTimeout(() => {
          const all = heard.current; heard.current = "";
          if (!all || !alive.current) return;
          if (busyRef.current) { pendingText.current = (pendingText.current + " " + all).trim(); return; }
          void sendText(all, noisyRef.current ? 0.45 : 0.9);
        }, quick ? 250 : 750);
      },
      onError: (m) => report("Live line", "fallback", m),
    });
    try {
      await l.open(["hi", "en"].includes(lang) ? "unknown" : bcp(lang));
      line = l;
      report("Live line open", "live", "Streaming speech both ways, caller can interrupt");
      return true;
    } catch (e) {
      l.close();
      report("Live line", "fallback", `${(e as Error).message}; using turn-by-turn speech`);
      return false;
    }
  };

  const startListening = useCallback(() => {
    const s = sRef.current;
    if (!s || !alive.current || line || micMutedRef.current) return; // the live line is always listening; a muted mic hears nothing
    stopSpeaking();
    setListening(true);
    setInterim("");
    let gotFinal = false;
    listen(s.lang, {
      onInterim: (t) => { setInterim(t); setTalking(!!t.trim() && t !== "…"); },
      onFinal: (t, c) => {
        gotFinal = true;
        setListening(false);
        setTalking(false);
        setInterim("");
        if (looksLikeEcho(t)) { report("Ignored own voice", "mock", t.slice(0, 40)); startListening(); return; }
        void sendText(t, noisyRef.current ? Math.min(c, 0.45) : c);
      },
      onEnd: () => {
        setListening(false);
        setTalking(false);
        setInterim("");
        // Nothing heard: keep the line open. After the first long silence, gently ask again once; then just keep listening.
        if (gotFinal || !alive.current || !handsFreeRef.current || busyRef.current) return;
        retries.current += 1;
        const s2 = sRef.current;
        if (retries.current === 1 && s2) { void sayTurn({ say: nudge(s2) }).then(() => { retries.current = 1; }); return; }
        setTimeout(startListening, 200);
      },
      onError: (m) => {
        setListening(false);
        if (/not-allowed|service-not-allowed|no-stt|audio-capture|NotAllowed|Permission|NotFound/i.test(m)) setMicError(true);
        if (m === "not-allowed" || m === "service-not-allowed") report("Microphone", "fallback", "Mic permission denied, type instead");
        else if (m === "no-stt") report("Speech to text", "fallback", "This browser has no speech input, type instead");
      },
    });
  }, []);

  const sendText = useCallback(async (text: string, confidence = 0.9, spoken?: Promise<void>) => {
    const s = sRef.current;
    if (!s || !text.trim() || busyRef.current || !alive.current) return;
    const seq = callSeq.current;
    busyRef.current = true;
    if (!spoken) stopSpeaking(); // a demo caller is still talking: let them finish
    stopListening();
    setListening(false);
    setTalking(false);
    push("user", text);
    setBusy(true);
    if (silenceTimer.current) clearTimeout(silenceTimer.current);
    // Quiet while it thinks. Only a really late reply gets a short "still checking", in the caller's language.
    let filler: Promise<void> | null = null;
    const fillTimer = setTimeout(() => {
      const list = FILLERS[s.lang] ?? FILLERS.hi;
      filler = speak(list[fillerTurn++ % list.length], s.lang, { muted: mutedRef.current });
    }, FILLER_AFTER_MS);
    const stepBefore = s.step;
    const wasCut = cutOff.current;
    cutOff.current = false;
    try {
      const turn = await Promise.race([
        handle(s, { text, confidence }, channel),
        new Promise<Turn>((res) => setTimeout(() => res({ say: reprompt(s).say }), 15000)), // never leave the caller in silence
      ]);
      clearTimeout(fillTimer);
      if (seq !== callSeq.current) return;
      if (filler) await filler;
      if (seq !== callSeq.current) return;
      // Demo: the panel fills in while the caller is still saying it, then the reply waits for them to finish.
      if (spoken) {
        await Promise.race([spoken, new Promise((r) => setTimeout(r, 700))]);
        if (seq !== callSeq.current) return;
        refresh();
        await spoken;
        if (seq !== callSeq.current) return;
      }
      setBusy(false);
      busyRef.current = false;
      if (pendingText.current) { const more = pendingText.current; pendingText.current = ""; void sendText(more, confidence); return; }
      // The caller cut the question short and their words did not move the call on: ask that question again.
      if (wasCut && s.step === stepBefore && !turn.end) {
        // Unless the reply already ends on a question (most re-asks do).
        const last = turn.say[turn.say.length - 1] ?? "";
        if (!/[?？]\s*$/.test(last)) turn.say = [...turn.say, ...reprompt(s).say];
      }
      await sayTurn(turn);
    } catch (e) {
      clearTimeout(fillTimer);
      report("Understanding", "fallback", `Recovered from an error: ${(e as Error).message}`);
      busyRef.current = false; setBusy(false);
      if (seq === callSeq.current && alive.current) await sayTurn({ say: reprompt(s).say });
    } finally { busyRef.current = false; setBusy(false); }
  }, [channel]);

  const sendDigits = useCallback(async (digits: string) => {
    const s = sRef.current;
    if (!s) return;
    stopSpeaking();
    stopListening();
    const turn = await handle(s, { digits }, channel);
    await sayTurn(turn);
  }, [channel]);

  const begin = useCallback(async (phone: string, opts?: { demo?: boolean; lang?: "hi" | "en"; callback?: boolean; opening?: Opening; sample?: boolean }) => {
    callSeq.current++;
    heard.current = ""; pendingText.current = ""; if (settleTimer.current) clearTimeout(settleTimer.current);
    stopSpeaking();
    const s = newSession(phone, device, opts?.lang);
    s.opening = opts?.opening;
    s.sample = opts?.sample;
    s.demo = !!opts?.demo;
    sRef.current = s;
    alive.current = true;
    setSession(s);
    setLines([]);
    setEvents([]);
    report("Call connected", "mock", `${channel === "call" ? "Phone call" : "App"} from ${phone}`);
    nudged.current = false;
    line?.close(); line = null;
    demoRef.current = !!opts?.demo;
    // A demo has no microphone and does not stream: both voices (the assistant and the caller) are played from saved files when we have them.
    if (!opts?.demo && channel === "call") await openLine(s.lang);
    await sayTurn(await startAsync(s, opts?.callback));
  }, [device, channel]);

  const end = useCallback(() => {
    callSeq.current++;
    heard.current = ""; pendingText.current = ""; if (settleTimer.current) clearTimeout(settleTimer.current);
    const s = sRef.current;
    stopSpeaking();
    stopListening();
    line?.close(); line = null;
    if (silenceTimer.current) clearTimeout(silenceTimer.current);
    if (s && s.step !== "booked" && s.step !== "ended") leaveForWhatsApp(s);
    alive.current = false;
    setListening(false);
    refresh();
  }, []);

  // Back to a clean line, ready for another case.
  const reset = useCallback(() => {
    callSeq.current++;
    heard.current = ""; pendingText.current = ""; if (settleTimer.current) clearTimeout(settleTimer.current);
    stopSpeaking();
    stopListening();
    line?.close(); line = null;
    if (silenceTimer.current) clearTimeout(silenceTimer.current);
    alive.current = false;
    sRef.current = null;
    busyRef.current = false;
    demoRef.current = false;
    setSession(null); setLines([]); setEvents([]); setListening(false); setTalking(false); setCallerTalking(false); setSpeaking(false); setBusy(false); setInterim("");
  }, []);

  // Demo only: the scripted caller says a line out loud in a different voice, then the system answers it.
  const callerSays = useCallback(async (text: string, confidence = 0.92) => {
    const s = sRef.current;
    if (!s) return;
    setCallerTalking(true);
    const spoken = speak(text, s.lang, { speaker: "shubh", pitch: 0.55 }).then(() => setCallerTalking(false));
    await sendText(text, confidence, spoken);
  }, [sendText]);

  const approveDigilocker = useCallback(async () => {
    const s = sRef.current;
    if (!s || s.step !== "digilocker_wait") return;
    await sayTurn(digilockerApproved(s));
  }, []);

  const pay = useCallback(async (ok: boolean) => {
    const s = sRef.current;
    if (!s) return;
    await sayTurn(paymentDone(s, ok));
  }, []);

  // WhatsApp after the call: same session, typed or voice-note text in, text and voice note out.
  const waSend = useCallback(async (text: string) => {
    const s = sRef.current;
    if (!s || !text.trim()) return;
    s.wa.push({ id: "u" + Date.now(), from: "user", text, at: Date.now(), voice: true });
    refresh();
    const turn = await handle(s, { text }, "wa");
    for (const t of turn.say) s.wa.push({ id: "b" + Date.now() + Math.random(), from: "bot", text: t, at: Date.now(), voice: true });
    refresh();
    for (const t of turn.say) await speak(t, s.lang, { muted: mutedRef.current });
  }, []);

  useEffect(() => () => { stopSpeaking(); stopListening(); line?.close(); line = null; }, []);

  return {
    micMuted, setMicMuted: (m: boolean) => { micMutedRef.current = m; setMicMutedState(m); line?.setMicMuted(m); if (m) { stopListening(); setListening(false); } },
    micError, session, lines, interim, speaking, listening, talking, busy, events, muted, setMuted, handsFree, setHandsFree, noisy, setNoisy,
    begin, end, reset, sendText, callerSays, callerTalking, sendDigits, startListening, stopListening: () => { stopListening(); setListening(false); }, approveDigilocker, pay, waSend,
    active: alive.current, langName: session ? LANGS[session.lang].native : "",
  };
}

export type Conversation = ReturnType<typeof useConversation>;

// A hot reload must not leave the old call talking underneath the new one.
if (import.meta.hot) import.meta.hot.dispose(() => { line?.close(); line = null; stopRestSpeaking(); stopListening(); });

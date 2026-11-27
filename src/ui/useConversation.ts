import { useCallback, useEffect, useRef, useState } from "react";
import {
  digilockerApproved, handle, leaveForWhatsApp, newSession, paymentDone, start,
  type Channel, type Session, type Turn,
} from "@/dialog/engine";
import { listen, speak, stopListening, stopSpeaking } from "@/voice/speech";
import { onService, report, type ServiceEvent } from "@/services/mode";
import { LANGS } from "@/lang/languages";
import { reprompt } from "@/dialog/engine";
import { t } from "@/lang/strings";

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
  const [busy, setBusy] = useState(false);
  const [events, setEvents] = useState<ServiceEvent[]>([]);
  const [muted, setMuted] = useState(false);
  const [handsFree, setHandsFree] = useState(true);
  const [noisy, setNoisy] = useState(false);
  const [micError, setMicError] = useState(false);
  const [, force] = useState(0);
  const sRef = useRef<Session | null>(null);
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

  // Speak the whole reply as one utterance, then (and only then) open the mic.
  const sayTurn = useCallback(async (turn: Turn) => {
    const s = sRef.current;
    if (!s) return;
    refresh();
    if (!alive.current && !turn.say.length) return;
    for (const text of turn.say) push("bot", text);
    const whole = turn.say.join(" ");
    lastBot.current = whole;
    if (whole) {
      setSpeaking(true);
      await speak(whole, s.lang, { muted: mutedRef.current, rate: s.slow ? 0.82 : 0.98 });
      setSpeaking(false);
    }
    refresh();
    if (turn.end || s.step === "ended" || s.step === "handoff") { alive.current = false; refresh(); return; }
    retries.current = 0;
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

  const startListening = useCallback(() => {
    const s = sRef.current;
    if (!s || !alive.current) return;
    stopSpeaking();
    setListening(true);
    setInterim("");
    let gotFinal = false;
    listen(s.lang, {
      onInterim: (t) => setInterim(t),
      onFinal: (t, c) => {
        gotFinal = true;
        setListening(false);
        setInterim("");
        if (looksLikeEcho(t)) { report("Ignored own voice", "mock", t.slice(0, 40)); startListening(); return; }
        void sendText(t, noisyRef.current ? Math.min(c, 0.45) : c);
      },
      onEnd: () => {
        setListening(false);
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

  const sendText = useCallback(async (text: string, confidence = 0.9) => {
    const s = sRef.current;
    if (!s || !text.trim() || busyRef.current) return;
    busyRef.current = true;
    stopSpeaking();
    stopListening();
    setListening(false);
    push("user", text);
    setBusy(true);
    try {
      const turn = await handle(s, { text, confidence }, channel);
      setBusy(false);
      busyRef.current = false;
      await sayTurn(turn);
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

  const begin = useCallback(async (phone: string) => {
    stopSpeaking();
    const s = newSession(phone, device);
    sRef.current = s;
    alive.current = true;
    setSession(s);
    setLines([]);
    setEvents([]);
    report("Call connected", "mock", `${channel === "call" ? "Phone call" : "App"} from ${phone}`);
    await sayTurn(start(s));
  }, [device, channel]);

  const end = useCallback(() => {
    const s = sRef.current;
    stopSpeaking();
    stopListening();
    if (s && s.step !== "booked" && s.step !== "ended") leaveForWhatsApp(s);
    alive.current = false;
    setListening(false);
    refresh();
  }, []);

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

  useEffect(() => () => { stopSpeaking(); stopListening(); }, []);

  return {
    micError, session, lines, interim, speaking, listening, busy, events, muted, setMuted, handsFree, setHandsFree, noisy, setNoisy,
    begin, end, sendText, sendDigits, startListening, stopListening: () => { stopListening(); setListening(false); }, approveDigilocker, pay, waSend,
    active: alive.current, langName: session ? LANGS[session.lang].native : "",
  };
}

export type Conversation = ReturnType<typeof useConversation>;

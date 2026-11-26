import { useCallback, useEffect, useRef, useState } from "react";
import {
  digilockerApproved, handle, leaveForWhatsApp, newSession, paymentDone, silence, start,
  type Channel, type Session, type Turn,
} from "@/dialog/engine";
import { listen, speak, stopListening, stopSpeaking } from "@/voice/speech";
import { onService, report, type ServiceEvent } from "@/services/mode";
import { LANGS } from "@/lang/languages";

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
  const [, force] = useState(0);
  const sRef = useRef<Session | null>(null);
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

  const sayTurn = useCallback(async (turn: Turn) => {
    const s = sRef.current;
    if (!s) return;
    refresh();
    for (const text of turn.say) {
      if (!alive.current) return;
      push("bot", text);
      setSpeaking(true);
      await speak(text, s.lang, { muted: mutedRef.current, rate: 1.03 });
      setSpeaking(false);
    }
    refresh();
    if (turn.end) { alive.current = s.step !== "ended" && s.step !== "handoff" ? alive.current : false; }
    if (alive.current && handsFreeRef.current && !["paying", "digilocker_wait", "ended", "handoff", "pin"].includes(s.step)) startListening();
  }, []);

  const startListening = useCallback(() => {
    const s = sRef.current;
    if (!s || !alive.current) return;
    setListening(true);
    setInterim("");
    let gotFinal = false;
    listen(s.lang, {
      onInterim: (t) => setInterim(t),
      onFinal: (t, c) => { gotFinal = true; setListening(false); setInterim(""); void sendText(t, noisyRef.current ? Math.min(c, 0.45) : c); },
      onEnd: () => {
        setListening(false);
        if (!gotFinal && alive.current && handsFreeRef.current) {
          const st = sRef.current;
          if (st && !["paying", "digilocker_wait", "ended", "handoff", "booked", "pin"].includes(st.step)) void sayTurn(silence(st));
        }
      },
      onError: (m) => { setListening(false); if (m !== "no-speech" && m !== "aborted") report("Speech to text", "fallback", m === "no-stt" ? "This browser has no speech input, type instead" : m); },
    });
  }, []);

  const sendText = useCallback(async (text: string, confidence = 0.9) => {
    const s = sRef.current;
    if (!s || !text.trim()) return;
    stopSpeaking();
    stopListening();
    push("user", text);
    setBusy(true);
    const turn = await handle(s, { text, confidence }, channel);
    setBusy(false);
    await sayTurn(turn);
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
    session, lines, interim, speaking, listening, busy, events, muted, setMuted, handsFree, setHandsFree, noisy, setNoisy,
    begin, end, sendText, sendDigits, startListening, stopListening: () => { stopListening(); setListening(false); }, approveDigilocker, pay, waSend,
    active: alive.current, langName: session ? LANGS[session.lang].native : "",
  };
}

export type Conversation = ReturnType<typeof useConversation>;

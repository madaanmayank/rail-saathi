// WhatsApp as the main channel: the same conversation as the phone call, one message or voice note at a time.
// The caller says hello, gets the intro, then answers each question with a voice note (or text). Replies come back as
// voice notes with the words underneath. The OTP arrives as an SMS, payment as a UPI request, the ticket as a card.
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useConversation } from "./useConversation";
import { recordNote, speak, stopListening, stopSpeaking, type Note } from "@/voice/speech";
import { classLabel, dateLabel, placeLabel } from "@/dialog/engine";
import { hhmm } from "@/engine/rail";
import { resetNumber } from "@/store/profiles";
import { BsWhatsapp, BsCheck2All, BsEmojiSmile, BsPaperclip, BsCamera, BsThreeDotsVertical, BsPlayFill, BsPauseFill, BsVolumeUpFill, BsVolumeMuteFill } from "react-icons/bs";
import { IoCall, IoVideocam, IoArrowBack, IoSend, IoTrashOutline } from "react-icons/io5";
import { MdVerified, MdMic } from "react-icons/md";
import type { Lang } from "@/lang/languages";
import { useSuggestions } from "./suggest";

// A number of its own, so a WhatsApp booking never mixes with the phone call demo.
export const WA_PHONE = "98111 22334";

const pop = { initial: { opacity: 0, y: 8, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: { duration: 0.2 } };

const STARTERS: Record<"hi" | "en", { hello: string; examples: string[] }> = {
  hi: { hello: "नमस्ते", examples: ["दिल्ली से पटना जाना है, 12 नवंबर, हम दो लोग", "मेरा टिकट कन्फर्म हुआ क्या?"] },
  en: { hello: "Hello", examples: ["Delhi to Patna on 12 November, two of us", "Is my ticket confirmed?"] },
};

const GREETING = /^(hi+|hello|hey|hlo|namaste|namaskar|नमस्ते|नमस्कार|हेलो|हैलो|हाय|राम राम|ram ram|pranam|प्रणाम|সত্|নমস্কার|ਸਤ ਸ੍ਰੀ ਅਕਾਲ|सत श्री अकाल|sat sri akal|வணக்கம்)[\s!.,।]*$/i;

const WAVE = [5, 9, 14, 8, 12, 17, 10, 6, 13, 16, 9, 7, 12, 15, 8, 5, 10, 13, 7, 4, 9, 12];
const clock = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: false });

function secs(text: string) { return Math.max(2, Math.min(29, Math.round(text.length / 14))); }

export function WhatsAppStage({ lang }: { lang: "hi" | "en" }) {
  const c = useConversation("app", "smart");
  const [v, setV] = useState("");
  const [rec, setRec] = useState(false);
  const [heard, setHeard] = useState("");
  const [noted, setNoted] = useState(false); // the visitor has recorded a voice note at least once
  const [recSecs, setRecSecs] = useState(0); // length of the voice note being recorded
  const [sending, setSending] = useState(false); // the note was sent and is being turned into words
  const note = useRef<Note | null>(null);
  const [voiceOn, setVoiceOn] = useState(true);
  const [first, setFirst] = useState<{ text: string; voice: boolean } | null>(null);
  const [booting, setBooting] = useState(false); // Rail Saathi is "recording" its first voice note
  const booted = useRef(false);
  const [playing, setPlaying] = useState<number | null>(null);
  const voiceTexts = useRef(new Set<string>());
  const starting = useRef(false);
  const waiting = useRef<string[]>([]); // messages sent while a reply was still coming
  const cuts = useRef(new Set<number>()); // where one reply ends and the next begins (after an OTP tap or a payment)
  const mark = () => cuts.current.add(c.lines.length);
  const spoken = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  const s = c.session;

  // The hook must not talk or open the mic by itself: here every reply is a voice note the user plays (or auto-plays).
  useEffect(() => { c.setMuted(true); c.setHandsFree(false); return () => { stopSpeaking(); stopListening(); }; }, []);
  useEffect(() => { ref.current?.scrollTo({ top: 1e6, behavior: "smooth" }); }, [c.lines.length, s?.step, c.busy]);

  // Group the bot's lines into one voice note per reply. A long reply (payment done, then the ticket) is split
  // at sentence ends into notes of a listenable length, each with its own voice.
  const MAX = 170;
  const items: { who: "bot" | "user"; text: string; voice: boolean; id: number }[] = [];
  if (first) items.push({ who: "user", text: first.text, voice: first.voice, id: -1 });
  c.lines.forEach((l, i) => {
    if (l.who !== "bot") { items.push({ who: l.who, text: l.text, voice: voiceTexts.current.has(l.text), id: l.id }); return; }
    const parts = l.text.match(/[^।.!?？]+[।.!?？]*\s*/g) ?? [l.text];
    let k = 0;
    for (const part of parts) {
      const last = items[items.length - 1];
      // one line of the reply can become a few notes; separate lines are separate notes, so each gets its voice
      if (k > 0 && last?.who === "bot" && (last.text + " " + part).trim().length <= MAX) last.text = (last.text + " " + part.trim()).trim();
      else items.push({ who: "bot", text: part.trim(), voice: true, id: l.id * 100 + k });
      k++;
    }
  });

  // New replies play by themselves, one after another, like opening voice notes.
  const queue = items.filter((x) => x.who === "bot" && x.id > spoken.current);
  const tail = queue[queue.length - 1];
  useEffect(() => {
    if (!queue.length || c.busy) return;
    let stop = false;
    const t = setTimeout(async () => {
      for (const x of queue) {
        if (stop) return;
        if (x.id <= spoken.current) continue; // skipped because the caller already replied
        spoken.current = x.id;
        if (voiceOn) await play(x.id, x.text);
      }
    }, 350);
    return () => { stop = true; clearTimeout(t); };
  }, [tail?.id, tail?.text, c.busy, voiceOn]);

  // Point at the mic once the bot has finished its voice note, until the visitor records their first one.
  const hintMic = !noted && !rec && !c.busy && playing === null && items.length > 0 && items[items.length - 1].who === "bot";
  // shown only once things have been quiet for a moment, so it does not flicker between two voice notes
  const [hintOn, setHintOn] = useState(false);
  useEffect(() => { if (!hintMic) { setHintOn(false); return; } const t = setTimeout(() => setHintOn(true), 900); return () => clearTimeout(t); }, [hintMic]);

  const play = (id: number, text: string): Promise<void> => {
    if (playing === id) { stopSpeaking(); setPlaying(null); return Promise.resolve(); }
    setPlaying(id);
    return speak(text, (s?.lang ?? lang) as Lang).then(() => setPlaying((p) => (p === id ? null : p)));
  };

  const send = async (text: string, voice: boolean) => {
    if (!text.trim()) return;
    stopSpeaking(); setPlaying(null);
    // The caller has moved on: whatever the bot had not finished saying is skipped, only the reply to this message plays.
    spoken.current = Math.max(spoken.current, ...items.filter((x) => x.who === "bot").map((x) => x.id));
    if (voice) voiceTexts.current.add(text);
    if (starting.current) { waiting.current.push(text); return; }
    if (!s) {
      starting.current = true;
      setFirst({ text, voice });
      resetNumber(WA_PHONE);
      await c.begin(WA_PHONE, { lang, sample: true });
      // "Hello" just opens the chat. Anything more ("Delhi to Patna, two of us") is also the first answer.
      if (!GREETING.test(text.trim())) await c.sendText(text, 0.9);
      starting.current = false;
      return;
    }
    // On WhatsApp people send the next message before the reply comes: keep it and send it once the reply is out.
    if (c.busy || waiting.current.length) { waiting.current.push(text); return; }
    await c.sendText(text, 0.9);
  };
  useEffect(() => {
    if (c.busy || !waiting.current.length || !s) return;
    const next = waiting.current.shift()!;
    void c.sendText(next, 0.9);
  }, [c.busy, c.lines.length]);

  // Like WhatsApp: tap the mic to start, speak as long as you like (pauses are fine), tap send to send the whole note, or the bin to throw it away.
  useEffect(() => { if (!rec) return; setRecSecs(0); const t = setInterval(() => setRecSecs((x) => x + 1), 1000); return () => clearInterval(t); }, [rec]);
  const startNote = () => {
    setNoted(true);
    stopSpeaking(); setPlaying(null);
    const n = recordNote((s?.lang ?? lang) as Lang, { onInterim: (t) => setHeard(t), onError: () => { setRec(false); note.current = null; } });
    if (!n) return;
    note.current = n; setHeard(""); setRec(true);
  };
  const sendNote = async () => {
    const n = note.current; if (!n) return;
    note.current = null; setSending(true);
    const text = await n.stop();
    setRec(false); setHeard(""); setSending(false);
    if (text) void send(text, true);
  };
  const cancelNote = () => { note.current?.cancel(); note.current = null; setRec(false); setHeard(""); };
  useEffect(() => () => { note.current?.cancel(); }, []);

  // The chat opens with Rail Saathi writing first: a short pause, then the intro as a voice note.
  const startChat = async () => {
    if (starting.current) return;
    starting.current = true; setBooting(true);
    resetNumber(WA_PHONE);
    await new Promise((r) => setTimeout(r, 1100));
    await c.begin(WA_PHONE, { lang, sample: true });
    setBooting(false); starting.current = false;
  };
  useEffect(() => { if (booted.current) return; booted.current = true; void startChat(); }, []);

  const restart = () => { waiting.current = []; starting.current = false; stopSpeaking(); stopListening(); c.reset(); setFirst(null); spoken.current = 0; voiceTexts.current.clear(); cuts.current.clear(); void startChat(); };

  const st = STARTERS[lang];
  const b = s?.step === "booked" || s?.step === "return_q" ? s.booking : undefined;
  // Suggested replies under every answer: what a good answer looks like here, one tap to send. (Payment and the OTP have their own cards.)
  const suggested = useSuggestions(c);
  const chips = !s || !items.length || booting || c.busy || s.step === "id_otp" || s.step === "paying" ? [] : suggested.map((x) => x.text);

  return (
    <div className="wa-stage">
      <div className="wa-phone">
        <div className="wa-head">
          <IoArrowBack size={20} />
          <span className="wa-ava" aria-hidden><BsWhatsapp size={18} /></span>
          <div><b>Rail Saathi <MdVerified size={14} className="wa-vf" /></b><small>{c.busy || booting ? (lang === "en" ? "recording a voice note…" : "वॉइस नोट रिकॉर्ड कर रही है…") : "online"}</small></div>
          <button className="wa-x" onClick={() => setVoiceOn((x) => !x)} aria-pressed={voiceOn} title={voiceOn ? "Auto-play on: each reply plays by itself" : "Auto-play off"} aria-label="Auto-play replies">{voiceOn ? <BsVolumeUpFill size={16} /> : <BsVolumeMuteFill size={16} />}</button>
          <IoVideocam size={20} /><IoCall size={18} /><BsThreeDotsVertical size={16} />
        </div>
        <div className="wa" ref={ref}>
          <div className="wa-day">{lang === "en" ? "Messages are simulated. Nothing is sent." : "यह संदेश नकली हैं, कुछ भेजा नहीं जाता।"}</div>
          {items.map((m) => (
            <motion.div key={m.id} className={`wa-msg ${m.who === "user" ? "me" : ""}`} {...pop}>
              {m.voice ? (
                <>
                  <button className={`wa-note ${playing === m.id ? "on" : ""} ${m.who === "user" ? "mine" : ""}`} onClick={() => play(m.id, m.text)} aria-label="Play voice note">
                    <span className="wa-pl">{playing === m.id ? <BsPauseFill size={16} /> : <BsPlayFill size={16} />}</span>
                    <span className="wa-wv">{WAVE.map((h, i) => <i key={i} style={{ height: h }} />)}</span>
                    <em>0:{String(secs(m.text)).padStart(2, "0")}</em>
                  </button>
                  <div className="wa-tx">{m.text}</div>
                </>
              ) : m.text}
              <span className="wa-time">{clock} {m.who === "user" && <BsCheck2All size={14} className="wa-ticks" />}</span>
            </motion.div>
          ))}
          {s?.step === "id_otp" && s.sms && (
            <motion.div className="wa-sms" {...pop}>
              <small>SMS · IRCTC</small>{s.sms.text}
              <button onClick={() => void send(s.otp ?? "", false)}>{lang === "en" ? "Send the code" : "कोड भेजें"}</button>
            </motion.div>
          )}
          {s?.step === "paying" && (
            <motion.div className="wa-msg wa-pay" {...pop}>
              <small>UPI</small><b>₹{s.chosen ? s.passengers.length * s.chosen.fare : ""}</b>
              <span>Rail Saathi · IRCTC</span>
              <div className="row"><button onClick={() => { mark(); void c.pay(true); }}>{lang === "en" ? "Pay with UPI" : "UPI से भरें"}</button><button className="ghost" onClick={() => { mark(); void c.pay(false); }}>{lang === "en" ? "Payment fails" : "पेमेंट फेल"}</button></div>
            </motion.div>
          )}
          {b && (
            <motion.div className="wa-msg" {...pop}>
              <div className="wa-ticket">
                <div className="hd"><span>{b.trainNumber} {b.trainName}</span><span>PNR {b.pnr}</span></div>
                <div className="bd">
                  {placeLabel(b.from, s!.lang)} → {placeLabel(b.to, s!.lang)} · {dateLabel(b.date, s!.lang)} · {hhmm(b.depMin)}<br />
                  {classLabel(b.cls)} · ₹{b.total}<br />
                  <b>{b.passengers.map((p) => `${p.name.split(" ")[0]} ${p.status === "CNF" ? `${p.coach}-${p.berth}` : p.status}`).join(" · ")}</b>
                </div>
              </div>
            </motion.div>
          )}
          {(c.busy || booting) && <div className="wa-msg wa-typing"><i /><i /><i /></div>}
        </div>
        {chips.length > 0 && <div className="wa-chips">{chips.map((x) => <button key={x} onClick={() => void send(x, false)}>{x}</button>)}</div>}
        <form className="wa-input" onSubmit={(e) => { e.preventDefault(); const t = v; setV(""); void send(t, false); }}>
          {rec || sending ? (
            <div className="wa-rec">
              <button type="button" className="wa-bin" onClick={cancelNote} disabled={sending} aria-label="Discard voice note"><IoTrashOutline size={20} /></button>
              <span className="wa-dot" aria-hidden />
              <span className="wa-clock">{Math.floor(recSecs / 60)}:{String(recSecs % 60).padStart(2, "0")}</span>
              <span className="wa-live">{sending ? (lang === "en" ? "Sending…" : "भेज रही हूँ…") : heard || (lang === "en" ? "Recording… tap send when you are done" : "रिकॉर्ड हो रहा है… बोलकर पूरा करें, फिर भेजें")}</span>
            </div>
          ) : (
            <div className="wa-pill"><span className="wa-in-ic"><BsEmojiSmile size={20} /></span><input value={v} onChange={(e) => setV(e.target.value)}
              placeholder={lang === "en" ? "Message, or tap the mic for a voice note" : "लिखिए, या वॉइस नोट के लिए माइक दबाइए"} aria-label="WhatsApp message" /><span className="wa-in-ic"><BsPaperclip size={19} /><BsCamera size={19} /></span></div>
          )}
          {rec || sending ? <button type="button" onClick={() => void sendNote()} disabled={sending} aria-label="Send voice note"><IoSend size={18} /></button>
            : v.trim() ? <button type="submit" aria-label="Send"><IoSend size={18} /></button>
            : <button type="button" onClick={startNote} aria-label="Record a voice note" className={hintOn ? "nudge" : ""}><MdMic size={22} /></button>}
        </form>
      </div>
      <aside className="wa-side">
        <h3>WhatsApp, voice note by voice note</h3>
        <ol>
          <li>Rail Saathi writes first, with a short voice note: who it is and what it can do. You just reply.</li>
          <li>Say where you are going in one voice note. It asks only for what is missing, one question per reply.</li>
          <li>The IRCTC code comes by SMS, the payment as a UPI request, the ticket as a card here.</li>
        </ol>
        <p className="note">Same conversation as the phone call: same understanding, same languages. Voice notes are heard with the browser's speech recognition here; a real number would use Sarvam speech-to-text on the audio file.</p>
        <button className="btn-ghost" onClick={restart}>Start over</button>
      </aside>
    </div>
  );
}

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { berthSummary, classLabel, dateLabel, journeyCard, placeLabel, statusText, type Session } from "@/dialog/engine";
import { hhmm, type Option } from "@/engine/rail";
import type { Conversation, Line } from "./useConversation";
import type { ServiceEvent } from "@/services/mode";
import { Chat, Mic, Send } from "./icons";
import { t } from "@/lang/strings";
import { ui } from "@/lang/ui";

const pop = { initial: { opacity: 0, y: 6, scale: 0.96 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: { type: "spring", stiffness: 420, damping: 30 } };

function askingSlot(s: Session): string {
  if (s.step !== "collect" && s.step !== "pref" && s.step !== "greet") return "";
  if (s.step === "pref") return "pref";
  return !s.slots.to ? "to" : !s.slots.from ? "from" : !s.slots.date ? "date" : !s.slots.pax ? "pax" : "";
}

// The form that fills itself while the caller talks.
export function JourneyCard({ s }: { s: Session | null }) {
  if (!s) return <EmptyTicket />;
  const j = journeyCard(s);
  const asking = askingSlot(s);
  const searching = s.step === "options" || s.step === "alt";
  const b = j.booking;
  const confirmed = b?.passengers.some((p) => p.status === "CNF");
  return (
    <div className="ticket" aria-live="polite">
      {b && <motion.div className={`stamp ${confirmed ? "" : "wl"}`} initial={{ scale: 1.8, opacity: 0, rotate: -20 }} animate={{ scale: 1, opacity: 1, rotate: -8 }} transition={{ type: "spring", stiffness: 300, damping: 16 }}>{confirmed ? "CNF" : b.passengers[0]?.status}</motion.div>}
      <div className="ticket-top">
        <div className="ticket-route">
          <Slot value={j.from} placeholder="From" asking={asking === "from"} />
          <span className="arrow">{searching && <motion.span className="train-dot" initial={{ left: 0 }} animate={{ left: "calc(100% - 10px)" }} transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }} />}</span>
          <Slot value={j.to} placeholder="To" asking={asking === "to"} />
        </div>
        <div className="chips">
          <Chip value={j.date} placeholder="Date" asking={asking === "date"} />
          <Chip value={j.pax ? t(s.lang, "people", { n: j.pax }) : ""} placeholder="People" asking={asking === "pax"} />
          {j.lower && <Chip value={t(s.lang, "berth_lower")} />}
          <Chip value={j.time && j.time !== "any" ? j.time : j.kind && j.kind !== "any" ? j.kind : j.time === "any" ? "Any time" : ""} placeholder="Time" asking={asking === "pref"} />
          {j.cls && <Chip value={classLabel(j.cls)} />}
        </div>
      </div>
      <div className="perf" />
      <div className="ticket-bottom">
        {j.train ? (
          <>
            <div>
              <div className="train">{j.train}</div>
              <div className="meta">{j.dep} → {j.arr} · {b ? `PNR ${b.pnr}` : j.status}</div>
            </div>
            <div className="fare">₹{j.fare}</div>
          </>
        ) : (
          <div className="meta" style={{ gridColumn: "1 / -1" }}>{searching ? "Checking trains…" : "Train, class and fare appear here"}</div>
        )}
        {j.passengers.length > 0 && (
          <div className="pax-list">
            {(b ? b.passengers : j.passengers).map((p, i) => (
              <motion.div className="pax" key={p.name + i} {...pop}>
                <span>{p.name}, {p.age}{p.gender === "F" ? " F" : " M"}{p.verified ? " · DigiLocker" : ""}</span>
                {"status" in p ? <span className={p.status === "CNF" ? "ok" : ""}>{p.status === "CNF" ? `${(p as any).coach}/${(p as any).berth} ${(p as any).berthType}` : (p as any).status}</span> : p.lower ? <span>{t(s.lang, "berth_lower")}</span> : null}
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyTicket() {
  return (
    <div className="ticket">
      <div className="ticket-top">
        <div className="ticket-route"><span className="slot-empty">From</span><span className="arrow" /><span className="slot-empty">To</span></div>
        <div className="chips"><span className="chip empty">Date</span><span className="chip empty">People</span><span className="chip empty">Time</span></div>
      </div>
      <div className="perf" />
      <div className="ticket-bottom"><div className="meta">Start a call. Every detail you say lands here.</div></div>
    </div>
  );
}

function Slot({ value, placeholder, asking }: { value: string; placeholder: string; asking?: boolean }) {
  return (
    <AnimatePresence mode="popLayout">
      {value ? <motion.span key={value} {...pop}>{value}</motion.span> : <span key="e" className={`slot-empty ${asking ? "slot-asking" : ""}`}>{placeholder}</span>}
    </AnimatePresence>
  );
}
function Chip({ value, placeholder, asking }: { value: string; placeholder?: string; asking?: boolean }) {
  if (!value && !placeholder) return null;
  return value ? <motion.span className="chip" key={value} {...pop}>{value}</motion.span> : <span className={`chip empty ${asking ? "asking" : ""}`}>{placeholder}</span>;
}

export function OptionCards({ c }: { c: Conversation }) {
  const s = c.session;
  if (!s) return null;
  if (s.step === "alt" && s.alts[s.altIndex]) {
    const a = s.alts[s.altIndex];
    return (
      <div className="opts">
        <OptionRow o={s.chosen!} n={0} lang={s.lang} muted />
        <OptionRow o={a} n={0} lang={s.lang} alt label={altLabel(a, s)} onPick={() => c.sendText("haan")} />
      </div>
    );
  }
  if (s.step !== "options") return null;
  return (
    <div className="opts">
      {s.options.map((o, i) => <OptionRow key={o.train.number + o.to} o={o} n={i + 1} lang={s.lang} onPick={() => c.sendDigits(String(i + 1))} />)}
    </div>
  );
}

function altLabel(a: Option, s: Session): string {
  if (a.reason === "nearby") return `Same train, get off at ${placeLabel(a.to, "en")}`;
  if (a.reason === "further") return `Book till ${placeLabel(a.bookTo, "en")}, get off at ${placeLabel(a.to, "en")}`;
  if (a.reason === "earlier") return `Book from ${placeLabel(a.bookFrom, "en")}, board at ${placeLabel(a.from, "en")}`;
  if (a.reason === "otherdate") return `On ${dateLabel(a.date, "en")}`;
  return `In ${classLabel(a.cls)}`;
}

function OptionRow({ o, n, lang, onPick, alt, muted, label }: { o: Option; n: number; lang: any; onPick?: () => void; alt?: boolean; muted?: boolean; label?: string }) {
  return (
    <motion.button className={`opt ${alt ? "alt" : ""}`} onClick={onPick} disabled={!onPick} style={muted ? { opacity: 0.55 } : undefined} {...pop}>
      <span className="n">{n || (alt ? "✓" : "–")}</span>
      <span className="name">{o.train.name}</span>
      <span className="price">₹{o.fare}</span>
      <span className="sub">{label ? `${label} · ` : ""}{hhmm(o.depMin)} · {placeLabel(o.from, "en")} → {placeLabel(o.to, "en")} · <span className={`st ${o.avail.status}`}>{statusText(o, lang)}</span></span>
    </motion.button>
  );
}

export function ServiceLog({ events }: { events: ServiceEvent[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo({ top: 1e6 }); }, [events.length]);
  return (
    <div className="log" ref={ref}>
      {events.length === 0 && <div className="note">Each step shows here, marked Live, Mock or Snapshot.</div>}
      {events.map((e, i) => (
        <div className="log-row" key={i}>
          <span className={`dot ${e.source}`} />
          <span>{e.service}</span>
          <span className={`pill ${e.source}`}>{e.source === "fallback" ? "Fell back" : e.source === "snapshot" ? "Snapshot" : e.source === "live" ? "Live" : "Mock"}</span>
          {e.detail && <span className="d">{e.detail}</span>}
        </div>
      ))}
    </div>
  );
}

export function Transcript({ lines, interim }: { lines: Line[]; interim: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo({ top: 1e6 }); }, [lines.length, interim]);
  return (
    <div className="transcript" ref={ref}>
      {lines.length === 0 && <div className="note">The conversation appears here.</div>}
      {lines.map((l) => <div key={l.id} className={l.who === "bot" ? "b" : "u"}>{l.text}</div>)}
      {interim && <div className="interim">{interim}</div>}
    </div>
  );
}

export function ActionCards({ c }: { c: Conversation }) {
  const s = c.session;
  if (!s) return null;
  if (s.step === "digilocker_wait")
    return (
      <div className="action-card">
        <p>DigiLocker consent link sent on WhatsApp (mock). The caller approves sharing their family's names.</p>
        <button className="ok-btn" onClick={c.approveDigilocker}>Approve in DigiLocker</button>
      </div>
    );
  if (s.step === "paying")
    return (
      <div className="action-card">
        <p>{s.device === "feature" ? "UPI 123PAY request on the feature phone" : "UPI link on WhatsApp"} for ₹{(s.chosen?.fare ?? 0) * s.passengers.length} (test payment).</p>
        <button className="ok-btn" onClick={() => c.pay(true)}>Pay</button>
        <button className="bad-btn" onClick={() => c.pay(false)}>Fail payment</button>
      </div>
    );
  if (s.step === "pin") return <div className="action-card"><p>Type the PIN on the phone keypad. Demo PIN is 1234.</p></div>;
  return null;
}

export function TypeBox({ c, placeholder }: { c: Conversation; placeholder?: string }) {
  const [v, setV] = useState("");
  return (
    <form className="typebox" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { c.sendText(v); setV(""); } }}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder ?? "No mic? Type what the caller says"} aria-label="Type instead of speaking" />
      <button className="ghost" type="submit">Say</button>
    </form>
  );
}

export function WhatsApp({ c, compact }: { c: Conversation; compact?: boolean }) {
  const s = c.session;
  const [v, setV] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo({ top: 1e6 }); }, [s?.wa.length]);
  if (!s) return null;
  const b = s.booking ?? s.profile.bookings[0];
  const chips = s.lang === "en" ? ["Is my ticket confirmed?", "Cancel one ticket", "Where is the train?"] : ["टिकट कन्फर्म हुआ?", "एक टिकट कैंसल करना है", "ट्रेन कहाँ है?"];
  const T = ui(s.lang);
  return (
    <div style={{ display: "flex", flexDirection: "column", height: compact ? "100%" : 420, borderRadius: compact ? 0 : 14, overflow: "hidden", border: compact ? 0 : "1px solid var(--line)" }}>
      <div className="wa-head"><Chat size={18} /> {ui(s.lang).appName}</div>
      <div className="wa" ref={ref}>
        <div className="wa-msg">{t(s.lang, "wa_hello")}</div>
        {s.wa.map((m) => (
          <motion.div key={m.id} className={`wa-msg ${m.from === "user" ? "me" : ""}`} {...pop}>
            {m.voice && <div className="wa-voice"><Mic size={14} /><span className="bars" />0:0{Math.min(9, 2 + Math.round(m.text.length / 25))}</div>}
            {m.kind === "ticket" && b ? (
              <div className="wa-ticket">
                <div className="hd"><span>{b.trainNumber} {b.trainName}</span><span>PNR {b.pnr}</span></div>
                <div className="bd">
                  {placeLabel(b.from, s.lang)} → {placeLabel(b.to, s.lang)} · {dateLabel(b.date, s.lang)} · {hhmm(b.depMin)}<br />
                  {classLabel(b.cls)} · ₹{b.total}<br />
                  <b>{berthSummary(b)}</b>
                  {b.bookTo !== b.to && <><br />{placeLabel(b.bookTo, s.lang)} {ui(s.lang).ticketTill}, {placeLabel(b.to, s.lang)} {ui(s.lang).getOff}</>}
                </div>
              </div>
            ) : m.kind === "pay" ? (
              <div><b>{m.text}</b><br /><span className="note">{ui(s.lang).payWith}</span></div>
            ) : m.kind === "digilocker" ? (
              <div><b>{ui(s.lang).digilocker}</b><br />{ui(s.lang).shareNames}</div>
            ) : (
              m.text
            )}
          </motion.div>
        ))}
      </div>
      {b && <div className="wa-chips">{chips.map((x) => <button key={x} onClick={() => c.waSend(x)}>{x}</button>)}</div>}
      <form className="wa-input" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { c.waSend(v); setV(""); } }}>
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder={T.typeHere} aria-label="WhatsApp message" />
        <button type="submit" aria-label="Send"><Send size={16} /></button>
      </form>
    </div>
  );
}

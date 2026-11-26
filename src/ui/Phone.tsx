// The whole product on one phone: a call with Rail Saathi, one question at a time,
// with a picture of the current step so anyone can follow without reading.
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useConversation, type Conversation } from "./useConversation";
import { berthSummary, classLabel, dateLabel, journeyCard, placeLabel, seatColour, spokenTime, type Session, type Step } from "@/dialog/engine";
import { hhmm, type Option } from "@/engine/rail";
import { DEMO_NUMBERS } from "@/store/profiles";
import { LANGS } from "@/lang/languages";
import { SCENARIOS, useScenario } from "./Scenario";
import { setNoise } from "@/voice/speech";
import { ServiceLog, Transcript, WhatsApp } from "./Panels";
import { Chat, Keypad, Mic, Phone as PhoneIcon, Play } from "./icons";

const STAGES = [
  { icon: "🪪", hi: "पहचान", en: "Identity" },
  { icon: "📍", hi: "यात्रा", en: "Trip" },
  { icon: "🚆", hi: "ट्रेन", en: "Train" },
  { icon: "👨‍👩‍👧", hi: "यात्री", en: "Passengers" },
  { icon: "💰", hi: "पैसा", en: "Payment" },
  { icon: "🎫", hi: "टिकट", en: "Ticket" },
];

function stageOf(step: Step): number {
  if (step.startsWith("id_")) return 0;
  if (["options", "alt", "tatkal_q"].includes(step)) return 2;
  if (["pax_saved_q", "digilocker_q", "digilocker_wait", "pax_name", "pax_age", "pax_gender"].includes(step)) return 3;
  if (["readback", "pin", "paying"].includes(step)) return 4;
  if (["booked", "wa_cancel_q"].includes(step)) return 5;
  return 1;
}

const NEED_LEN: Partial<Record<Step, number>> = { id_aadhaar: 12, id_otp: 6, id_pin1: 4, id_pin2: 4, pin: 4 };

export function StepBar({ stage, active }: { stage: number; active: boolean }) {
  return (
    <ol className="stepbar" aria-label="Booking steps">
      {STAGES.map((st, i) => (
        <li key={st.en} className={!active ? "" : i < stage ? "done" : i === stage ? "now" : ""}>
          <span className="ic" aria-hidden>{i < stage && active ? "✓" : st.icon}</span>
          <span className="w">{st.hi}</span>
          <span className="e">{st.en}</span>
        </li>
      ))}
    </ol>
  );
}

export default function PhoneDemo({ drawer }: { drawer: (c: Conversation, sc: ReturnType<typeof useScenario>) => React.ReactNode }) {
  const c = useConversation("call", "feature");
  const sc = useScenario(c);
  const [phone, setPhone] = useState(DEMO_NUMBERS[2].phone);
  const [keys, setKeys] = useState(false);
  const [typing, setTyping] = useState(false);
  const [wa, setWa] = useState(false);
  const [buf, setBuf] = useState("");
  const [seconds, setSeconds] = useState(0);
  const maxStage = useRef(0);
  const s = c.session;
  const inCall = !!s && c.active;
  const stage = s ? stageOf(s.step) : 0;
  if (s && ["ended", "handoff"].includes(s.step)) { /* keep last stage */ } else maxStage.current = stage;

  useEffect(() => { setNoise(c.noisy); return () => setNoise(false); }, [c.noisy]);
  useEffect(() => { if (!inCall) return; const id = setInterval(() => setSeconds((x) => x + 1), 1000); return () => clearInterval(id); }, [inCall]);
  useEffect(() => { setBuf(""); setKeys(!!(s && NEED_LEN[s.step])); }, [s?.step]);
  useEffect(() => { if (s?.step === "booked" && sc.running?.acts.some((a) => "wa" in a) && !c.speaking) setWa(true); }, [s?.step, c.speaking]);

  const call = async (num = phone) => { setSeconds(0); setWa(false); setKeys(false); await c.begin(num); };
  const press = (k: string) => {
    if (!s) return;
    const need = NEED_LEN[s.step];
    if (!need) { c.sendDigits(k); return; }
    const d = (buf + k).slice(0, need);
    setBuf(d);
    if (d.length === need) { setBuf(""); c.sendDigits(d); }
  };
  const lastBot = c.lines.filter((l) => l.who === "bot").slice(-1)[0];
  const lastUser = c.lines.filter((l) => l.who === "user").slice(-1)[0];

  return (
    <div className="demo">
      <StepBar stage={maxStage.current} active={!!s} />
      <div className="phone-wrap">
        <div className="phone">
          <div className="notch" />
          <div className="screen">
            {s?.sms && s.step === "id_otp" && (
              <motion.div className="sms" initial={{ y: -60 }} animate={{ y: 0 }}>
                <b>SMS · UIDAI</b>
                <span>{s.sms.text}</span>
              </motion.div>
            )}
            {!s ? (
              <Idle phone={phone} setPhone={setPhone} onCall={() => call()} />
            ) : wa ? (
              <div className="wa-wrap">
                <WhatsApp c={c} compact />
                <button className="back" onClick={() => setWa(false)}>← कॉल</button>
              </div>
            ) : (
              <>
                <div className="callbar">
                  <div>
                    <div className="who">Rail Saathi</div>
                    <div className="sub">{inCall ? `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")} · ${LANGS[s.lang].native}` : "कॉल खत्म · Call ended"}</div>
                  </div>
                  {c.noisy && <span className="noise">🔊 शोर</span>}
                </div>
                <div className="visual"><StageVisual c={c} s={s} buf={buf} /></div>
                <div className="captions">
                  {lastUser && <div className="you">आपने कहा: “{lastUser.text}”</div>}
                  <motion.div key={lastBot?.id ?? 0} className="bot" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
                    {c.interim ? <span className="interim">{c.interim}</span> : lastBot?.text}
                  </motion.div>
                </div>
                {keys && inCall && (
                  <div className="keysheet">
                    {NEED_LEN[s.step] && <div className="dots">{Array.from({ length: NEED_LEN[s.step]! }, (_, i) => <i key={i} className={i < buf.length ? "on" : ""} />)}</div>}
                    <div className="grid">
                      {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "✕"].map((k) => (
                        <button key={k} onClick={() => (k === "⌫" ? setBuf(buf.slice(0, -1)) : k === "✕" ? setKeys(false) : press(k))}>{k}</button>
                      ))}
                    </div>
                  </div>
                )}
                {typing && inCall && <TypeLine onSend={(t) => { c.sendText(t); }} onClose={() => setTyping(false)} />}
                <div className="controls-row">
                  {inCall ? (
                    <>
                      <button className="round" aria-label="Keypad" onClick={() => setKeys(!keys)}><Keypad /></button>
                      <button className={`talk ${c.listening ? "on" : ""}`} onClick={() => (c.listening ? c.stopListening() : c.startListening())}>
                        <Mic size={26} />
                        <span>{c.listening ? "सुन रहा हूँ…" : c.speaking ? "बोल रहा हूँ" : "बोलने के लिए दबाइए"}</span>
                      </button>
                      <button className="round" aria-label="Type instead" onClick={() => setTyping(!typing)}>Aa</button>
                    </>
                  ) : (
                    <>
                      <button className="talk green" onClick={() => call(s.phone)}><PhoneIcon size={22} /><span>फिर से कॉल करें</span></button>
                      {s.wa.length > 0 && <button className="round" aria-label="WhatsApp" onClick={() => setWa(true)}><Chat /></button>}
                    </>
                  )}
                </div>
                {inCall && <button className="hangup" onClick={() => c.end()}>कॉल काटें</button>}
              </>
            )}
          </div>
        </div>
        <div className="under">
          <ScenarioMenu onPlay={(x) => { setWa(false); sc.play(x); }} running={!!sc.running} />
        </div>
      </div>
      {drawer(c, sc)}
    </div>
  );
}

function Idle({ phone, setPhone, onCall }: { phone: string; setPhone: (p: string) => void; onCall: () => void }) {
  return (
    <div className="idle">
      <div className="idle-top">
        <div className="logo">🚆</div>
        <h2>रेल साथी</h2>
        <p>बोलकर ट्रेन टिकट। किसी भी फ़ोन से।</p>
        <p className="en">Book a train ticket by talking. Any phone, your language.</p>
      </div>
      <div className="callers">
        <span className="lbl">किसके फ़ोन से कॉल करें? · Call as</span>
        {DEMO_NUMBERS.map((d) => (
          <button key={d.phone} className={phone === d.phone ? "on" : ""} onClick={() => setPhone(d.phone)}>
            <b>{d.label}</b><span>{d.phone}</span>
          </button>
        ))}
      </div>
      <button className="talk green big" onClick={onCall}><PhoneIcon size={24} /><span>कॉल करें · Call</span></button>
    </div>
  );
}

function TypeLine({ onSend, onClose }: { onSend: (t: string) => void; onClose: () => void }) {
  const [v, setV] = useState("");
  return (
    <form className="typeline" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onSend(v); setV(""); } }}>
      <input autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder="माइक नहीं? यहाँ लिखिए · Type here" />
      <button type="submit">भेजें</button>
      <button type="button" onClick={onClose} aria-label="Close">✕</button>
    </form>
  );
}

const COLOR_WORD = { green: "सीट पक्की मिलेगी", yellow: "शायद मिलेगी", red: "मुश्किल है" };
const COLOR_EN = { green: "Seat sure", yellow: "Maybe", red: "Unlikely" };

function TrainCard({ o, n, onPick, lang, note }: { o: Option; n: number; onPick?: () => void; lang: any; note?: string }) {
  const col = seatColour(o);
  return (
    <motion.button className={`tcard ${col}`} onClick={onPick} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.08 }}>
      {n > 0 && <span className="num">{n}</span>}
      <span className="t-main">
        <span className="t-time">{hhmm(o.depMin)}</span>
        <span className="t-name">{o.train.name}</span>
        {note && <span className="t-note">{note}</span>}
      </span>
      <span className="t-side">
        <span className={`seat ${col}`}>{COLOR_WORD[col]}<small>{COLOR_EN[col]}</small></span>
        <span className="t-fare">₹{o.fare}</span>
      </span>
    </motion.button>
  );
}

function StageVisual({ c, s, buf }: { c: Conversation; s: Session; buf: string }) {
  const st = stageOf(s.step);
  const j = journeyCard(s);
  if (s.step === "handoff") return <div className="big-msg">🧑‍💼<b>साथी से जोड़ रहे हैं</b><span>Connecting to a person</span></div>;
  if (st === 0) {
    const need = NEED_LEN[s.step] ?? 12;
    const label = s.step === "id_aadhaar" ? "आधार नंबर · Aadhaar" : s.step === "id_otp" ? "SMS वाले 6 अंक · OTP" : s.step === "id_pin1" ? "नया पिन · New PIN" : "पिन दोबारा · PIN again";
    return (
      <div className="idcard">
        <div className="id-head">🪪 {label}</div>
        <div className="id-digits">{Array.from({ length: need }, (_, i) => <span key={i} className={i < buf.length ? "on" : ""}>{i < buf.length ? (s.step.startsWith("id_pin") ? "•" : buf[i]) : ""}</span>)}</div>
        <div className="id-hint">कीपैड पर दबाइए · Use the keypad</div>
      </div>
    );
  }
  if (st === 1) {
    const ask = s.step === "pref" ? "pref" : !s.slots.to ? "to" : !s.slots.from ? "from" : !s.slots.date ? "date" : "pax";
    const tiles = [
      { k: "to", icon: "📍", hi: "कहाँ जाना है", v: j.to },
      { k: "from", icon: "🏠", hi: "कहाँ से", v: j.from },
      { k: "date", icon: "📅", hi: "कब", v: j.date },
      { k: "pax", icon: "👥", hi: "कितने लोग", v: j.pax ? `${j.pax}` : "" },
      { k: "pref", icon: "🕘", hi: "कौन सा समय", v: j.time === "any" ? "कोई भी" : j.time === "night" ? "रात" : j.time === "morning" ? "सुबह" : j.time === "afternoon" ? "दोपहर" : j.time === "evening" ? "शाम" : "" },
    ];
    return (
      <div className="tiles">
        {s.step === "region_pick" && s.regionChoices && (
          <div className="choices">{s.regionChoices.map((cid, i) => <button key={cid + i} onClick={() => c.sendDigits(String(i + 1))}><span className="num">{i + 1}</span>{placeLabel(cid, s.lang)}</button>)}</div>
        )}
        {s.step === "confirm_place" && s.placeCandidates && (
          <div className="choices">{s.placeCandidates.map((cid, i) => <button key={cid} onClick={() => c.sendDigits(String(i + 1))}><span className="num">{i + 1}</span>{placeLabel(cid, s.lang)}</button>)}</div>
        )}
        {tiles.map((t) => (
          <div key={t.k} className={`tile ${t.v ? "filled" : ""} ${ask === t.k && !t.v ? "asking" : ""}`}>
            <span className="ti">{t.icon}</span>
            <span className="tl">{t.hi}</span>
            <AnimatePresence mode="popLayout">
              {t.v ? <motion.b key={t.v} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>{t.v}</motion.b> : <span className="tq">?</span>}
            </AnimatePresence>
          </div>
        ))}
        {j.lower && <div className="tag">🛏️ नीचे की सीट · Lower berth</div>}
      </div>
    );
  }
  if (st === 2) {
    if (s.step === "alt" && s.alts[s.altIndex]) {
      const a = s.alts[s.altIndex];
      const note = a.reason === "nearby" ? `${placeLabel(a.to, s.lang)} पर उतरें` : a.reason === "further" ? `टिकट ${placeLabel(a.bookTo, s.lang)} तक` : a.reason === "earlier" ? `टिकट ${placeLabel(a.bookFrom, s.lang)} से` : a.reason === "otherdate" ? dateLabel(a.date, s.lang) : classLabel(a.cls);
      return (
        <div className="trains">
          <div className="was"><TrainCard o={s.chosen!} n={0} lang={s.lang} /></div>
          <div className="arrow-down">↓ दूसरा रास्ता · Another way</div>
          <TrainCard o={a} n={0} lang={s.lang} note={note} onPick={() => c.sendText("हाँ")} />
        </div>
      );
    }
    if (s.step === "tatkal_q") return <div className="big-msg">⏰<b>कल सुबह तत्काल</b><span>Tatkal opens tomorrow. We'll call you 5 minutes before.</span></div>;
    return (
      <div className="trains">
        <div className="route">{j.from} → {j.to} · {j.date}</div>
        {s.options.map((o, i) => <TrainCard key={o.train.number + o.to} o={o} n={i + 1} lang={s.lang} onPick={() => c.sendDigits(String(i + 1))} />)}
      </div>
    );
  }
  if (st === 3) {
    return (
      <div className="paxv">
        <div className="route">{j.train}</div>
        {s.step === "digilocker_wait" ? (
          <div className="sheet">
            <b>DigiLocker</b>
            <span>परिवार के नाम आधार से भरें? · Fill family names from DigiLocker?</span>
            <button className="okb" onClick={c.approveDigilocker}>हाँ, अनुमति दें · Allow</button>
          </div>
        ) : null}
        {s.passengers.map((p, i) => (
          <motion.div key={p.name + i} className="pax-row" initial={{ x: -10, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
            <span>{p.gender === "F" ? "👩" : "👨"} {p.name}</span><span>{p.age} साल {p.lower ? "· 🛏️ नीचे" : ""} {p.verified ? "· ✓" : ""}</span>
          </motion.div>
        ))}
        {Array.from({ length: Math.max(0, (s.slots.pax ?? 1) - s.passengers.length) }, (_, i) => <div key={i} className="pax-row empty">👤 ?</div>)}
      </div>
    );
  }
  if (st === 4) {
    return (
      <div className="payv">
        <div className="sum">
          <div className="sum-route">{j.from} → {j.to}</div>
          <div>{j.date} · {j.dep}</div>
          <div>{j.train}</div>
          <div>{s.passengers.length} यात्री · {s.passengers.map((p) => p.name.split(" ")[0]).join(", ")}</div>
          <div className="sum-total">₹{(s.chosen?.fare ?? 0) * Math.max(1, s.passengers.length)}</div>
        </div>
        {s.step === "pin" && <div className="id-hint">🔒 अपना 4 अंक का पिन कीपैड पर दबाइए · Press your PIN{["9835000001", "9835000002"].includes(s.phone) || !s.profile.passengers.some((p) => p.verified) ? " (demo 1234)" : ""}</div>}
        {s.step === "paying" && (
          <div className="sheet upi">
            <b>UPI {s.device === "feature" ? "123PAY" : ""}</b>
            <span>₹{(s.chosen?.fare ?? 0) * s.passengers.length} · Rail Saathi</span>
            <button className="okb" onClick={() => c.pay(true)}>भुगतान करें · Pay</button>
            <button className="nob" onClick={() => c.pay(false)}>फेल करें (टेस्ट)</button>
          </div>
        )}
      </div>
    );
  }
  const b = s.booking;
  if (!b) return null;
  const ok = b.passengers.some((p) => p.status === "CNF");
  return (
    <div className="ticketv">
      <motion.div className="ticket2" initial={{ y: 30, opacity: 0, rotate: -2 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 18 }}>
        <div className="tk-head"><span>🎫 टिकट · Ticket</span><span className={`stamp2 ${ok ? "" : "wl"}`}>{ok ? "CNF" : b.passengers[0]?.status}</span></div>
        <div className="tk-route">{placeLabel(b.from, s.lang)} → {placeLabel(b.to, s.lang)}</div>
        <div className="tk-meta">{dateLabel(b.date, s.lang)} · {spokenTime(b.depMin, s.lang)}</div>
        <div className="tk-meta">{b.trainNumber} {b.trainName}</div>
        <div className="tk-seats">{berthSummary(b)}</div>
        <div className="tk-pnr">PNR {b.pnr}</div>
      </motion.div>
      <div className="id-hint">✅ WhatsApp पर भेज दिया · Sent to WhatsApp</div>
    </div>
  );
}

function ScenarioMenu({ onPlay, running }: { onPlay: (s: (typeof SCENARIOS)[number]) => void; running: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="scen">
      <button className="ghost" disabled={running} onClick={() => setOpen(!open)}><Play size={12} /> {running ? "डेमो चल रहा है…" : "तैयार कॉल चलाइए · Play a ready-made call"}</button>
      {open && !running && (
        <div className="scen-list">
          {SCENARIOS.map((x) => <button key={x.id} onClick={() => { setOpen(false); onPlay(x); }}>{x.title}</button>)}
        </div>
      )}
    </div>
  );
}

export { ServiceLog, Transcript };

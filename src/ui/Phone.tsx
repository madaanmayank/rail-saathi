// The demo: product story and steps on the left (English, for judges),
// an iPhone 17 Pro on the right running the call (caller's language only).
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useConversation, type Conversation } from "./useConversation";
import { berthSummary, classLabel, dateLabel, journeyCard, localNames, placeLabel, seatColour, spokenTime, spokenTrain, type Session, type Step } from "@/dialog/engine";
import { hhmm, type Option } from "@/engine/rail";
import { LANGS, type Lang } from "@/lang/languages";
import { ui } from "@/lang/ui";
import { SCENARIOS, useScenario, type Act, type Scenario } from "./Scenario";
import { Board, Intro, Stepper, TwoWays, type Stage } from "./Walk";
import { BsWhatsapp } from "react-icons/bs";
import { IoCall } from "react-icons/io5";
import { setNoise } from "@/voice/speech";
import { ServiceLog, Transcript, WhatsApp } from "./Panels";
import Desk, { FeaturePanel } from "./Desk";
import { YOUR_PHONE, getProfile, resetNumber } from "@/store/profiles";
import { WhatsAppStage } from "./WaChat";
import { DEMO_DAY, fillDates, pinClock } from "@/data/calendar";
import { useSuggestions } from "./suggest";
import type { Via } from "./Walk";
import { Chat, Keypad, Mic, Phone as PhoneIcon, Play } from "./icons";

const STAGES = [
  { title: "IRCTC account", text: "Confirmed with one OTP, before payment, only on the first call." },
  { title: "Trip", text: "Where to, from where, when, how many, class and berth. One question at a time." },
  { title: "Train", text: "Up to three trains, marked sure, maybe or unlikely. Finds another station if full." },
  { title: "Passengers", text: "Saved family, or names said aloud and read back." },
  { title: "Payment", text: "Everything read back, a yes, then UPI or UPI 123PAY." },
  { title: "Ticket", text: "Ticket and a voice note on WhatsApp. Status, cancel and train location by voice, any time." },
];

export function stageOf(step: Step): number {
  if (step.startsWith("id_")) return 0;
  if (["options", "alt", "tatkal_q"].includes(step)) return 2;
  if (["pax_saved_q", "digilocker_q", "digilocker_wait", "pax_name", "pax_age", "pax_gender"].includes(step)) return 3;
  if (["readback", "pin", "paying"].includes(step)) return 4;
  if (["booked", "wa_cancel_q", "return_q"].includes(step)) return 5;
  return 1;
}

// Sample numbers from different regions: the first digits of a number pick the local language (a stand-in for the area code).
const REGIONS = [
  { id: "any", label: "Anywhere in India", note: "Hindi", phone: YOUR_PHONE },
  { id: "kol", label: "Kolkata", note: "Bengali", phone: "98300 55501" },
  { id: "che", label: "Chennai", note: "Tamil", phone: "98400 55502" },
  { id: "guj", label: "Gujarat", note: "Gujarati", phone: "98250 55503" },
  { id: "pun", label: "Punjab", note: "Punjabi", phone: "98140 55504" },
];

const NEED_LEN: Partial<Record<Step, number>> = { id_aadhaar: 12, id_otp: 6, id_pin1: 4, id_pin2: 4, pin: 4 };

export default function Experience({ drawer, liveLabel }: { drawer: (c: Conversation) => React.ReactNode; liveLabel: string }) {
  const c = useConversation("call", "feature");
  const sc = useScenario(c);
  const [stage, setStage] = useState<Stage>("intro");
  const [via, setVia] = useState<Via | null>(null); // phone call or WhatsApp: asked before the first try, switchable any time
  const [selId, setSelId] = useState("first");
  const [lang, setLang] = useState<"hi" | "en">("hi");
  const [region, setRegion] = useState("any"); // which kind of number the visitor "calls from": its prefix picks the local language
  const sel = SCENARIOS.find((x) => x.id === selId) ?? SCENARIOS[0];
  useEffect(() => { setNoise(c.noisy); return () => setNoise(false); }, [c.noisy]);

  // The visitor's own record lives in this browser: what they book here is what the next cases look up, cancel or rebook.
  const yourPhone = REGIONS.find((r) => r.id === region)?.phone ?? YOUR_PHONE;
  const mine = getProfile(yourPhone);
  const hasTicket = !!mine?.bookings.length;
  const first = mine?.bookings[0]?.passengers.find((p) => !p.cancelled)?.name.split(" ")[0] ?? "Rohit";
  const phoneOf = (x: Scenario) => (x.id === "first" || (x.personal && hasTicket) ? yourPhone : x.phone);
  // A scripted demo never touches the visitor's own record: it plays on its own sample caller.
  const demoPhoneOf = (x: Scenario) => (x.id === "first" ? "98765 00001" : x.phone);
  const named = (acts?: Act[], en = false) => acts?.map((a) => ("say" in a ? { ...a, say: fillDates(a.say.replace("{name}", first), en ? "en" : "hi") } : a));
  const demoActs = (acts: Act[] | undefined, en: boolean) => acts?.map((a) => ("say" in a ? { ...a, say: fillDates(a.say.replace("{name}", "Rohit"), en ? "en" : "hi") } : a));
  const playable = (x: Scenario): Scenario => ({ ...x, phone: demoPhoneOf(x), acts: demoActs(x.acts, false)!, actsEn: demoActs(x.actsEn, true) });
  const prepare = (x: Scenario) => { if (x.id === "first" && stage !== "try") resetNumber(yourPhone); else if (phoneOf(x) !== yourPhone) resetNumber(x.phone); };
  // "Anywhere" starts in the chosen language (Hindi by default); a regional number starts in that region's own language.
  const lang2 = sel.id === "first" ? (region === "any" ? lang : undefined) : sel.actsEn ? lang : undefined;

  const go = (to: Stage) => {
    if (to === stage) return;
    sc.stop(); c.reset();
    if (to === "more") setSelId("status"); else if (to === "try") setSelId("first");
    setStage(to);
    window.scrollTo({ top: 0 }); // a new section always opens at its top
  };
  // On a phone the call screen sits below the text: bring it into view when a call or a demo starts.
  const showPhone = () => {
    if (!window.matchMedia("(max-width: 640px)").matches) return;
    requestAnimationFrame(() => document.querySelector(".device-col")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const choose = (id: string) => { if (sc.running) return; if (c.session) c.reset(); setSelId(id); };
  const callMe = () => { sc.stop(); prepare(sel); void c.begin(phoneOf(sel), { lang: lang2, callback: sel.callback, opening: sel.opening, sample: sel.id === "first" }); showPhone(); };
  const watch = () => { sc.stop(); c.reset(); pinClock(DEMO_DAY); void sc.play(playable(sel), lang); showPhone(); };
  const startFresh = () => { sc.stop(); c.reset(); resetNumber(yourPhone); setSelId("first"); setStage("try"); };
  const pickRegion = (id: string) => { if (busy) return; c.reset(); setRegion(id); };
  const busy = !!sc.running || (!!c.session && c.active);

  // What the caller could say right now, under every answer: a tap says it.
  const claudeSugg = useSuggestions(c, !sc.running && !c.session?.demo);
  const sugg = c.session && c.active && !sc.running && !c.busy ? claudeSugg : [];
  const cue = sugg.length ? (
    <div className="suggest" aria-label="You could say">
      <span>Prototype help · ideas for what to say, tap to say it</span>
      {sugg.map((x) => <button key={x.text} onClick={() => void (x.digits ? c.sendDigits(x.text) : c.sendText(x.text))}>{x.digits ? `${x.text} (the SMS code)` : x.text}</button>)}
    </div>
  ) : null;
  // The prototype's behind-the-scenes panel appears only once the call is under way and the assistant has said something.
  const showDesk = !!c.session && c.lines.some((l) => l.who === "bot");
  // On a phone the reviewer panel opens under the call screen and the text above it goes away: keep the call screen in view.
  // (after the text's exit animation, so the jump is measured from the final layout)
  useEffect(() => { if (!showDesk) return; const t = window.setTimeout(showPhone, 450); return () => window.clearTimeout(t); }, [showDesk]);
  const pickVia = (v: Via) => { sc.stop(); c.reset(); setVia(v); window.scrollTo({ top: 0 }); };
  const booked = !!c.session?.crm.some((n) => n.kind === "booking");

  const caseDetail = (x: Scenario) => (
    <>
      <p>{x.blurb}</p>
      <div className="case-actions">
        {sc.running ? <button className="btn-primary" onClick={() => { sc.stop(); c.end(); }}>Stop demo</button> : (
          <>
            <button className="btn-primary" onClick={callMe} disabled={busy}><PhoneIcon size={14} /> {x.callback ? "Receive call" : "Start call"}</button>
            <button className="btn-ghost" onClick={watch} disabled={busy}><Play size={12} /> Watch demo</button>
          </>
        )}
      </div>
    </>
  );
  const langToggle = (label: string) => (
    <div className="seg-wrap"><span>{label}</span>
      <div className="seg" role="group" aria-label="Language">
        {(["hi", "en"] as const).map((l) => <button key={l} className={lang === l ? "on" : ""} disabled={busy} onClick={() => setLang(l)}>{l === "hi" ? "Hindi" : "English"}</button>)}
      </div>
    </div>
  );
  const phone = <IPhone><CallApp c={c} scenario={sel} onStart={callMe} hint={stage === "try"} /></IPhone>;

  return (
    <main className="exp2">
      <Stepper stage={stage} onGo={go} />

      {stage === "intro" && <Intro onNext={(v?: Via) => { if (v) setVia(v); go("try"); }} />}

      {stage === "try" && via && (
        <div className="via-bar">
          <div className="via-seg" role="tablist" aria-label="How to try it">
            <button role="tab" aria-selected={via === "wa"} className={via === "wa" ? "on" : ""} onClick={() => pickVia("wa")}><BsWhatsapp size={16} /> WhatsApp <em className="seg-pref">Preferred</em></button>
            <button role="tab" aria-selected={via === "call"} className={via === "call" ? "on" : ""} onClick={() => pickVia("call")}><IoCall size={17} /> Phone call</button>
          </div>
        </div>
      )}

      {stage === "try" && !via && (
        <motion.div className="via-pick" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <h2>How do you want to try it?</h2>
          <p>Pick one. You can switch any time.</p>
          <TwoWays onPick={pickVia} />
        </motion.div>
      )}

      {stage === "try" && via === "call" && (
        <motion.div className="try" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          {sc.running && (
            <div className="demo-bar"><span><i /> Demo playing<em className="demo-more">: the app and the caller, two voices</em></span><button className="btn-primary" onClick={() => { sc.stop(); c.end(); }}>Stop demo</button></div>
          )}
          <div className="try-grid">
            <section className="device-col">
              {phone}
              {cue}
            </section>
            <AnimatePresence mode="wait">
              {showDesk ? (
                <motion.section key="desk" className="desk-col" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
                  <Desk c={c} />
                </motion.section>
              ) : (
                <motion.section key="pre" className="precall" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
                  <Board hi="कॉल करें" en="CALL" pf={1} />
                  <h2>Call Rail Saathi</h2>
                  <p className="pc-lede">Talk the way you would to a person. Book a ticket, check or cancel one, or track a train, in your own language.</p>
                  <div className="pc-actions">
                    <button className="btn-ghost big" onClick={callMe} disabled={busy}><IoCall size={18} /> Start call</button>
                    <button className="btn-primary big" onClick={watch} disabled={busy}><Play size={14} /> Watch a demo</button>
                  </div>
                  <div className="pc-opts">
                    {region === "any" && langToggle("Language")}
                    <label className="pc-select"><span>Calling from</span>
                      <select value={region} disabled={busy} onChange={(e) => pickRegion(e.target.value)}>
                        {REGIONS.map((r) => <option key={r.id} value={r.id}>{r.label} · starts in {r.note}</option>)}
                      </select>
                    </label>
                  </div>
                  {hasTicket && <p className="pc-note">You already have a ticket on this browser. <button onClick={startFresh}>Start fresh</button></p>}
                  <button className="pc-more" onClick={() => go("more")}>
                    <span><b>Looking for cancel, refund, alerts and more?</b><em>Open all use cases</em></span><span aria-hidden>→</span>
                  </button>
                </motion.section>
              )}
            </AnimatePresence>
          </div>
          {booked && (
            <motion.div className="done-bar" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
              <div><b>Ticket booked.</b><span>A record was saved in this browser, so it knows you next time.</span></div>
              <div className="head-actions">
                <button className="btn-ghost" onClick={() => pickVia("wa")}>Try it on WhatsApp</button>
                <button className="btn-primary" onClick={() => go("more")}>Open all use cases</button>
              </div>
            </motion.div>
          )}
        </motion.div>
      )}

      {stage === "try" && via === "wa" && (
        <motion.div className="try" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <header className="stage-head">
            <div><h2>Try it on WhatsApp</h2><p>Send a voice note or tap a reply. Rail Saathi writes first.</p></div>
            {langToggle("Language")}
          </header>
          <WhatsAppStage key={lang} lang={lang} />
        </motion.div>
      )}

      {stage === "more" && (
        <motion.div className="try" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <header className="stage-head">
            <div><Board hi="सभी स्थितियाँ" en="EVERY SITUATION" pf={3} /><h2>Use cases</h2><p>Pick a situation, then watch it play out or start the call and try it yourself.</p></div>
            {langToggle("Language")}
          </header>
          <div className={`exp-layout ${showDesk ? "" : "solo"}`}>
            <aside className="cases" aria-label="Cases">
              {(["Your ticket", "We call you", "Tricky situations"] as const).map((g) => (
                <div key={g} className="case-group">
                  <h3>{g}</h3>
                  <div className="case-row">
                    {SCENARIOS.filter((x) => x.group === g).map((x) => {
                      const on = x.id === selId;
                      return (
                        <div key={x.id} className={`case ${on ? "on" : ""}`}>
                          <button className="case-main" onClick={() => choose(x.id)} disabled={!!sc.running && !on}>
                            <span className="case-t"><b>{x.title}</b></span>
                          </button>
                          {on && <div className="case-open">{caseDetail(x)}</div>}
                        </div>
                      );
                    })}
                  </div>
                  {/* phones: the cases scroll sideways, and the chosen one opens under its row */}
                  {sel.group === g && <div className="case-detail-m"><b>{sel.title}</b>{caseDetail(sel)}</div>}
                </div>
              ))}
            </aside>
            <section className="device-col">
              {phone}
              {cue}
            </section>
            <AnimatePresence>
              {showDesk && (
                <motion.section className="desk-col" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
                  <Desk c={c} /><FeaturePanel c={c} />
                </motion.section>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      )}
      {drawer(c)}
    </main>
  );
}

// ---------------- iPhone 17 Pro ----------------
function IPhone({ children }: { children: React.ReactNode }) {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setTime(new Date()), 30000); return () => clearInterval(id); }, []);
  return (
    <div className="iphone" aria-label="iPhone 17 Pro">
      <span className="hw action" /><span className="hw volup" /><span className="hw voldn" /><span className="hw power" /><span className="hw camctl" />
      <div className="iphone-glass">
        <div className="statusbar">
          <span className="clock">{time.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" })}</span>
          <span className="island" />
          <span className="sys">
            <svg width="17" height="11" viewBox="0 0 17 11" aria-hidden><rect x="0" y="7" width="3" height="4" rx="1" /><rect x="4.5" y="5" width="3" height="6" rx="1" /><rect x="9" y="2.5" width="3" height="8.5" rx="1" /><rect x="13.5" y="0" width="3" height="11" rx="1" /></svg>
            <svg width="15" height="11" viewBox="0 0 15 11" aria-hidden><path d="M7.5 2.2c2.2 0 4.2.8 5.7 2.2l1.1-1.2A9.8 9.8 0 0 0 7.5.5 9.8 9.8 0 0 0 .7 3.2l1.1 1.2a8.2 8.2 0 0 1 5.7-2.2zm0 3.3c1.3 0 2.5.5 3.4 1.3l1.1-1.2a6.5 6.5 0 0 0-9 0L4.1 6.8c.9-.8 2.1-1.3 3.4-1.3zm0 3.3c.5 0 1 .2 1.3.5L7.5 11 6.2 9.3c.3-.3.8-.5 1.3-.5z" /></svg>
            <span className="battery"><i /></span>
          </span>
        </div>
        <div className="iphone-screen">{children}</div>
        <span className="home-ind" />
      </div>
    </div>
  );
}

// ---------------- the call app ----------------
function CallApp({ c, scenario, onStart, hint }: { c: Conversation; scenario: Scenario; onStart: () => void; hint?: boolean }) {
  const s = c.session;
  const lang: Lang = s?.lang ?? "hi";
  const T = ui(lang);
  const phone = scenario.phone;
  const [keys, setKeys] = useState(false);
  const [typing, setTyping] = useState(false);
  const [wa, setWa] = useState(false);
  const [buf, setBuf] = useState("");
  const [seconds, setSeconds] = useState(0);
  const inCall = !!s && c.active;

  useEffect(() => { if (!inCall) return; const id = setInterval(() => setSeconds((x) => x + 1), 1000); return () => clearInterval(id); }, [inCall]);
  useEffect(() => { setBuf(""); setKeys(!!(s && NEED_LEN[s.step])); }, [s?.step]);
  useEffect(() => { if (c.micError) setTyping(true); }, [c.micError]);
  useEffect(() => { if (s?.step === "booked" && !c.speaking && s.wa.some((m) => m.from === "user")) setWa(true); }, [s?.wa.length, c.speaking]);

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
  const state = c.callerTalking ? "Caller speaking (demo voice)" : c.listening ? T.listening : c.busy ? T.thinking : c.speaking ? T.speaking : "";

  if (!s) return <Idle scenario={scenario} onCall={onStart} hint={hint} />;
  if (wa) return (
    <div className="wa-wrap">
      <WhatsApp c={c} compact />
      <button className="wa-back" onClick={() => setWa(false)}>‹ {T.backToCall}</button>
    </div>
  );

  return (
    <div className="callapp">
      {s.sms && s.step === "id_otp" && (
        <motion.div className="sms" initial={{ y: -80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 26 }}>
          <div className="sms-h"><span className="sms-icon">✉</span><b>{T.sms}</b><span>now</span></div>
          <span>{s.sms.text}</span>
        </motion.div>
      )}
      <header className="call-head">
        <div className="avatar">🚆</div>
        <div className="call-id">
          <b>{T.appName}</b>
          <span>{inCall ? `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}` : T.callEnded}{c.noisy ? ` · ${T.noise}` : ""}</span>
        </div>
        <span className="lang-chip">{LANGS[lang].native}</span>
      </header>

      <div className="call-hero">
        <div className={`orb ${c.speaking ? "speaking" : c.listening ? "listening" : ""}`}><span>🚆</span></div>
        <div className="wave2" aria-hidden>{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.05}s` }} className={c.talking || c.callerTalking ? "on" : ""} />)}</div>
      </div>
      <div className="call-caption">
        {lastUser && <p className="you">{T.youSaid}: “{lastUser.text}”</p>}
        <motion.p key={lastBot?.id ?? 0} className="bot" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
          {c.interim ? <span className="interim">{c.interim}</span> : lastBot?.text}
        </motion.p>
        {s.step === "id_otp" || s.step.startsWith("id_pin") || s.step === "pin" ? <div className="pin-dots inline">{Array.from({ length: NEED_LEN[s.step] ?? 4 }, (_, i) => <i key={i} className={i < buf.length ? "on" : ""} />)}</div> : null}
      </div>

      {keys && inCall && (
        <div className="keysheet">
          {NEED_LEN[s.step] && <div className="pin-dots">{Array.from({ length: NEED_LEN[s.step]! }, (_, i) => <i key={i} className={i < buf.length ? "on" : ""} />)}</div>}
          <div className="ios-keys">
            {[["1", ""], ["2", "ABC"], ["3", "DEF"], ["4", "GHI"], ["5", "JKL"], ["6", "MNO"], ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"], ["", ""], ["0", "+"], ["⌫", ""]].map(([k, l], i) =>
              k ? <button key={i} onClick={() => (k === "⌫" ? setBuf(buf.slice(0, -1)) : press(k))}><b>{k}</b>{l && <small>{l}</small>}</button> : <span key={i} />,
            )}
          </div>
        </div>
      )}
      {c.micError && inCall && !keys && <div className="mic-off">{T.micOff}</div>}

      <footer className="call-controls">
        {inCall ? (
          <>
            <div className="state-line">{state || T.talk}</div>
            <div className="call-bar">
              <CtrlBtn label={c.micMuted ? "Unmute" : "Mute"} active={c.micMuted} onClick={() => { const m = !c.micMuted; c.setMicMuted(m); if (!m && !c.speaking && !c.busy) c.startListening(); }}><Mic size={22} /></CtrlBtn>
              <CtrlBtn label={T.keypad} active={keys} onClick={() => setKeys(!keys)}><Keypad size={22} /></CtrlBtn>
              <button className="ctrl end-ctrl" onClick={() => c.end()} aria-label={T.hangup}>
                <span className="ctrl-circle"><PhoneIcon size={22} /></span>
                <span className="ctrl-label">{T.hangup}</span>
              </button>
            </div>
          </>
        ) : (
          <div className="ctrl-row">
            <CtrlBtn label={T.callAgain} onClick={() => call(s.phone)} green><PhoneIcon size={22} /></CtrlBtn>
            {s.wa.length > 0 && <CtrlBtn label={T.whatsapp} onClick={() => setWa(true)}><Chat size={22} /></CtrlBtn>}
          </div>
        )}
      </footer>
    </div>
  );
}

function CtrlBtn({ label, onClick, children, active, green }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean; green?: boolean }) {
  return (
    <button className={`ctrl ${active ? "active" : ""} ${green ? "green" : ""}`} onClick={onClick}>
      <span className="ctrl-circle">{children}</span>
      <span className="ctrl-label">{label}</span>
    </button>
  );
}

// The phone shows only the call. Which case it is lives on the page, not in here.
function Idle({ scenario, onCall, hint }: { scenario: Scenario; onCall: () => void; hint?: boolean }) {
  return (
    <div className="idle2">
      <div className="idle-hero">
        <div className="app-icon">🚆</div>
        <h2>Rail Saathi</h2>
      </div>
      <div className="idle-case">
        <span>{scenario.id === "first" ? "You" : "Case"}</span>
        <b>{scenario.id === "first" ? "Talk to Rail Saathi" : scenario.title}</b>
        <small>{scenario.callback ? "Rail Saathi calls them" : scenario.id === "first" ? "Book, check, cancel or track" : scenario.lang}</small>
      </div>
      <button className={`big-call ${hint ? "pulse" : ""}`} onClick={onCall}><PhoneIcon size={22} /> {scenario.callback ? "Receive call" : "Start call"}</button>
    </div>
  );
}

function TypeLine({ placeholder, send, onSend, onClose }: { placeholder: string; send: string; onSend: (t: string) => void; onClose: () => void }) {
  const [v, setV] = useState("");
  return (
    <form className="typeline2" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onSend(v); setV(""); } }}>
      <input autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
      <button type="submit">{send}</button>
      <button type="button" className="x" onClick={onClose} aria-label="Close">✕</button>
    </form>
  );
}

// ---------------- what the screen shows at each step ----------------
function TrainCard({ o, n, onPick, lang, note }: { o: Option; n: number; onPick?: () => void; lang: Lang; note?: string }) {
  const T = ui(lang);
  const col = seatColour(o);
  const word = col === "green" ? T.seatSure : col === "yellow" ? T.seatMaybe : T.seatHard;
  return (
    <motion.button className={`train ${col}`} onClick={onPick} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.06 }}>
      {n > 0 && <span className="n">{n}</span>}
      <span className="tm">
        <b>{hhmm(o.depMin)}</b>
        <span>{spokenTrain(o, lang)}</span>
        {note && <em>{note}</em>}
      </span>
      <span className="tr">
        <span className={`seat ${col}`}><i />{word}</span>
        <b>₹{o.fare}</b>
      </span>
    </motion.button>
  );
}

function StageVisual({ c, s, buf }: { c: Conversation; s: Session; buf: string }) {
  const T = ui(s.lang);
  const st = stageOf(s.step);
  const j = journeyCard(s);
  if (s.step === "handoff") return <div className="center-msg"><span>🧑‍💼</span><b>{T.connecting}</b></div>;
  if (st === 0) {
    const need = NEED_LEN[s.step] ?? 12;
    const label = s.step === "id_aadhaar" ? T.aadhaar : s.step === "id_otp" ? T.otp : s.step === "id_pin1" ? T.newPin : T.pinAgain;
    return (
      <div className="card id2">
        <div className="card-h">{label}</div>
        <div className={`digits n${need}`}>{Array.from({ length: need }, (_, i) => <span key={i} className={i < buf.length ? "on" : ""}>{i < buf.length ? (s.step.startsWith("id_pin") ? "•" : buf[i]) : ""}</span>)}</div>
        <div className="card-f">{T.useKeypad}</div>
      </div>
    );
  }
  if (st === 1) {
    const ask = s.step === "pref" ? "pref" : !s.slots.to ? "to" : !s.slots.from ? "from" : !s.slots.date ? "date" : "pax";
    const timeWord = j.time === "any" ? T.any : j.time ? (T as Record<string, any>)[j.time] : "";
    const tiles = [
      { k: "to", label: T.to, v: j.to }, { k: "from", label: T.from, v: j.from },
      { k: "date", label: T.when, v: j.date }, { k: "pax", label: T.people, v: j.pax ? String(j.pax) : "" },
      { k: "pref", label: T.time, v: timeWord },
    ];
    const choices = s.step === "region_pick" ? s.regionChoices : s.step === "confirm_place" ? s.placeCandidates : undefined;
    return (
      <div className="trip">
        {choices && <div className="choices2">{choices.map((cid, i) => <button key={cid + i} onClick={() => c.sendDigits(String(i + 1))}><span className="n">{i + 1}</span>{placeLabel(cid, s.lang)}</button>)}</div>}
        <div className="trip-grid">
          {tiles.map((t) => (
            <div key={t.k} className={`slot ${t.v ? "filled" : ""} ${ask === t.k && !t.v ? "asking" : ""} ${t.k === "pref" ? "wide" : ""}`}>
              <span>{t.label}</span>
              {t.v ? <motion.b key={t.v} initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>{t.v}</motion.b> : <i>?</i>}
            </div>
          ))}
        </div>
        {j.lower && <div className="note-chip">{T.lower}</div>}
      </div>
    );
  }
  if (st === 2) {
    if (s.step === "alt" && s.alts[s.altIndex]) {
      const a = s.alts[s.altIndex];
      const note = a.reason === "nearby" ? `${placeLabel(a.to, s.lang)} ${T.getOff}` : a.reason === "further" ? `${placeLabel(a.bookTo, s.lang)} ${T.ticketTill}` : a.reason === "earlier" ? `${placeLabel(a.bookFrom, s.lang)} ${T.ticketFrom}` : a.reason === "otherdate" ? dateLabel(a.date, s.lang) : classLabel(a.cls);
      return (
        <div className="trains2">
          <div className="faded"><TrainCard o={s.chosen!} n={0} lang={s.lang} /></div>
          <div className="alt-arrow">↓ {T.another}</div>
          <TrainCard o={a} n={0} lang={s.lang} note={note} onPick={() => c.sendText(s.lang === "en" ? "yes" : "हाँ")} />
        </div>
      );
    }
    if (s.step === "tatkal_q") return <div className="center-msg"><span>⏰</span><b>{T.tatkalTitle}</b><small>{T.tatkalSub}</small></div>;
    return (
      <div className="trains2">
        <div className="route-line">{j.from} → {j.to} · {j.date}</div>
        {s.options.map((o, i) => <TrainCard key={o.train.number + o.to} o={o} n={i + 1} lang={s.lang} onPick={() => c.sendDigits(String(i + 1))} />)}
      </div>
    );
  }
  if (st === 3) {
    return (
      <div className="pax2">
        <div className="route-line">{s.chosen ? spokenTrain(s.chosen, s.lang) : ""}</div>
        {s.step === "digilocker_wait" && (
          <div className="sheet2">
            <b>{T.digilocker}</b>
            <span>{T.allowNames}</span>
            <button onClick={c.approveDigilocker}>{T.allow}</button>
          </div>
        )}
        {s.passengers.map((p, i) => (
          <motion.div key={p.name + i} className="person" initial={{ x: -8, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
            <span className="pa">{localNames(p.name, s.lang).charAt(0)}</span>
            <span className="pn"><b>{localNames(p.name, s.lang)}</b><small>{p.age} {T.years}{p.lower ? ` · ${T.lower}` : ""}</small></span>
            {p.verified && <span className="ok">✓</span>}
          </motion.div>
        ))}
        {Array.from({ length: Math.max(0, (s.slots.pax ?? 1) - s.passengers.length) }, (_, i) => <div key={i} className="person empty"><span className="pa">?</span></div>)}
      </div>
    );
  }
  if (st === 4) {
    const total = (s.chosen?.fare ?? 0) * Math.max(1, s.passengers.length);
    return (
      <div className="pay2">
        <div className="card">
          <div className="big-route">{j.from} → {j.to}</div>
          <div className="muted">{j.date} · {s.chosen ? spokenTime(s.chosen.depMin, s.lang) : ""}</div>
          <div className="muted">{s.chosen ? spokenTrain(s.chosen, s.lang) : ""}</div>
          <div className="row-b"><span>{T.passengers}</span><b>{localNames(s.passengers.map((p) => p.name.split(" ")[0]).join(", "), s.lang)}</b></div>
          <div className="row-b total"><span>{T.total}</span><b>₹{total}</b></div>
        </div>
        {s.step === "pin" && <div className="hint">🔒 {T.pinHint}{["9835000001", "9835000002"].includes(s.phone) || !s.profile.passengers.some((p) => p.verified) ? ` · ${T.demoPin} 1234` : ""}</div>}
        {s.step === "paying" && (
          <motion.div className="sheet2 upi2" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
            <b>UPI{s.device === "feature" ? " 123PAY" : ""}</b>
            <span className="amt">₹{total}</span>
            <span>{T.payWith}</span>
            <button onClick={() => c.pay(true)}>{T.pay}</button>
            <button className="link" onClick={() => c.pay(false)}>{T.failTest}</button>
          </motion.div>
        )}
      </div>
    );
  }
  const b = s.booking;
  if (!b) return null;
  const ok = b.passengers.some((p) => p.status === "CNF");
  return (
    <div className="tix">
      <motion.div className="ticket3" initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 20 }}>
        <div className="t3-top">
          <span>{T.ticket}</span>
          <span className={`stamp3 ${ok ? "" : "wl"}`}>{ok ? "CNF" : b.passengers[0]?.status}</span>
        </div>
        <div className="t3-route">{placeLabel(b.from, s.lang)} → {placeLabel(b.to, s.lang)}</div>
        <div className="muted">{dateLabel(b.date, s.lang)} · {spokenTime(b.depMin, s.lang)}</div>
        <div className="muted">{b.trainNumber}</div>
        <div className="t3-perf" />
        <div className="t3-seats">{berthSummary(b)}</div>
        <div className="t3-pnr">PNR {b.pnr}</div>
      </motion.div>
      <div className="hint ok">✓ {T.sentWa}</div>
    </div>
  );
}

export { ServiceLog, Transcript };

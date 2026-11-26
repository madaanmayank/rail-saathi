import { useEffect, useState } from "react";
import PhoneDemo, { ServiceLog, Transcript } from "@/ui/Phone";
import { checkHealth, getMode, setMode, type Health, type Mode } from "@/services/mode";
import { isDemoClock, today } from "@/data/calendar";
import { resetDemo } from "@/store/profiles";
import { DATA_SOURCE } from "@/engine/rail";
import { Reset, Train } from "@/ui/icons";
import type { Conversation } from "@/ui/useConversation";

export default function App() {
  const [mode, setModeState] = useState<Mode>(getMode());
  const [health, setHealth] = useState<Health | null>(null);
  const [key, setKey] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => { checkHealth().then(setHealth); }, [mode]);
  const changeMode = (m: Mode) => { setMode(m); setModeState(m); setKey((k) => k + 1); };

  const drawer = (c: Conversation) => (
    <aside className={`drawer ${open ? "open" : ""}`} aria-hidden={!open}>
      <div className="drawer-head">
        <b>How it works</b>
        <button className="ghost" onClick={() => setOpen(false)}>Close</button>
      </div>
      <p className="lead">
        A caller rings Rail Saathi from any phone and books a train ticket by talking, the way they would talk to a ticket agent.
        Six steps: identity (Aadhaar OTP, once), trip, train, passengers, payment, ticket on WhatsApp.
      </p>
      <h4>Services</h4>
      <div className="seg">{(["auto", "live", "mock"] as Mode[]).map((m) => <button key={m} className={mode === m ? "on" : ""} onClick={() => changeMode(m)}>{m === "auto" ? "Auto" : m === "live" ? "Live" : "Mock"}</button>)}</div>
      <p className="note">
        {mode === "mock" ? "Everything runs on local mock data." : health?.checked
          ? `Voice: ${health.stt ? "Sarvam (live)" : "browser"} · Understanding: ${health.llm ? `${health.llmName} (live)` : "rules (no key)"}. Anything live falls back to mock if it fails.`
          : "Checking…"}
      </p>
      <h4>Try</h4>
      <div className="row">
        <label className="pill"><input type="checkbox" checked={c.noisy} onChange={(e) => c.setNoisy(e.target.checked)} /> Station noise</label>
        <label className="pill"><input type="checkbox" checked={c.handsFree} onChange={(e) => c.setHandsFree(e.target.checked)} /> Mic opens after each reply</label>
        <label className="pill"><input type="checkbox" checked={!c.muted} onChange={(e) => c.setMuted(!e.target.checked)} /> Voice on</label>
        <button className="ghost" onClick={() => { resetDemo(); setKey((k) => k + 1); }}><Reset size={13} /> Reset callers</button>
      </div>
      <h4>Conversation</h4>
      <Transcript lines={c.lines} interim={c.interim} />
      <h4>Behind the scenes</h4>
      <ServiceLog events={c.events} />
      <p className="note">Timetable: {DATA_SOURCE}. Seats, fares, IRCTC booking, Aadhaar OTP (UIDAI), DigiLocker and UPI are simulated. Not affiliated with IRCTC or Indian Railways.</p>
    </aside>
  );

  return (
    <>
      <header className="topbar">
        <span className="brand"><span className="brand-mark"><Train size={18} /></span>Rail Saathi</span>
        <span className="spacer" />
        {isDemoClock() && <span className="pill" title="Add ?today=real to use today's date">Demo date {today().toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>}
        <button className="ghost" onClick={() => setOpen(!open)}>How it works</button>
      </header>
      <PhoneDemo key={key} drawer={drawer} />
    </>
  );
}

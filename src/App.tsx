import { useEffect, useState } from "react";
import Experience, { ServiceLog, Transcript } from "@/ui/Phone";
import { checkHealth, getMode, onHealth, setMode, type Health, type Mode } from "@/services/mode";
import { isDemoClock, today } from "@/data/calendar";
import { resetDemo } from "@/store/profiles";
import { DATA_SOURCE } from "@/engine/rail";
import { LinkButtons } from "@/ui/Links";
import type { Conversation } from "@/ui/useConversation";

export default function App() {
  const [mode, setModeState] = useState<Mode>(getMode());
  const [health, setHealth] = useState<Health | null>(null);
  const [key, setKey] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => { checkHealth().then(setHealth); }, [mode]);
  useEffect(() => onHealth((h) => setHealth({ ...h })), []);
  const changeMode = (m: Mode) => { setMode(m); setModeState(m); setKey((k) => k + 1); };
  const live = mode !== "mock" && health?.checked && (health.stt || health.llm);
  const liveLabel = mode === "mock" ? "Offline demo · mock services" : live
    ? `Live · ${health!.stt ? "Sarvam voice" : `browser voice${health!.voiceIssue && health!.voiceIssue !== "no key" ? ` (Sarvam: ${health!.voiceIssue})` : ""}`} · ${health!.llm ? health!.llmName : "rules"}`
    : "Offline demo · no keys";

  const drawer = (c: Conversation) => (
    <>
      <div className={`scrim ${open ? "open" : ""}`} onClick={() => setOpen(false)} />
      <aside className={`drawer ${open ? "open" : ""}`} aria-hidden={!open}>
        <div className="drawer-head">
          <b>Under the hood</b>
          <button className="text-btn" onClick={() => setOpen(false)}>Done</button>
        </div>
        <section>
          <h4>Services</h4>
          <div className="seg">{(["auto", "live", "mock"] as Mode[]).map((m) => <button key={m} className={mode === m ? "on" : ""} onClick={() => changeMode(m)}>{m === "auto" ? "Auto" : m === "live" ? "Live" : "Mock"}</button>)}</div>
          <p className="note">{liveLabel}. Anything live falls back to mock automatically if it fails or is slow.</p>
        </section>
        <section>
          <h4>Try</h4>
          <div className="toggles">
            <label><input type="checkbox" checked={c.noisy} onChange={(e) => c.setNoisy(e.target.checked)} /> Railway station noise</label>
            <label><input type="checkbox" checked={c.handsFree} onChange={(e) => c.setHandsFree(e.target.checked)} /> Mic opens after each reply</label>
            <label><input type="checkbox" checked={!c.muted} onChange={(e) => c.setMuted(!e.target.checked)} /> Voice on</label>
          </div>
          <button className="text-btn" onClick={() => { resetDemo(); setKey((k) => k + 1); }}>Reset demo callers</button>
        </section>
        <section>
          <h4>Transcript</h4>
          <Transcript lines={c.lines} interim={c.interim} />
        </section>
        <section>
          <h4>Behind the scenes</h4>
          <ServiceLog events={c.events} />
        </section>
        <p className="note">Timetable: {DATA_SOURCE}. Seats, fares, IRCTC booking, the IRCTC account OTP and UPI are simulated. Not affiliated with IRCTC or Indian Railways.</p>
      </aside>
    </>
  );

  return (
    <>
      <header className="nav">
        <span className="wordmark"><span className="mark">🚆</span>Rail Saathi</span>
        <div id="nav-center" className="nav-center" />
        <div className="nav-right">
          {isDemoClock() && <span className="nav-meta">Demo date · {today().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</span>}
          <LinkButtons />
        </div>
      </header>
      <Experience key={key} drawer={drawer} liveLabel={liveLabel} />
    </>
  );
}

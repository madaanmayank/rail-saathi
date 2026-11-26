import { useEffect, useState } from "react";
import { AppView, CallView } from "@/ui/Views";
import { checkHealth, getMode, setMode, type Health, type Mode } from "@/services/mode";
import { isDemoClock, today } from "@/data/calendar";
import { resetDemo } from "@/store/profiles";
import { DATA_SOURCE } from "@/engine/rail";
import { Chat, Phone, Play, Reset, Train } from "@/ui/icons";

type Route = "home" | "call" | "app";
const GREETINGS = ["नमस्ते", "প্রণাম", "নমস্কার", "नमस्कार", "வணக்கம்", "నమస్కారం", "ನಮಸ್ಕಾರ", "નમસ્તે", "ਸਤ ਸ੍ਰੀ ਅਕਾਲ", "Namaste"];

function readRoute(): Route {
  const h = window.location.hash.replace("#", "");
  return h === "call" || h === "app" ? h : "home";
}

export default function App() {
  const [route, setRoute] = useState<Route>(readRoute());
  const [mode, setModeState] = useState<Mode>(getMode());
  const [health, setHealth] = useState<Health | null>(null);
  const [key, setKey] = useState(0);

  useEffect(() => { const f = () => setRoute(readRoute()); window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  useEffect(() => { checkHealth().then(setHealth); }, [mode]);

  const go = (r: Route) => { window.location.hash = r === "home" ? "" : r; setRoute(r); };
  const changeMode = (m: Mode) => { setMode(m); setModeState(m); setKey((k) => k + 1); };
  const liveCount = health ? Number(health.llm) + Number(health.stt) : 0;

  return (
    <>
      <header className="topbar">
        <button className="brand" onClick={() => go("home")}><span className="brand-mark"><Train size={18} /></span>Rail Saathi</button>
        {route !== "home" && (
          <div className="seg" role="tablist" aria-label="View">
            <button className={route === "call" ? "on" : ""} onClick={() => go("call")}>Basic phone call</button>
            <button className={route === "app" ? "on" : ""} onClick={() => go("app")}>Smartphone app</button>
          </div>
        )}
        <span className="spacer" />
        {isDemoClock() && <span className="pill" title="Add ?today=real to the URL to use today's date">Demo date {today().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>}
        <span className={`pill ${mode === "mock" || !liveCount ? "mock" : "live"}`} title="Live services in use">
          {mode === "mock" ? "All mock" : health?.checked ? `Speech ${health.stt ? "Sarvam" : "browser"} · Understanding ${health.llm ? "Claude" : "rules"}` : "Checking…"}
        </span>
        <div className="seg" aria-label="Service mode">
          {(["auto", "live", "mock"] as Mode[]).map((m) => <button key={m} className={mode === m ? "on" : ""} onClick={() => changeMode(m)}>{m === "auto" ? "Auto" : m === "live" ? "Live" : "Mock"}</button>)}
        </div>
        <button className="ghost" onClick={() => { resetDemo(); setKey((k) => k + 1); }} title="Reset demo callers and bookings"><Reset size={14} /> Reset</button>
      </header>

      {route === "home" && (
        <main className="home">
          <h1>Book a train ticket by <em>talking</em>. In your language, on any phone.</h1>
          <p className="lede">About 17.5 crore train tickets a year go through an agent or a cyber cafe. Rail Saathi does what the agent does: you say where you want to go, it finds the train, reads everything back, and sends the ticket to WhatsApp.</p>
          <div className="greetings">{GREETINGS.map((g) => <span key={g}>{g}</span>)}</div>
          <div className="entry-grid">
            <button className="entry" onClick={() => go("call")}>
              <span className="tag">Main product</span>
              <Phone size={26} />
              <h3>Call from a basic phone</h3>
              <p>A feature phone, a missed call, a voice that speaks your language. Watch the booking form fill itself as you talk.</p>
            </button>
            <button className="entry" onClick={() => go("app")}>
              <span className="tag">Same brain</span>
              <Chat size={26} />
              <h3>Talk in the app</h3>
              <p>For smartphones and for a son or daughter booking for parents. One mic, at most three choices, no forms.</p>
            </button>
            <button className="entry" onClick={() => go("call")}>
              <span className="tag">No mic needed</span>
              <Play size={26} />
              <h3>Play a demo call</h3>
              <p>Scripted calls in Hindi, Hinglish and Bengali, including a noisy station and a waitlist that finds another station.</p>
            </button>
          </div>
          <div className="facts">
            <div className="fact"><b>65 crore</b><span>reserved tickets sold, June 2025 to June 2026</span></div>
            <div className="fact"><b>~27%</b><span>booked through agents (railway official, 2019)</span></div>
            <div className="fact"><b>10 languages</b><span>Hindi, Bhojpuri, English, Bengali, Marathi, Tamil, Telugu, Kannada, Gujarati, Punjabi</span></div>
            <div className="fact"><b>0 keys needed</b><span>runs on browser speech and local data; live services switch on when keys exist</span></div>
          </div>
        </main>
      )}
      {route === "call" && <CallView key={"c" + key} />}
      {route === "app" && <AppView key={"a" + key} />}
      <p className="footer-note">Timetable: {DATA_SOURCE}. Seat availability, fares, payments, DigiLocker and booking are simulated for the demo. Not affiliated with IRCTC or Indian Railways.</p>
    </>
  );
}

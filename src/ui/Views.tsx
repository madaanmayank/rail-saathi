import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useConversation, type Conversation } from "./useConversation";
import { ActionCards, JourneyCard, OptionCards, ServiceLog, Transcript, TypeBox, WhatsApp } from "./Panels";
import { Chat, Keypad, Mic, Phone, Play, Speaker, SpeakerOff } from "./icons";
import { DEMO_NUMBERS } from "@/store/profiles";
import { SCENARIOS, useScenario } from "./Scenario";
import { setNoise } from "@/voice/speech";
import { regionFor, LANGS } from "@/lang/languages";

function useNoise(c: Conversation) {
  useEffect(() => { setNoise(c.noisy); return () => setNoise(false); }, [c.noisy]);
}

function SidePanel({ c, scenarios, play, running }: { c: Conversation; scenarios: typeof SCENARIOS; play: (s: (typeof SCENARIOS)[number]) => void; running: boolean }) {
  return (
    <div className="panel">
      <div>
        <h4>What Rail Saathi understood</h4>
        <JourneyCard s={c.session} />
      </div>
      <OptionCards c={c} />
      <ActionCards c={c} />
      <div className="controls">
        <TypeBox c={c} />
      </div>
      <div className="controls">
        <label className="pill" style={{ cursor: "pointer" }}><input type="checkbox" checked={c.noisy} onChange={(e) => c.setNoisy(e.target.checked)} /> Station noise</label>
        <label className="pill" style={{ cursor: "pointer" }}><input type="checkbox" checked={c.handsFree} onChange={(e) => c.setHandsFree(e.target.checked)} /> Hands-free listening</label>
        <button className="pill" onClick={() => c.setMuted(!c.muted)}>{c.muted ? <SpeakerOff size={14} /> : <Speaker size={14} />} {c.muted ? "Voice off" : "Voice on"}</button>
      </div>
      <div className="scenario-bar">
        <span className="label">Play a demo call:</span>
        {scenarios.map((s) => <button key={s.id} className="ghost" disabled={running} onClick={() => play(s)}><Play size={12} /> {s.title}</button>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
        <div><h4>Conversation</h4><Transcript lines={c.lines} interim={c.interim} /></div>
        <div><h4>Behind the scenes</h4><ServiceLog events={c.events} /></div>
      </div>
    </div>
  );
}

// ---------------- Call view: a basic phone ----------------
export function CallView() {
  const c = useConversation("call", "feature");
  const sc = useScenario(c);
  useNoise(c);
  const [phone, setPhone] = useState(DEMO_NUMBERS[0].phone);
  const [screen, setScreen] = useState<"dial" | "call" | "wa">("dial");
  const [digits, setDigits] = useState("");
  const [seconds, setSeconds] = useState(0);
  const s = c.session;
  const inCall = screen === "call" && c.active;

  useEffect(() => { if (!inCall) return; const id = setInterval(() => setSeconds((x) => x + 1), 1000); return () => clearInterval(id); }, [inCall]);
  useEffect(() => { if (sc.running) setScreen("call"); }, [sc.running]);
  useEffect(() => { if (s?.step === "booked" && !c.speaking && sc.running?.acts.some((a) => "wa" in a)) setScreen("wa"); }, [s?.step, c.speaking]);

  const call = async () => { setSeconds(0); setScreen("call"); await c.begin(phone); };
  const hang = () => { c.end(); setScreen(s?.wa.length ? "wa" : "dial"); };
  const key = (k: string) => {
    if (screen === "dial") { setPhone((p) => (p + k).slice(0, 14)); return; }
    const d = digits + k;
    if (s?.step === "pin") { if (d.length >= 4) { setDigits(""); c.sendDigits(d); } else setDigits(d); return; }
    c.sendDigits(k);
  };
  const last = c.lines.filter((l) => l.who === "bot").slice(-1)[0];
  const region = regionFor(phone);

  return (
    <>
      <div className="stage">
        <div>
          <div className="fphone">
            <div className="speaker" />
            <div className="fscreen" style={screen === "wa" ? { padding: 0 } : undefined}>
              {screen === "dial" && (
                <>
                  <div className="status"><span>Rail Saathi demo line</span><span>▮▮▮</span></div>
                  <div className="big">Calling from</div>
                  <div style={{ fontSize: 20, letterSpacing: 1 }}>{phone || "…"}</div>
                  <div className="note" style={{ color: "#3b4a37" }}>Home region: {region.region}, {LANGS[region.lang].name}</div>
                  <div className="caption" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {DEMO_NUMBERS.map((d) => (
                      <button key={d.phone} onClick={() => setPhone(d.phone)} style={{ textAlign: "left", background: phone === d.phone ? "#c5d6bd" : "transparent", border: 0, borderRadius: 4, padding: "2px 4px", fontSize: 12 }}>
                        {d.phone} · {d.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {screen === "call" && (
                <>
                  <div className="status"><span>{s ? LANGS[s.lang].native : ""}</span><span>{String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}</span></div>
                  <div className="big">Rail Saathi</div>
                  <div style={{ fontSize: 12 }}>{c.listening ? "Listening…" : c.speaking ? "Speaking…" : c.busy ? "…" : s?.step === "pin" ? `PIN ${"•".repeat(digits.length)}` : c.active ? "" : "Call ended"}</div>
                  {(c.speaking || c.listening) && <div className="wave">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.06}s`, animationPlayState: c.speaking || c.listening ? "running" : "paused" }} />)}</div>}
                  <div className="caption">{c.interim || last?.text}</div>
                </>
              )}
              {screen === "wa" && <WhatsApp c={c} compact />}
            </div>
            <div className="softkeys">
              {screen === "dial" && <button className="call-btn" onClick={call}><Phone size={14} /> Call</button>}
              {screen === "call" && c.active && <button className="call-btn" onClick={() => (c.listening ? c.stopListening() : c.startListening())}><Mic size={14} /> {c.listening ? "Stop" : "Talk"}</button>}
              {screen !== "dial" && <button className="ghost" style={{ background: "#2e333d", border: 0, color: "#e9edf5" }} onClick={() => setScreen(screen === "wa" ? (c.active ? "call" : "dial") : "wa")}><Chat size={14} /> {screen === "wa" ? "Back" : "WhatsApp"}</button>}
              {screen === "call" && c.active && <button className="end-btn" onClick={hang}>End</button>}
              {screen === "call" && !c.active && <button className="call-btn" onClick={() => setScreen("dial")}>Done</button>}
            </div>
            <div className="keys">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map((k, i) => (
                <button key={k} onClick={() => key(k)}>{k}<small>{["", "ABC", "DEF", "GHI", "JKL", "MNO", "PQRS", "TUV", "WXYZ", "", "+", ""][i]}</small></button>
              ))}
            </div>
          </div>
          <p className="note" style={{ textAlign: "center", marginTop: 12 }}>A basic phone has no app. The whole booking happens on this call.</p>
        </div>
        <SidePanel c={c} scenarios={SCENARIOS.filter((x) => x.channel === "call")} play={sc.play} running={!!sc.running} />
      </div>
    </>
  );
}

// ---------------- App view: same conversation, light screen ----------------
export function AppView() {
  const c = useConversation("app", "smart");
  const sc = useScenario(c);
  useNoise(c);
  const [tab, setTab] = useState<"talk" | "wa">("talk");
  const s = c.session;
  const botLast = c.lines.filter((l) => l.who === "bot").slice(-1)[0];
  const userLast = c.lines.filter((l) => l.who === "user").slice(-1)[0];
  const [showKeys, setShowKeys] = useState(false);

  useEffect(() => { if (!s) void c.begin(DEMO_NUMBERS[2].phone); }, []);

  return (
    <div className="stage">
      <div>
        <div className="sphone">
          <div className="sscreen">
            {tab === "talk" ? (
              <>
                <div className="app-head">
                  <div className="brand-mark" style={{ width: 28, height: 28 }}>RS</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{s?.profile.name ? `Namaste, ${s.profile.name}` : "Rail Saathi"}</div>
                    <div className="note">{s ? LANGS[s.lang].native : ""} · {c.listening ? "listening" : c.speaking ? "speaking" : "ready"}</div>
                  </div>
                </div>
                <div className="app-body">
                  <JourneyCard s={s} />
                  {userLast && <div className="user-line">{userLast.text}</div>}
                  <motion.div className="bot-line" key={botLast?.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>{c.interim ? <span className="interim">{c.interim}</span> : botLast?.text}</motion.div>
                  <OptionCards c={c} />
                  <ActionCards c={c} />
                  {showKeys && s?.step === "pin" && (
                    <div className="keys" style={{ marginTop: 4 }}>
                      {["1", "2", "3", "4"].map((k) => <button key={k} style={{ background: "var(--ink)" }} onClick={() => c.sendDigits("1234")}>{k}</button>)}
                    </div>
                  )}
                </div>
                <div className="app-foot">
                  <button className="icon-btn" aria-label="Keypad" onClick={() => setShowKeys(!showKeys)}><Keypad /></button>
                  <button className={`mic ${c.listening ? "on" : ""}`} aria-label={c.listening ? "Stop listening" : "Speak"} onClick={() => (c.listening ? c.stopListening() : c.startListening())}><Mic size={28} /></button>
                  <button className="icon-btn" aria-label="WhatsApp" onClick={() => setTab("wa")}><Chat /></button>
                </div>
              </>
            ) : (
              <>
                <WhatsApp c={c} compact />
                <button className="ghost" style={{ position: "absolute", top: 8, right: 10 }} onClick={() => setTab("talk")}>Back</button>
              </>
            )}
          </div>
        </div>
        <div className="controls" style={{ justifyContent: "center", marginTop: 12 }}>
          {DEMO_NUMBERS.slice(0, 5).map((d) => <button key={d.phone} className="ghost" onClick={() => { setTab("talk"); void c.begin(d.phone); }}>{d.label}</button>)}
        </div>
      </div>
      <SidePanel c={c} scenarios={SCENARIOS.filter((x) => x.channel === "app")} play={(x) => { setTab("talk"); sc.play(x); }} running={!!sc.running} />
    </div>
  );
}

// The first-visit walkthrough: a short animated welcome, the language moment, then the product itself.
// Text is kept to a line or two per screen; the motion carries the idea.
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState } from "react";

export type Stage = "intro" | "lang" | "try" | "more";
const STEPS: { id: Stage; label: string }[] = [
  { id: "intro", label: "Welcome" },
  { id: "lang", label: "Languages" },
  { id: "try", label: "Try it" },
  { id: "more", label: "More" },
];

export function Stepper({ stage, onGo }: { stage: Stage; onGo: (s: Stage) => void }) {
  const at = STEPS.findIndex((s) => s.id === stage);
  return (
    <nav className="stepper" aria-label="Walkthrough">
      {STEPS.map((s, i) => (
        <button key={s.id} className={`step ${i === at ? "on" : i < at ? "done" : ""}`} onClick={() => onGo(s.id)} aria-current={i === at}>
          <i>{i < at ? "✓" : i + 1}</i><span>{s.label}</span>
        </button>
      ))}
    </nav>
  );
}

const rise = { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -10 } };

// Screen 1: the problem, in one picture: a route, a train that runs it, a ticket that appears. No agent in sight.
export function Intro({ onNext }: { onNext: () => void }) {
  return (
    <motion.section className="slide" {...rise} transition={{ duration: 0.45 }}>
      <p className="eyebrow">Rail Saathi</p>
      <h1>Train tickets, by phone call.</h1>
      <p className="lede">No app. No agent. Just talk, in the language of your choice.</p>

      <div className="route" aria-hidden>
        <div className="route-end"><i /><span>Delhi</span></div>
        <div className="track"><b className="train">🚆</b></div>
        <div className="route-end"><i /><span>Patna</span></div>
        <div className="ticket-pop">
          <span>PNR</span><b>4046 831 095</b><em>Confirmed</em>
        </div>
      </div>

      <p className="fact">About 1 in 4 reserved tickets still goes through an agent.</p>
      <button className="btn-primary big" onClick={onNext}>Next</button>
    </motion.section>
  );
}

const PHRASES = [
  ["English", "I want to book a ticket"],
  ["हिन्दी", "मुझे टिकट बुक करना है"],
  ["বাংলা", "আমি টিকিট কাটতে চাই"],
  ["தமிழ்", "எனக்கு டிக்கெட் வேண்டும்"],
  ["తెలుగు", "నాకు టికెట్ కావాలి"],
  ["मराठी", "मला तिकीट बुक करायचं आहे"],
  ["ગુજરાતી", "મારે ટિકિટ બુક કરવી છે"],
  ["ਪੰਜਾਬੀ", "ਮੈਨੂੰ ਟਿਕਟ ਬੁੱਕ ਕਰਨੀ ਹੈ"],
];

// Screen 2: it follows the caller, even mid-conversation.
export function Languages({ onNext }: { onNext: () => void }) {
  const [i, setI] = useState(0);
  useEffect(() => { const id = setInterval(() => setI((n) => (n + 1) % PHRASES.length), 1700); return () => clearInterval(id); }, []);
  return (
    <motion.section className="slide" {...rise} transition={{ duration: 0.45 }}>
      <p className="eyebrow">Any language</p>
      <h1>Speak yours. Switch any time.</h1>
      <p className="lede">It follows you, even mid-call.</p>

      <div className="bubble-stage" aria-hidden>
        <AnimatePresence mode="wait">
          <motion.div key={i} className="bubble" initial={{ opacity: 0, y: 18, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.35 }}>
            <small>{PHRASES[i][0]}</small>
            <b>{PHRASES[i][1]}</b>
          </motion.div>
        </AnimatePresence>
        <div className="chips">
          {PHRASES.map(([l], k) => <span key={l} className={k === i ? "on" : ""}>{l}</span>)}
        </div>
      </div>

      <button className="btn-primary big" onClick={onNext}>Try it</button>
    </motion.section>
  );
}

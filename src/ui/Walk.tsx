// The first-visit walkthrough for an evaluator: what this is, why voice and language matter, then the product itself.
// Text stays short on every screen; the motion carries the idea.
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState } from "react";

export type Stage = "intro" | "try" | "more";
const STEPS: { id: Stage; label: string }[] = [
  { id: "intro", label: "Welcome" },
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

// A journey in one loop: a dot leaves Delhi, crosses the line, the destination lights up, a confirmed ticket settles below.
// Labels sit above the line and nothing ever passes over them.
function Journey() {
  return (
    <div className="journey" aria-hidden>
      <div className="j-places"><span>Delhi</span><span>Patna</span></div>
      <div className="j-line">
        <i className="j-dot from" />
        <b className="j-trail" />
        <b className="j-pulse" />
        <i className="j-dot to"><u /></i>
      </div>
      <div className="j-ticket"><span>Confirmed</span><b>Delhi → Patna</b><em>2 passengers</em></div>
    </div>
  );
}

// What it handles, as short labels: the whole railway job, not just booking.
const CASES = [
  "Book a ticket", "Check status", "Cancel a passenger", "Track your train", "Book the return",
  "Call you after you arrive", "Finish an unfinished booking", "Suggest the surest seat", "Offer nearby stations", "Hand over to a person",
];

// One sentence, many languages: it changes every few seconds so the range is obvious at a glance.
const SAYS: [string, string][] = [
  ["English", "I want to go to Patna"],
  ["Hindi", "मुझे पटना जाना है"],
  ["Bengali", "আমি পাটনা যেতে চাই"],
  ["Tamil", "நான் பாட்னா போக வேண்டும்"],
  ["Telugu", "నేను పాట్నా వెళ్ళాలి"],
  ["Marathi", "मला पाटण्याला जायचं आहे"],
  ["Gujarati", "મારે પટના જવું છે"],
  ["Punjabi", "ਮੈਂ ਪਟਨਾ ਜਾਣਾ ਹੈ"],
  ["Hinglish", "Mujhe Patna jaana hai, kal"],
];

function Say() {
  const [i, setI] = useState(0);
  useEffect(() => { const id = setInterval(() => setI((n) => (n + 1) % SAYS.length), 3500); return () => clearInterval(id); }, []);
  return (
    <div className="say" aria-label="Speak in any language">
      <span className="say-label">Speak in any language, even mix them</span>
      <div className="say-box">
        <AnimatePresence mode="wait">
          <motion.div key={i} className="say-row" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.28 }}>
            <small>{SAYS[i][0]}</small>
            <b>{SAYS[i][1]}</b>
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="dots">{SAYS.map((_, k) => <i key={k} className={k === i ? "on" : ""} />)}</div>
    </div>
  );
}

// Screen 1: what it is, how it speaks, what it handles. Then try it.
export function Intro({ onNext }: { onNext: () => void }) {
  return (
    <motion.section className="slide wide" {...rise} transition={{ duration: 0.45 }}>
      <p className="eyebrow">Rail Saathi · built for India Runs on Voice</p>
      <h1>Just say where<br />you want to go.</h1>
      <p className="lede">Indian Railways on a phone call, in your own language.</p>

      <Journey />
      <Say />

      <div className="cases-strip">
        <span className="cs-label">What it handles</span>
        <div className="cs-chips">
          {CASES.map((c, k) => (
            <motion.em key={c} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + k * 0.05 }}>{c}</motion.em>
          ))}
        </div>
      </div>

      <button className="btn-primary big" onClick={onNext}>Try it</button>
    </motion.section>
  );
}

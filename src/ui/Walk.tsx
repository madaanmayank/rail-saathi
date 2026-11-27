// The first-visit walkthrough for an evaluator: what this is, why voice and language matter, then the product itself.
// Text stays short on every screen; the motion carries the idea.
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

const PILLARS = [
  ["Say it your way", "Ramble, pause, change your mind, mix languages. It still gets it."],
  ["Done in one call", "Book, check status, cancel, track a train, plan the return."],
  ["Works on any phone", "No app, no forms, no typing, no English needed."],
];

// Screen 1: what it is, who it is for, in a glance.
export function Intro({ onNext }: { onNext: () => void }) {
  return (
    <motion.section className="slide wide" {...rise} transition={{ duration: 0.45 }}>
      <p className="eyebrow">Rail Saathi · built for India Runs on Voice</p>
      <h1>Just say where<br />you want to go.</h1>
      <p className="lede">Indian Railways on a phone call, in your own language. Like asking someone from your own town.</p>

      <Journey />

      <div className="pillars">
        {PILLARS.map(([t, d], i) => (
          <motion.div key={t} className="pillar" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 + i * 0.15 }}>
            <b>{t}</b><span>{d}</span>
          </motion.div>
        ))}
      </div>

      <p className="fact">For the many people an app leaves out. About 1 in 4 reserved tickets still goes through an agent.</p>
      <button className="btn-primary big" onClick={onNext}>Next</button>
    </motion.section>
  );
}

type Tag = "hi" | "en" | "bn" | "ta";
const EXAMPLES: { name: string; words: [string, Tag][]; heard: string[] }[] = [
  { name: "Hindi and English", words: [["मुझे", "hi"], ["Delhi", "en"], ["से", "hi"], ["Patna", "en"], ["जाना", "hi"], ["है,", "hi"], ["kal", "hi"]], heard: ["From Delhi", "To Patna", "Tomorrow"] },
  { name: "Hinglish", words: [["Ek", "hi"], ["ticket", "en"], ["cancel", "en"], ["karna", "hi"], ["hai,", "hi"], ["Rohit", "en"], ["ka", "hi"]], heard: ["Cancel a ticket", "Passenger: Rohit"] },
  { name: "Bengali and English", words: [["আমি", "bn"], ["Kolkata", "en"], ["থেকে", "bn"], ["Patna", "en"], ["যাব,", "bn"], ["two", "en"], ["people", "en"]], heard: ["Kolkata → Patna", "2 people"] },
  { name: "Tamil and English", words: [["எனக்கு", "ta"], ["Chennai", "en"], ["போகணும்,", "ta"], ["night", "en"], ["train", "en"]], heard: ["To Chennai", "Night train"] },
];

// Screen 2: the point of a voice model in India. People mix languages in one sentence, and it still gets the meaning.
export function Languages({ onNext }: { onNext: () => void }) {
  const [i, setI] = useState(0);
  useEffect(() => { const id = setInterval(() => setI((n) => (n + 1) % EXAMPLES.length), 5200); return () => clearInterval(id); }, []);
  const ex = EXAMPLES[i];
  return (
    <motion.section className="slide wide" {...rise} transition={{ duration: 0.45 }}>
      <p className="eyebrow">Mixed languages are the point</p>
      <h1>Say it how you<br />would say it.</h1>
      <p className="lede">Two languages in one sentence, or a switch halfway. No special format.</p>

      <div className="mix" aria-hidden>
        <AnimatePresence mode="wait">
          <motion.div key={i} className="mix-card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.3 }}>
            <small>{ex.name}</small>
            <div className="mix-said">
              {ex.words.map(([w, l], k) => (
                <motion.span key={w + k} className={`w ${l}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 + k * 0.16 }}>{w}</motion.span>
              ))}
            </div>
            <div className="mix-heard">
              <span className="arrow">understood as</span>
              {ex.heard.map((h, k) => (
                <motion.em key={h} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.4 + ex.words.length * 0.16 + k * 0.18 }}>{h}</motion.em>
              ))}
            </div>
          </motion.div>
        </AnimatePresence>
        <div className="dots">{EXAMPLES.map((_, k) => <i key={k} className={k === i ? "on" : ""} />)}</div>
      </div>

      <p className="fact">Now you try: book a ticket, and switch language halfway.</p>
      <button className="btn-primary big" onClick={onNext}>Try it</button>
    </motion.section>
  );
}

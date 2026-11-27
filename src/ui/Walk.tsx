// The first-visit walkthrough for an evaluator: the idea, the languages, the railway journey it covers. Then try it.
// Pictures and motion carry the meaning; text is a few words each.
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

// ---- greetings down both sides: one script each, with the state it comes from ----
type L = "hi" | "en" | "ta" | "gu" | "pa" | "mr" | "bn" | "te" | "kn" | "ml";
const LEFT: [string, L, string, string][] = [
  ["नमस्ते", "hi", "Delhi · Uttar Pradesh", "6%"],
  ["வணக்கம்", "ta", "Tamil Nadu", "20%"],
  ["ਸਤ ਸ੍ਰੀ ਅਕਾਲ", "pa", "Punjab", "35%"],
  ["નમસ્તે", "gu", "Gujarat", "50%"],
  ["ನಮಸ್ಕಾರ", "kn", "Karnataka", "65%"],
  ["Hello", "en", "Everywhere", "80%"],
];
const RIGHT: [string, L, string, string][] = [
  ["নমস্কার", "bn", "West Bengal", "10%"],
  ["నమస్కారం", "te", "Telangana · Andhra", "26%"],
  ["नमस्कार", "mr", "Maharashtra", "42%"],
  ["നമസ്കാരം", "ml", "Kerala", "58%"],
  ["राम राम", "hi", "Rajasthan · Haryana", "73%"],
  ["জয় জগন্নাথ", "bn", "Odisha · Assam", "88%"],
];
function Rail({ items, side }: { items: typeof LEFT; side: "left" | "right" }) {
  return (
    <div className={`lang-rail ${side}`} aria-hidden>
      {items.map(([t, l, state, top], k) => (
        <div key={t} className={`lr f-${l}`} style={{ top, animationDelay: `${k * -1.3}s` }}>
          <b>{t}</b><small>{state}</small>
        </div>
      ))}
    </div>
  );
}

// ---- the highlighted language card: whole sentences in one language, and mixes, each in its own typeface ----
type Ex = { name: string; words: [string, L][]; heard: string[] };
const EXAMPLES: Ex[] = [
  { name: "English", words: [["Two", "en"], ["tickets", "en"], ["to", "en"], ["Patna", "en"], ["for", "en"], ["tomorrow", "en"], ["night", "en"]], heard: ["To Patna", "2 tickets", "Tomorrow", "Night"] },
  { name: "Tamil + English", words: [["எனக்கு", "ta"], ["Chennai", "en"], ["போகணும்,", "ta"], ["night", "en"], ["train", "en"]], heard: ["To Chennai", "Night train"] },
  { name: "Gujarati", words: [["મારે", "gu"], ["આવતીકાલે", "gu"], ["અમદાવાદ", "gu"], ["જવું", "gu"], ["છે", "gu"]], heard: ["To Ahmedabad", "Tomorrow"] },
  { name: "Hindi + English", words: [["मुझे", "hi"], ["Delhi", "en"], ["से", "hi"], ["Patna", "en"], ["जाना", "hi"], ["है,", "hi"], ["kal", "hi"]], heard: ["From Delhi", "To Patna", "Tomorrow"] },
  { name: "Punjabi", words: [["ਮੈਨੂੰ", "pa"], ["ਕੱਲ੍ਹ", "pa"], ["ਅੰਮ੍ਰਿਤਸਰ", "pa"], ["ਜਾਣਾ", "pa"], ["ਹੈ", "pa"]], heard: ["To Amritsar", "Tomorrow"] },
  { name: "Bengali + English", words: [["আমি", "bn"], ["Kolkata", "en"], ["থেকে", "bn"], ["Patna", "en"], ["যাব,", "bn"], ["two", "en"], ["people", "en"]], heard: ["Kolkata → Patna", "2 people"] },
  { name: "Marathi", words: [["मला", "mr"], ["उद्या", "mr"], ["पुण्याला", "mr"], ["जायचं", "mr"], ["आहे", "mr"]], heard: ["To Pune", "Tomorrow"] },
  { name: "Telugu + English", words: [["నాకు", "te"], ["Hyderabad", "en"], ["వెళ్ళాలి,", "te"], ["morning", "en"], ["train", "en"]], heard: ["To Hyderabad", "Morning train"] },
];

function Showcase() {
  const [i, setI] = useState(0);
  useEffect(() => { const id = setInterval(() => setI((n) => (n + 1) % EXAMPLES.length), 4200); return () => clearInterval(id); }, []);
  const ex = EXAMPLES[i];
  return (
    <div className="showcase" aria-label="Speak in any language, or mix them">
      <div className="sc-top"><span>Say it your way</span><em>{ex.name}</em></div>
      <AnimatePresence mode="wait">
        <motion.div key={i} className="sc-body" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.28 }}>
          <div className="sc-said">
            {ex.words.map(([w, l], k) => (
              <motion.span key={w + k} className={`w f-${l} u-${l}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 + k * 0.1 }}>{w}</motion.span>
            ))}
          </div>
          <div className="sc-heard">
            <span>understood as</span>
            {ex.heard.map((h, k) => (
              <motion.b key={h} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.3 + ex.words.length * 0.1 + k * 0.14 }}>{h}</motion.b>
            ))}
          </div>
        </motion.div>
      </AnimatePresence>
      <div className="dots on-dark">{EXAMPLES.map((_, k) => <i key={k} className={k === i ? "on" : ""} />)}</div>
    </div>
  );
}

// ---- the journey it covers, as a path: each stop is a small moving picture, not a bullet ----
function Path() {
  return (
    <div className="path">
      <ol className="path-steps">
        <li>
          <i className="pn">1</i><b>Book</b>
          <div className="pv pv-book"><span className="ok">Confirmed</span><strong>Delhi → Patna</strong><em>2 passengers</em></div>
        </li>
        <li>
          <i className="pn">2</i><b>Check status</b>
          <div className="pv pv-status"><strong>PNR 4046 8310</strong><p><u>S3 · 25</u><s>✓</s></p><p><u>S3 · 26</u><s className="d2">✓</s></p></div>
        </li>
        <li>
          <i className="pn">3</i><b>Track your train</b>
          <div className="pv pv-track"><div className="tl"><span /><i /></div><em>On time · Platform 8</em></div>
        </li>
        <li>
          <i className="pn">4</i><b>Cancel or change</b>
          <div className="pv pv-cancel"><p><u>Rohit</u><s /></p><span className="refund">Refund ₹830</span></div>
        </li>
        <li>
          <i className="pn">5</i><b>Plan the return</b>
          <div className="pv pv-return"><div><span>Delhi</span><i>⇄</i><span>Patna</span></div><em>Return · 20 Nov</em></div>
        </li>
      </ol>
    </div>
  );
}

const reveal = { initial: { opacity: 0, y: 28 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.25 }, transition: { duration: 0.6 } };

// Welcome: a page you scroll. One idea per screen, then a floating Try it that is always there.
export function Intro({ onNext }: { onNext: () => void }) {
  return (
    <motion.div className="welcome" {...rise} transition={{ duration: 0.45 }}>
      {/* 1. what it is */}
      <section className="wsec hero">
        <p className="eyebrow">Rail Saathi · built for India Runs on Voice</p>
        <h1>Indian Railways,<br />on a phone call.</h1>
        <p className="lede">Just say where you want to go.</p>
        <span className="scroll-cue" aria-hidden><i /></span>
      </section>

      {/* 2. in any language */}
      <section className="wsec langs">
        <Rail items={LEFT} side="left" />
        <Rail items={RIGHT} side="right" />
        <motion.div className="wsec-core" {...reveal}>
          <h2>In any language.<br />Even mixed.</h2>
          <Showcase />
        </motion.div>
      </section>

      {/* 3. the journey */}
      <section className="wsec journey-sec">
        <motion.div className="wsec-core" {...reveal}>
          <h2>Everything on your<br />journey, by voice.</h2>
          <Path />
        </motion.div>
      </section>

      <button className="fab" onClick={onNext}>Try it <span aria-hidden>→</span></button>
    </motion.div>
  );
}

// The first-visit walkthrough for an evaluator: the idea, the languages, the railway journey it covers. Then try it.
// Pictures and motion carry the meaning; text is a few words each.
import { motion, AnimatePresence, useInView } from "framer-motion";
import { useEffect, useRef, useState } from "react";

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

// ---- saved audio: spoken once with the Sarvam voice and stored as files, so the page never calls a model ----
let clip: HTMLAudioElement | null = null;
function stopClip() { if (clip) { clip.pause(); clip = null; } }
function playClip(id: string, onEnd?: () => void) {
  stopClip();
  const a = new Audio(`/audio/welcome/${id}.mp3`);
  clip = a;
  if (onEnd) a.onended = onEnd;
  void a.play().catch(() => { /* blocked or missing: stay silent */ });
}

// ---- greetings down both sides: one script each, with the state it comes from ----
type L = "hi" | "en" | "ta" | "gu" | "pa" | "mr" | "bn" | "te" | "kn" | "ml";
const LEFT: [string, L, string, string][] = [
  ["வணக்கம்", "ta", "Tamil Nadu", "14%"],
  ["ਸਤ ਸ੍ਰੀ ਅਕਾਲ", "pa", "Punjab", "42%"],
  ["નમસ્તે", "gu", "Gujarat", "70%"],
];
const RIGHT: [string, L, string, string][] = [
  ["নমস্কার", "bn", "West Bengal", "22%"],
  ["నమస్కారం", "te", "Telangana · Andhra", "50%"],
  ["नमस्कार", "mr", "Maharashtra", "76%"],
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
  { name: "English", words: ["I", "need", "two", "tickets", "to", "Patna", "for", "tomorrow", "night."].map((w) => [w, "en"] as [string, L]), heard: ["To Patna", "2 tickets", "Tomorrow", "Night"] },
  { name: "Tamil + English", words: [["எனக்கு", "ta"], ["நாளைக்கு", "ta"], ["Chennai", "en"], ["போகணும்,", "ta"], ["night", "en"], ["train", "en"], ["இருக்கா?", "ta"]], heard: ["To Chennai", "Tomorrow", "Night train"] },
  { name: "Gujarati", words: ["મારે", "આવતીકાલે", "અમદાવાદ", "જવું", "છે,", "બે", "ટિકિટ", "જોઈએ", "છે."].map((w) => [w, "gu"] as [string, L]), heard: ["To Ahmedabad", "Tomorrow", "2 tickets"] },
  { name: "Hindi + English", words: [["मुझे", "hi"], ["Delhi", "en"], ["से", "hi"], ["Patna", "en"], ["जाना", "hi"], ["है,", "hi"], ["कल", "hi"], ["की", "hi"], ["ticket", "en"], ["चाहिए।", "hi"]], heard: ["From Delhi", "To Patna", "Tomorrow"] },
  { name: "Punjabi", words: ["ਮੈਨੂੰ", "ਕੱਲ੍ਹ", "ਅੰਮ੍ਰਿਤਸਰ", "ਜਾਣਾ", "ਹੈ,", "ਇੱਕ", "ਟਿਕਟ", "ਚਾਹੀਦੀ", "ਹੈ।"].map((w) => [w, "pa"] as [string, L]), heard: ["To Amritsar", "Tomorrow", "1 ticket"] },
  { name: "Bengali + English", words: [["আমি", "bn"], ["Kolkata", "en"], ["থেকে", "bn"], ["Patna", "en"], ["যেতে", "bn"], ["চাই,", "bn"], ["আমরা", "bn"], ["two", "en"], ["people।", "en"]], heard: ["Kolkata → Patna", "2 people"] },
  { name: "Marathi", words: ["मला", "उद्या", "पुण्याला", "जायचं", "आहे,", "एक", "तिकीट", "हवं", "आहे."].map((w) => [w, "mr"] as [string, L]), heard: ["To Pune", "Tomorrow", "1 ticket"] },
  { name: "Telugu + English", words: [["నాకు", "te"], ["రేపు", "te"], ["Hyderabad", "en"], ["వెళ్ళాలి,", "te"], ["morning", "en"], ["train", "en"], ["కావాలి.", "te"]], heard: ["To Hyderabad", "Tomorrow", "Morning train"] },
];

function Showcase({ sound }: { sound: boolean }) {
  const [i, setI] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.6 });
  useEffect(() => { if (sound && inView) playClip(`sc-${i}`, () => setTimeout(() => setI((n) => (n + 1) % EXAMPLES.length), 900)); }, [sound, inView, i]);
  useEffect(() => { if (sound) return; const id = setInterval(() => setI((n) => (n + 1) % EXAMPLES.length), 5600); return () => clearInterval(id); }, [sound]);
  const ex = EXAMPLES[i];
  return (
    <div className="showcase" ref={ref} aria-label="Speak in any language, or mix them">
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

// ---- first screen: someone speaks, and the route, the people and the day are picked out of it ----
const HERO_SAYS: { t: string; l: L }[] = [
  { t: "We are two people, and we want to go from Delhi to Patna tomorrow.", l: "en" },
  { t: "हम दो लोग हैं और हमें कल दिल्ली से पटना जाना है।", l: "hi" },
  { t: "நாங்கள் இரண்டு பேர், நாளை டெல்லியிலிருந்து பாட்னா போக வேண்டும்.", l: "ta" },
  { t: "ਅਸੀਂ ਦੋ ਜਣੇ ਹਾਂ, ਸਾਨੂੰ ਕੱਲ੍ਹ ਦਿੱਲੀ ਤੋਂ ਪਟਨਾ ਜਾਣਾ ਹੈ।", l: "pa" },
];
function HeroCall({ sound }: { sound: boolean }) {
  const [i, setI] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.6 });
  // Muted: the sentence changes every few seconds. With sound on, it waits for the spoken sentence to finish, then moves on.
  useEffect(() => { if (sound && inView) playClip(`hero-${i}`, () => setTimeout(() => setI((n) => (n + 1) % HERO_SAYS.length), 800)); }, [sound, inView, i]);
  useEffect(() => { if (sound) return; const id = setInterval(() => setI((n) => (n + 1) % HERO_SAYS.length), 5200); return () => clearInterval(id); }, [sound]);
  return (
    <div className="hero-call" ref={ref} aria-hidden>
      <div className="hc-row">
        <span className="hc-mic"><i /><i /></span>
        <div className="hc-bars">{Array.from({ length: 22 }, (_, k) => <b key={k} style={{ animationDelay: `${(k % 7) * 0.11}s` }} />)}</div>
      </div>
      <div key={i} className={`hc-say f-${HERO_SAYS[i].l}`}>{HERO_SAYS[i].t}</div>
      <div key={"c" + i} className="hc-chips">
        {["From Delhi", "To Patna", "2 people", "Tomorrow"].map((t, k) => (
          <span key={t} style={{ animationDelay: `${0.9 + k * 0.28}s` }}>{t}</span>
        ))}
      </div>
    </div>
  );
}

// ---- the journey, one stop at a time ----
function BookVisual() {
  return (
    <div className="bk" aria-hidden>
      <div className="bk-row r1"><span>From</span><b>Delhi</b></div>
      <div className="bk-row r2"><span>To</span><b>Patna</b></div>
      <div className="bk-row r3"><span>Travelling</span><b><em>Anita Rao</em><em>Dev Rao</em></b></div>
      <div className="bk-row r4"><span>On</span><b>12 Nov, night</b></div>
      <div className="bk-check r4"><i>✓</i> Route repeated back, you said yes</div>
      <div className="bk-ok r5"><i>✓</i> Confirmed · Coach S3, seats 25, 26</div>
    </div>
  );
}
const STOPS: { n: number; title: string; line: string; visual: React.ReactNode }[] = [
  { n: 1, title: "Book", line: "It asks who, where and when, and checks it back with you.", visual: <BookVisual /> },
  { n: 2, title: "Check status", line: "Is it confirmed? Which seat?", visual: <div className="pv pv-status"><strong>PNR 4046 8310</strong><p><u>Anita · S3 · 25</u><s>✓</s></p><p><u>Dev · S3 · 26</u><s className="d2">✓</s></p></div> },
  { n: 3, title: "Track your train", line: "Where is it now, which platform.", visual: <div className="pv pv-track"><div className="tl"><span /><i /></div><em>On time · Platform 8</em></div> },
  { n: 4, title: "Cancel or change", line: "One passenger, or all. Refund said first.", visual: <div className="pv pv-cancel"><p><u>Dev Rao</u><s /></p><span className="refund">Refund ₹830</span></div> },
  { n: 5, title: "Plan the return", line: "Asked once, or it calls you after you arrive.", visual: <div className="pv pv-return"><div><span>Delhi</span><i>⇄</i><span>Patna</span></div><em>Return · 20 Nov</em></div> },
];
function Timeline() {
  return (
    <ol className="tl-list">
      {STOPS.map((st) => (
        <motion.li key={st.n} className={st.n % 2 ? "odd" : "even"} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.4 }} transition={{ duration: 0.55 }}>
          <div className="tl-text"><b>{st.title}</b><span>{st.line}</span></div>
          <i className="tl-node">{st.n}</i>
          <div className="tl-visual">{st.visual}</div>
        </motion.li>
      ))}
    </ol>
  );
}

const reveal = { initial: { opacity: 0, y: 28 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.25 }, transition: { duration: 0.6 } };

// Welcome: a page you scroll. One idea per screen, then a floating Try it that is always there.
function SoundToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button className={`sound ${on ? "on" : ""}`} onClick={onToggle} aria-pressed={on} aria-label={on ? "Turn sound off" : "Turn sound on"}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M11 5 6 9H3v6h3l5 4V5z" />
        {on ? <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></> : <><path d="m16 9 5 6" /><path d="m21 9-5 6" /></>}
      </svg>
      <span>{on ? "Sound on" : "Hear it"}</span>
    </button>
  );
}

export function Intro({ onNext }: { onNext: () => void }) {
  const [sound, setSound] = useState(false);
  useEffect(() => { if (!sound) stopClip(); }, [sound]);
  useEffect(() => () => stopClip(), []);
  return (
    <motion.div className="welcome" {...rise} transition={{ duration: 0.45 }}>
      <section className="wsec hero">
        <div className="hero-glow" aria-hidden />
        <p className="eyebrow">Rail Saathi · built for India Runs on Voice</p>
        <h1>Indian Railways,<br />on a phone call.</h1>
        <p className="lede">Just say where you want to go.</p>
        <HeroCall sound={sound} />
        <span className="scroll-cue" aria-hidden><i /></span>
      </section>

      <section className="wsec langs">
        <Rail items={LEFT} side="left" />
        <Rail items={RIGHT} side="right" />
        <motion.div className="wsec-core" {...reveal}>
          <h2>In any language.<br />Even mixed.</h2>
          <Showcase sound={sound} />
        </motion.div>
      </section>

      <section className="wsec journey-sec">
        <motion.h2 className="journey-h" {...reveal}>Everything on your<br />journey, by voice.</motion.h2>
        <Timeline />
      </section>

      <SoundToggle on={sound} onToggle={() => setSound((v) => !v)} />
      <button className="fab" onClick={onNext}>Try it <span aria-hidden>→</span></button>
    </motion.div>
  );
}

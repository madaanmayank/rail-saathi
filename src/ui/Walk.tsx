// The first-visit walkthrough for an evaluator: the idea, the languages, the railway journey it covers. Then try it.
// Pictures and motion carry the meaning; text is a few words each.
import { motion, AnimatePresence, useInView } from "framer-motion";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { BsWhatsapp, BsCheck2All, BsEmojiSmile, BsPaperclip, BsCamera, BsThreeDotsVertical, BsPlayFill } from "react-icons/bs";
import { IoCall, IoVideocam, IoArrowBack, IoTicketOutline, IoReceiptOutline, IoShieldCheckmarkOutline, IoLanguage, IoCallOutline } from "react-icons/io5";
import { MdVerified, MdMic } from "react-icons/md";

export type Stage = "intro" | "try" | "more";
export type Via = "call" | "wa";
const STEPS: { id: Stage; label: string }[] = [
  { id: "intro", label: "Overview" },
  { id: "try", label: "Try it live" },
  { id: "more", label: "Use cases" },
];

// A yellow station board, as on Indian Railways platforms: the Hindi name above the English one.
export function Board({ hi, en, pf }: { hi: string; en: string; pf?: number }) {
  return (
    <div className="stn" aria-label={en}>
      <div className="board"><div className="nm"><span className="hi">{hi}</span><span className="en">{en}</span></div>{pf ? <span className="pf">{pf}</span> : null}</div>
      <div className="posts" aria-hidden><i /><i /></div>
    </div>
  );
}

export function TrainIcon() {
  return (
    <svg viewBox="0 0 200 40" aria-hidden width="70" height="14">
      {[2, 66].map((x) => (
        <g key={x}><rect x={x} y="6" width="60" height="22" rx="4" fill="#F4F4F2" stroke="#1A1A1A" strokeOpacity=".25" /><rect x={x} y="21" width="60" height="3" fill="#1C4BA0" />
          {[6, 20, 34, 48].map((w) => <rect key={w} x={x + w} y="10" width="9" height="6" rx="1.5" fill="#2A3550" />)}
          <circle cx={x + 12} cy="31" r="3.4" fill="#2A2B30" /><circle cx={x + 48} cy="31" r="3.4" fill="#2A2B30" /></g>
      ))}
      <path d="M130 6h44q18 0 24 18v4h-68z" fill="#F4F4F2" stroke="#1A1A1A" strokeOpacity=".25" /><path d="M130 21h66l1 3h-67z" fill="#1C4BA0" />
      <path d="M176 9h4q8 0 12 9h-16z" fill="#2A3550" /><circle cx="144" cy="31" r="3.4" fill="#2A2B30" /><circle cx="182" cy="31" r="3.4" fill="#2A2B30" />
    </svg>
  );
}

export function Stepper({ stage, onGo }: { stage: Stage; onGo: (s: Stage) => void }) {
  const at = STEPS.findIndex((s) => s.id === stage);
  // The tabs live in the middle of the top bar, on the same row as the logo and the links.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setSlot(document.getElementById("nav-center")); }, []);
  const tabs = (
    <nav className="stepper" aria-label="Sections">
      <div className="tabs-wrap">
        <div className="tabs" role="tablist">
          {STEPS.map((s, i) => (
            <button key={s.id} role="tab" aria-selected={i === at} className={`tab ${i === at ? "on" : ""}`} onClick={() => onGo(s.id)}>{s.label}</button>
          ))}
        </div>
      </div>
    </nav>
  );
  return slot ? createPortal(tabs, slot) : null;
}

const rise = { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -10 } };

// ---- saved audio: spoken once with the Sarvam voice and stored as files, so the page never calls a model ----
let clip: HTMLAudioElement | null = null;
function stopClip() { if (clip) { clip.pause(); clip = null; } }
function playClip(id: string, onEnd?: () => void, onFail?: () => void) {
  stopClip();
  const a = new Audio(`/audio/welcome/${id}.mp3`);
  clip = a;
  if (onEnd) a.onended = onEnd;
  void a.play().catch(() => { onFail?.(); /* blocked until the visitor interacts, or missing: carry on silently */ });
}

type L = "hi" | "en" | "ta" | "gu" | "pa" | "mr" | "bn" | "te" | "kn" | "ml";

// ---- first screen: someone speaks, and the route, the people and the day are picked out of it ----
type HeroEx = { name: string; city: keyof typeof CITIES; from?: keyof typeof CITIES; words: [string, L][]; heard: string[] };
// Version "journey": six languages, six different jobs: book, status, track, cancel, return, call back.
const HERO_JOURNEY: HeroEx[] = [
  { name: "Bhojpuri + English", city: "patna", from: "delhi", words: [["हमनी", "hi"], ["के", "hi"], ["two", "en"], ["लोग", "hi"], ["बानी,", "hi"], ["काल", "hi"], ["Delhi", "en"], ["से", "hi"], ["पटना", "hi"], ["जाए", "hi"], ["के", "hi"], ["बा।", "hi"]], heard: ["Book a ticket", "2 people", "Delhi → Patna", "Tomorrow"] },
  { name: "Punjabi + English", city: "amritsar", words: [["ਸਾਡੀ", "pa"], ["ਅੰਮ੍ਰਿਤਸਰ", "pa"], ["ਦੀ", "pa"], ["ਟਿਕਟ", "pa"], ["ਦਾ", "pa"], ["status", "en"], ["ਕੀ", "pa"], ["ਹੈਗਾ?", "pa"]], heard: ["Check status", "Amritsar ticket"] },
  { name: "Bengali + English", city: "kolkata", words: [["আমার", "bn"], ["Howrah", "en"], ["Rajdhani", "en"], ["এখন", "bn"], ["কোথায়", "bn"], ["আছে?", "bn"]], heard: ["Track my train", "Howrah Rajdhani"] },
  { name: "Tamil + English", city: "chennai", words: [["Chennai", "en"], ["ticket-ல", "ta"], ["Rohit-உடைய", "ta"], ["ticket-ஐ", "ta"], ["cancel", "en"], ["பண்ணுங்க.", "ta"]], heard: ["Cancel a passenger", "Rohit", "Chennai ticket"] },
  { name: "Hindi + English", city: "delhi", from: "patna", words: [["मुझे", "hi"], ["Patna", "en"], ["से", "hi"], ["Delhi", "en"], ["वापसी", "hi"], ["का", "hi"], ["ticket", "en"], ["बुक", "hi"], ["करना", "hi"], ["है,", "hi"], ["बीस", "hi"], ["तारीख", "hi"], ["को।", "hi"]], heard: ["Book the return", "Patna → Delhi", "On the 20th"] },
  { name: "Marathi + English", city: "mumbai", words: [["पाच", "mr"], ["दिवसांनी", "mr"], ["मला", "mr"], ["call", "en"], ["करा,", "mr"], ["परतीचं", "mr"], ["तिकीट", "mr"], ["बुक", "mr"], ["करायचं", "mr"], ["आहे.", "mr"]], heard: ["Call me back", "In 5 days", "To book the return"] },
];

// Version "booking": five languages, each booking a ticket to a place its speakers would go. The map zooms to the destination.
const HERO_BOOKING: HeroEx[] = [
  { name: "Bhojpuri + English", city: "patna", from: "delhi", words: [["हमनी", "hi"], ["के", "hi"], ["two", "en"], ["लोग", "hi"], ["बानी,", "hi"], ["काल", "hi"], ["Delhi", "en"], ["से", "hi"], ["पटना", "hi"], ["जाए", "hi"], ["के", "hi"], ["बा।", "hi"]], heard: ["2 people", "From Delhi", "To Patna", "Tomorrow"] },
  { name: "Punjabi + English", city: "amritsar", from: "delhi", words: [["ਸਾਨੂੰ", "pa"], ["ਕੱਲ੍ਹ", "pa"], ["ਦਿੱਲੀ", "pa"], ["ਤੋਂ", "pa"], ["ਅੰਮ੍ਰਿਤਸਰ", "pa"], ["ਜਾਣਾ", "pa"], ["ਹੈ,", "pa"], ["and", "en"], ["we", "en"], ["are", "en"], ["four", "en"], ["people.", "en"]], heard: ["From Delhi", "To Amritsar", "Tomorrow", "4 people"] },
  { name: "Tamil + English", city: "chennai", from: "delhi", words: [["நாங்கள்", "ta"], ["2", "ta"], ["பேர்,", "ta"], ["and", "en"], ["we", "en"], ["want", "en"], ["to", "en"], ["go", "en"], ["from", "en"], ["Delhi", "en"], ["to", "en"], ["Chennai", "en"], ["நாளை.", "ta"]], heard: ["2 people", "From Delhi", "To Chennai", "Tomorrow"] },
  { name: "Bengali + English", city: "kolkata", from: "delhi", words: [["আমরা", "bn"], ["তিনজন,", "bn"], ["and", "en"], ["we", "en"], ["want", "en"], ["to", "en"], ["go", "en"], ["from", "en"], ["Delhi", "en"], ["to", "en"], ["Kolkata", "en"], ["কাল।", "bn"]], heard: ["3 people", "From Delhi", "To Kolkata", "Tomorrow"] },
  { name: "Marathi + English", city: "mumbai", from: "delhi", words: [["आम्ही", "mr"], ["दोघं,", "mr"], ["and", "en"], ["we", "en"], ["want", "en"], ["to", "en"], ["go", "en"], ["from", "en"], ["Delhi", "en"], ["to", "en"], ["Mumbai", "en"], ["उद्या.", "mr"]], heard: ["2 people", "From Delhi", "To Mumbai", "Tomorrow"] },
];
// Which set the welcome shows. Both are kept, each with its own saved audio (public/audio/welcome/hero-<version>-<n>.mp3).
const HERO_VERSION = "journey" as "booking" | "journey";
const HERO_SAYS = HERO_VERSION === "booking" ? HERO_BOOKING : HERO_JOURNEY;
const MAP_ZOOM = HERO_VERSION === "booking" ? 2.3 : 1.75;

// ---- a dotted map of India: the places an example is about, with the destination zoomed in ----
const CITIES = {
  delhi: { name: "Delhi", lon: 77.2, lat: 28.6 },
  patna: { name: "Patna", lon: 85.14, lat: 25.6 },
  amritsar: { name: "Amritsar", lon: 74.87, lat: 31.63 },
  chennai: { name: "Chennai", lon: 80.27, lat: 13.08 },
  kolkata: { name: "Kolkata", lon: 88.36, lat: 22.57 },
  mumbai: { name: "Mumbai", lon: 72.88, lat: 19.08 },
} as const;
// A rough outline of the country as three shapes (lon, lat): the mainland, the north-east, and the narrow neck between them.
const MAINLAND: [number, number][] = [[68.2,23.6],[68.7,22.9],[69.0,22.3],[69.7,21.7],[70.5,20.9],[71.1,20.7],[72.0,21.1],[72.8,20.7],[72.8,19.5],[73.0,18.5],[73.4,17.2],[73.8,15.6],[74.1,14.9],[74.6,13.5],[74.9,12.8],[75.3,11.9],[75.8,11.0],[76.3,9.8],[76.6,8.9],[77.2,8.2],[77.5,8.1],[78.0,8.4],[78.5,8.8],[79.1,9.2],[79.3,9.3],[79.8,10.3],[79.9,11.2],[80.2,12.6],[80.3,13.5],[80.1,14.7],[80.2,15.8],[81.1,16.6],[82.3,17.0],[83.4,17.8],[84.8,18.9],[85.8,19.7],[86.8,20.3],[87.0,21.2],[87.1,21.6],[88.0,21.6],[88.9,21.7],[89.0,22.3],[88.7,23.4],[88.3,24.1],[88.2,24.9],[88.4,25.4],[88.1,26.0],[88.4,26.5],[88.9,26.6],[88.9,27.5],[88.5,27.9],[88.0,27.8],[88.0,27.3],[87.0,26.8],[86.0,26.6],[84.5,27.2],[83.5,27.4],[82.5,27.8],[81.5,28.4],[80.5,28.8],[80.1,29.7],[80.2,30.2],[79.0,31.0],[78.8,31.8],[79.2,32.7],[78.6,33.6],[79.4,34.6],[78.0,35.5],[77.0,35.6],[76.0,35.5],[75.0,36.0],[74.3,35.0],[74.0,34.5],[74.7,33.6],[75.2,32.8],[74.7,32.3],[74.6,31.2],[73.9,30.3],[73.0,29.2],[72.0,28.4],[71.0,27.8],[70.3,26.4],[70.0,25.5],[70.7,24.8],[70.0,24.2],[69.2,24.2],[68.6,23.8]];
const NORTHEAST: [number, number][] = [[89.0,26.5],[89.8,26.6],[91.5,26.8],[92.1,26.9],[92.2,27.8],[94.0,28.6],[95.4,29.1],[96.7,28.6],[97.3,28.1],[96.6,27.2],[95.9,26.7],[95.1,26.0],[94.6,25.1],[94.3,24.3],[93.4,23.2],[93.1,22.0],[92.7,22.6],[92.3,23.0],[91.5,23.4],[91.3,24.1],[92.0,24.4],[92.6,24.9],[92.0,25.1],[90.3,25.2],[89.7,25.5],[89.9,26.0],[89.6,26.3]];
const NECK: [number, number][] = [[88.1,26.2],[89.2,26.2],[89.2,26.9],[88.1,26.9]];
function inside(pt: [number, number], poly: [number, number][]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const MW = 300, MH = 310;
const proj = (lon: number, lat: number): [number, number] => [((lon - 67.5) / 31) * MW, ((37 - lat) / 31) * MH];
const DOTS: [number, number][] = (() => {
  const out: [number, number][] = [];
  for (let lat = 8; lat <= 36.5; lat += 0.4) for (let lon = 68; lon <= 97.5; lon += 0.4) {
    const pt: [number, number] = [lon, lat];
    if (inside(pt, MAINLAND) || inside(pt, NORTHEAST) || inside(pt, NECK)) out.push(proj(lon, lat));
  }
  return out;
})();

// The dots are drawn once on a canvas; zooming moves that one layer (cheap), instead of repainting a thousand shapes per frame.
function IndiaMap({ city, origin }: { city: keyof typeof CITIES; origin?: keyof typeof CITIES }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = cv.current; if (!c) return;
    const g = c.getContext("2d"); if (!g) return;
    g.setTransform(3, 0, 0, 3, 0, 0); // start from a known scale: the effect can run twice, and scaling again would draw giant dots
    g.clearRect(0, 0, MW, MH);
    g.fillStyle = "#c9cddc";
    for (const [x, y] of DOTS) { g.beginPath(); g.arc(x, y, 0.82, 0, Math.PI * 2); g.fill(); }
  }, []);
  const dest = CITIES[city], from = CITIES[origin ?? "delhi"];
  const [dx, dy] = proj(dest.lon, dest.lat), [fx, fy] = proj(from.lon, from.lat);
  const k = MAP_ZOOM;
  const tx = MW / 2 - dx * k, ty = MH / 2 - dy * k;
  const mx = (fx + dx) / 2 + (dy - fy) * 0.18, my = (fy + dy) / 2 - Math.abs(dx - fx) * 0.18;
  return (
    <div className="imap" aria-hidden>
      <div className="imap-world" style={{ width: MW, height: MH, transform: `translate(${tx}px, ${ty}px) scale(${k})` }}>
        <canvas ref={cv} width={MW * 3} height={MH * 3} style={{ width: MW, height: MH }} />
        <span className="m-glow" style={{ left: dx, top: dy }} />
        <svg viewBox={`0 0 ${MW} ${MH}`} width={MW} height={MH}>
          {origin && <path key={city + origin} d={`M ${fx} ${fy} Q ${mx} ${my} ${dx} ${dy}`} className="m-arc" vectorEffect="non-scaling-stroke" />}
          {origin && <circle cx={fx} cy={fy} r={2.2} className="m-from" />}
          <circle cx={dx} cy={dy} r={3} className="m-dest" />
        </svg>
        <span className="m-ring" style={{ left: dx, top: dy }} />
      </div>
      <div className="imap-label"><span>{dest.name}</span></div>
    </div>
  );
}

function HeroCall({ sound, onToggle, onDone, hint }: { sound: boolean; onToggle: () => void; onDone: () => void; hint?: boolean }) {
  const [i, setI] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.6 });
  // With sound on, each caller plays, then the next; after the last one the voices go quiet.
  useEffect(() => {
    if (!(sound && inView)) return;
    const next = () => { if (i === HERO_SAYS.length - 1) onDone(); setI((n) => (n + 1) % HERO_SAYS.length); };
    playClip(`hero-${HERO_VERSION}-${i}`, () => setTimeout(next, 800), () => setTimeout(next, 4000));
  }, [sound, inView, i]);
  useEffect(() => { if (sound) return; const id = setInterval(() => setI((n) => (n + 1) % HERO_SAYS.length), 5600); return () => clearInterval(id); }, [sound]);
  const ex = HERO_SAYS[i];
  return (
    <div className="hero-block">
    <IndiaMap city={ex.city} origin={ex.from} />
    <div className="hero-call" ref={ref}>
      <div className="hc-row">
        <span className="hc-mic" aria-hidden><i /><i /></span>
        <div className="hc-bars" aria-hidden>{Array.from({ length: 18 }, (_, k) => <b key={k} style={{ animationDelay: `${(k % 7) * 0.11}s` }} />)}</div>
        <SoundToggle on={sound} onToggle={onToggle} hint={hint} />
      </div>
      <div key={i} className="hc-say">
        {ex.words.map(([w, l], k) => (<span key={w + k} className={`w f-${l} hu-${l}`} style={{ animationDelay: `${0.05 + k * 0.07}s` }}>{w}</span>))}
      </div>
      <div key={"c" + i} className="hc-chips" aria-hidden>
        <small>{ex.name}</small>
        {ex.heard.map((t, k) => (<span key={t} className={k === 0 ? "intent" : ""} style={{ animationDelay: `${0.9 + k * 0.25}s` }}>{t}</span>))}
      </div>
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
// ---- the documentation fold: every situation it handles, by stage of the journey, honestly marked Live or Next ----
type Item = [title: string, line: string, status: "live" | "next"];
const COVER: { tab: string; items: Item[] }[] = [
  { tab: "Book", items: [
    ["Book by voice", "Route, date, people, class, berth. One question at a time.", "live"],
    ["Check the route", "Repeats where from and to, and waits for a yes.", "live"],
    ["Best seat first", "Leads with the surest seat. RAC and waitlist in plain words.", "live"],
    ["Train full?", "Nearby station, nearby date, other class.", "live"],
    ["No station there", "Kashmir, Shimla, Goa: offers the nearest stations.", "live"],
    ["People", "Names, age and gender by voice. Saved family. Lower berth for seniors.", "live"],
    ["Pay and receive", "IRCTC account OTP, UPI, ticket and voice note on WhatsApp.", "live"],
    ["Tatkal", "A reminder call when nothing is available.", "live"],
  ] },
  { tab: "After booking", items: [
    ["Check status", "PNR, seats, confirmed or not.", "live"],
    ["Track the train", "Where it is, which platform.", "live"],
    ["Cancel", "One passenger or all. The refund is said first.", "live"],
    ["Refund status", "How much, and when it arrives.", "live"],
    ["Move to another date", "Finds seats, rebooks, cancels the old ticket.", "live"],
    ["Plan the return", "Asked once after booking, or on a callback.", "live"],
    ["Change your mind", "Any detail, confirmed before it changes.", "live"],
  ] },
  { tab: "We call you", items: [
    ["After you arrive", "Offers the return journey.", "live"],
    ["Waitlist confirmed", "Tells you before you have to ask.", "live"],
    ["Train running late", "The new time and platform.", "live"],
    ["Train cancelled", "Refund is automatic. Offers another train.", "live"],
    ["Unfinished booking", "Picks up where the last call stopped.", "live"],
    ["Platform changed", "New platform, said before you reach the station.", "live"],
    ["Chart ready", "Who got a berth, and what RAC means, in plain words.", "live"],
  ] },
  { tab: "Hard moments", items: [
    ["Unsure or unclear callers", "Guides with examples, never guesses.", "live"],
    ["Noisy station", "Asks to confirm what it heard.", "live"],
    ["Slow, repeat, wait", "Speaks slower, repeats, waits.", "live"],
    ["Payment fails", "Seat held, a new request is sent.", "live"],
    ["Complaints", "Noted, and passed to Rail Madad (139).", "live"],
    ["A person", "Hands over with the conversation so far.", "live"],
    ["Wheelchair help", "Lower berth, wheelchair and porter at the station.", "live"],
    ["Groups above six", "Two tickets on the same train, said upfront.", "live"],
    ["Concessions", "Senior citizen and Divyangjan fare concessions, the saving said in words.", "live"],
    ["Quotas", "Ladies quota, and lower berths held for seniors and women 45+.", "live"],
  ] },
  { tab: "Any language", items: [
    ["Ten languages", "Hindi, Bhojpuri, Bengali, Marathi, Tamil, Telugu, Kannada, Gujarati, Punjabi, English.", "live"],
    ["Mixed sentences", "Two languages in one sentence.", "live"],
    ["Switch mid-call", "It follows you.", "live"],
    ["Local by number", "The area code of the number picks the starting language.", "live"],
    ["Any phone", "Keypad phones too: UPI 123PAY and WhatsApp voice notes.", "live"],
  ] },
];

const STAGE_ICONS = [IoTicketOutline, IoReceiptOutline, IoCall, IoShieldCheckmarkOutline, IoLanguage];
function Coverage() {
  // A journey, not a list: five stages across the top; open one to see what is inside.
  const [t, setT] = useState(0);
  const all = COVER.flatMap((g) => g.items), live = all.filter((i) => i[2] === "live").length;
  const g = COVER[t];
  return (
    <div className="cover">
      <p className="cover-count"><b>{live}</b> situations covered{all.length > live ? <>, <b>{all.length - live}</b> coming next</> : null}</p>
      <div className="jr" role="tablist" aria-label="Stages of the journey">
        {COVER.map((x, k) => {
          const Ic = STAGE_ICONS[k];
          return (
            <button key={x.tab} role="tab" aria-selected={k === t} className={`jr-node ${k === t ? "on" : ""} ${k < t ? "past" : ""}`} onClick={() => setT(k)}>
              <span className="jr-ic"><Ic size={24} /></span>
              <b>{x.tab}</b>
              <small>{x.items.length} situations</small>
            </button>
          );
        })}
      </div>
      <AnimatePresence mode="wait">
        <motion.ul key={g.tab} className="jr-panel" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
          {g.items.map(([title, line, st]) => (
            <li key={title} className={st}>
              <i className={st} aria-label={st === "live" ? "Live" : "Next"} />
              <div><b>{title}</b><span>{line}</span></div>
              {st === "next" && <em>Next</em>}
            </li>
          ))}
        </motion.ul>
      </AnimatePresence>
    </div>
  );
}

function SoundToggle({ on, onToggle, hint }: { on: boolean; onToggle: () => void; hint?: boolean }) {
  return (
    <button className={`sound ${on ? "on" : ""} ${hint ? "nudge" : ""}`} onClick={onToggle} aria-pressed={on} aria-label={on ? "Turn sound off" : "Turn sound on"}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M11 5 6 9H3v6h3l5 4V5z" />
        {on ? <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></> : <><path d="m16 9 5 6" /><path d="m21 9-5 6" /></>}
      </svg>
      <span>{on ? "Sound on" : "Tap to hear callers"}</span>
    </button>
  );
}

// ---- two ways in: a call from any phone (even a keypad phone), or WhatsApp voice notes ----
function FeaturePhone() {
  return (
    <div className="fphone" aria-hidden>
      <div className="fp-ear" />
      <div className="fp-screen">
        <small><IoCall size={9} /> On call · 00:42</small>
        <b>Rail Saathi</b>
        <span className="fp-say">“पटना जाना है, 12 नवंबर, हम दो लोग”</span>
        <span className="fp-bot">दिल्ली से पटना। कौन सी क्लास?</span>
      </div>
      <div className="fp-nav"><i /><i className="ok" /><i /></div>
      <div className="fp-keys">{["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map((k) => <span key={k}>{k}</span>)}</div>
    </div>
  );
}
const WAVE = [5, 9, 14, 8, 12, 17, 10, 6, 13, 16, 9, 7, 12, 15, 8, 5, 10, 13, 7, 4];
function Voice({ me, secs, text }: { me?: boolean; secs: string; text: string }) {
  return (
    <div className={`wb ${me ? "me" : ""}`}>
      <div className="wb-note">
        <span className="wb-play"><BsPlayFill size={14} /></span>
        <span className="wb-wave">{WAVE.map((h, i) => <i key={i} style={{ height: h }} />)}</span>
        <span className="wb-dur">{secs}</span>
      </div>
      <p className="wb-tx">{text}</p>
      <span className="wb-meta">9:41 {me && <BsCheck2All size={12} className="wb-ticks" />}</span>
    </div>
  );
}
function WaMini() {
  return (
    <div className="wamini" aria-hidden>
      <div className="wm-head">
        <IoArrowBack size={13} />
        <span className="wm-ava"><BsWhatsapp size={11} /></span>
        <div className="wm-who"><b>Rail Saathi <MdVerified size={9} className="wm-vf" /></b><small>online</small></div>
        <IoVideocam size={12} /><IoCall size={11} /><BsThreeDotsVertical size={11} />
      </div>
      <div className="wm-body">
        <span className="wm-day">TODAY</span>
        <Voice me secs="0:03" text="नमस्ते" />
        <Voice secs="0:04" text="नमस्ते! बताइए, कहाँ जाना है?" />
        <Voice me secs="0:06" text="दिल्ली से पटना, 12 नवंबर, हम दो लोग" />
        <Voice secs="0:05" text="कौन सी क्लास? स्लीपर, थ्री एसी या टू एसी?" />
        <div className="wm-chips"><span>स्लीपर</span><span>थ्री एसी</span><span>सबसे सस्ता</span></div>
      </div>
      <div className="wm-input">
        <span className="wm-field"><BsEmojiSmile size={11} /><i>Message</i><BsPaperclip size={11} /><BsCamera size={11} /></span>
        <span className="wm-mic"><MdMic size={13} /></span>
      </div>
    </div>
  );
}
export function TwoWays({ onPick }: { onPick: (v: Via) => void }) {
  return (
    <div className="twoways">
      <div className="tw wapp preferred">
        <span className="pref-tag">Preferred</span>
        <div className="tw-stage"><WaMini /></div>
        <div className="tw-text">
          <span className="tw-badge wapp"><BsWhatsapp size={22} /></span>
          <b>Send a voice note</b>
          <span>Speak the way you would to family. It answers step by step, and your ticket lands in the same chat.</span>
          <button className="btn-primary btn-wapp nudge" onClick={() => onPick("wa")}><BsWhatsapp size={17} /> Chat on WhatsApp</button>
        </div>
      </div>
      <div className="tw call">
        <div className="tw-stage"><FeaturePhone /></div>
        <div className="tw-text">
          <span className="tw-badge"><IoCall size={22} /></span>
          <b>Or just call</b>
          <span>Any phone works, even a ₹1,000 keypad phone. Say where you’re going. No app, no login, nothing to type.</span>
          <button className="btn-ghost" onClick={() => onPick("call")}><IoCallOutline size={18} /> Hear it on a call</button>
        </div>
      </div>
    </div>
  );
}

export function Intro({ onNext }: { onNext: (v?: Via) => void }) {
  const [sound, setSound] = useState(false); // browsers block sound until the visitor taps; once on, every caller plays in turn, then it goes quiet
  const [tapped, setTapped] = useState(false); // guide: first the sound button, then Try it live
  useEffect(() => { if (!sound) stopClip(); }, [sound]);
  useEffect(() => () => stopClip(), []);
  // On a phone the floating Try it live button would sit on top of the first example: it appears once the visitor scrolls.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 320);
    on(); window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <motion.div className="welcome" {...rise} transition={{ duration: 0.45 }}>
      <section className="wsec hero">
        <div className="hero-glow" aria-hidden />
        
        <h1>Indian Railways,<br />on a call or WhatsApp.</h1>
        <p className="lede">Just say where you want to go.</p>
        <HeroCall sound={sound} onToggle={() => { setTapped(true); setSound((v) => !v); }} onDone={() => setSound(false)} hint={!tapped} />
        <span className="scroll-cue" aria-hidden><i /></span>
      </section>

      <section className="wsec ways-sec">
        <motion.h2 className="journey-h" {...reveal}>Pick up the phone,<br />or send a voice note.</motion.h2>
        <p className="ways-sub">The same assistant, in ten languages, on whatever your family already uses.</p>
        <TwoWays onPick={onNext} />
      </section>

      <section className="wsec journey-sec">
        <motion.h2 className="journey-h" {...reveal}>Everything on your<br />journey, by voice.</motion.h2>
        <Timeline />
      </section>

      <section className="wsec cover-sec">
        <motion.div className="wsec-core" {...reveal}>
          <Board hi="पूरी यात्रा" en="THE WHOLE JOURNEY" />
          <h2>Every step of<br />the journey.</h2>
          <Coverage />
        </motion.div>
      </section>

      <button className={`fab ${tapped ? "nudge" : ""} ${scrolled ? "shown" : ""}`} onClick={() => onNext()}>Try it live <span aria-hidden>→</span></button>
    </motion.div>
  );
}
